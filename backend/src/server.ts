import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";

import { env } from "./lib/env.js";
import { initDb, closeDb } from "./db.js";
import { publicRouter } from "./routes/public.js";
import { adminRouter } from "./routes/admin.js";

const app = express();

/**
 * Railway encaminha as requisições por um proxy.
 * Mantemos um salto de proxy confiável para que req.ip identifique
 * o IP encaminhado pelo proxy, sem confiar indiscriminadamente em todos.
 */
app.set("trust proxy", 1);

const normalizeOrigin = (origin: string) => origin.trim().replace(/\/+$/, "");

const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://app-cbj.vercel.app",
  ...(process.env.CORS_ORIGIN || "")
    .split(",")
    .map(normalizeOrigin)
    .filter(Boolean),
].map(normalizeOrigin);

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    // Permite chamadas sem Origin (health checks e integrações servidor-servidor).
    if (!origin) return callback(null, true);

    if (allowedOrigins.includes(normalizeOrigin(origin))) {
      return callback(null, true);
    }

    console.warn(`CORS bloqueou a origem: ${origin}`);
    return callback(new Error("Origem não autorizada pelo CORS."));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  optionsSuccessStatus: 204,
  credentials: false,
};

app.use(helmet());
app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));
app.use(express.json({ limit: "1mb" }));
app.use(morgan("combined"));

/**
 * Limite geral da API.
 *
 * IMPORTANTE: o endpoint de login fica fora deste limite geral e usa
 * um limitador próprio logo abaixo. Assim, consultas e atualizações
 * normais do aplicativo não consomem o limite reservado ao login,
 * e o uso contínuo do sistema não bloqueia a entrada do administrador.
 */
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === "/admin/login" || req.path.startsWith("/admin/login/"),
  message: {
    message: "Muitas requisições à API. Aguarde alguns minutos e tente novamente.",
  },
});

app.use("/api", apiLimiter);

/**
 * Proteção específica do login administrativo.
 * Tentativas malsucedidas continuam limitadas, mas logins bem-sucedidos
 * não consomem a cota. O limite é por IP identificado pelo Express.
 */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    message: "Muitas tentativas de login neste endereço. Aguarde alguns minutos antes de tentar novamente.",
  },
});

app.get("/health", (_req, res) => {
  res.status(200).json({ ok: true, service: "consorcio-app-api" });
});

app.use("/api/public", publicRouter);

/**
 * Compatibilidade com versões do frontend que ainda chamam /admin/login
 * sem o prefixo /api. O redirecionamento 307 preserva o método POST e o body,
 * encaminhando a autenticação para a rota oficial abaixo.
 * As demais rotas administrativas continuam disponíveis somente em /api/admin.
 */
app.post("/admin/login", (_req, res) => {
  res.redirect(307, "/api/admin/login");
});

// O limitador é aplicado somente ao endpoint oficial de login.
app.use("/api/admin/login", loginLimiter);
app.use("/api/admin", adminRouter);

// Tratamento centralizado de erros.
app.use((
  err: any,
  _req: express.Request,
  res: express.Response,
  _next: express.NextFunction
) => {
  console.error("Erro na API:", err);

  const status =
    err?.message === "Origem não autorizada pelo CORS." ? 403 :
    err?.status === 413 ? 413 :
    err?.$metadata?.httpStatusCode === 404 ? 404 :
    500;

  res.status(status).json({
    message:
      status === 403
        ? "Origem não autorizada."
        : status === 413
          ? "O conteúdo enviado é maior que o permitido."
          : "Erro interno. Tente novamente.",
  });
});

let server: ReturnType<typeof app.listen> | undefined;

async function start() {
  await initDb();

  server = app.listen(env.PORT, () => {
    console.log(`API rodando na porta ${env.PORT}`);
    console.log("Origens autorizadas pelo CORS:", allowedOrigins);
    console.log(`Pool PostgreSQL máximo por réplica: ${env.DB_POOL_MAX}`);
    console.log("Rate limit geral: 600 requisições / 15 minutos (exceto login).");
    console.log("Rate limit de login: 60 tentativas malsucedidas / 15 minutos por IP.");
  });
}

async function shutdown() {
  console.log("Encerrando API...");

  if (server) {
    await new Promise<void>((resolve, reject) => {
      server!.close((error) => (error ? reject(error) : resolve()));
    });
  }

  await closeDb();
  console.log("API encerrada.");
}

process.on("SIGTERM", () => {
  shutdown().catch((error) => console.error("Erro ao encerrar API:", error));
});

process.on("SIGINT", () => {
  shutdown().catch((error) => console.error("Erro ao encerrar API:", error));
});

start().catch((error) => {
  console.error("Falha ao inicializar a API:", error);
  process.exit(1);
});
