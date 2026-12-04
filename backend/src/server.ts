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
app.set("trust proxy", 1);

const allowedOrigins = env.CORS_ORIGIN
  .split(",")
  .map(origin => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    const normalizedOrigin = origin.replace(/\/$/, "");
    if (allowedOrigins.includes(normalizedOrigin)) return callback(null, true);
    console.warn(`CORS bloqueou a origem: ${origin}`);
    return callback(new Error("Origem não autorizada pelo CORS."));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  optionsSuccessStatus: 204,
  credentials: false
};

app.use(helmet());
app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));
app.use(express.json({ limit: "1mb" }));
app.use(morgan("combined"));

app.use("/api", rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Muitas requisições. Tente novamente mais tarde." }
}));

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Muitas tentativas de login neste endereço. Aguarde 15 minutos." }
});
const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: "Muitas tentativas de verificação neste endereço. Aguarde antes de tentar novamente." }
});

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "consorcio-app-api" });
});

app.use("/api/public", publicRouter);
app.use("/api/admin/login", loginLimiter);
app.use("/api/admin/login/verify-phone", otpLimiter);
app.use("/api/admin/login/resend-code", otpLimiter);
app.use("/api/admin", adminRouter);

app.use((
  err: any,
  _req: express.Request,
  res: express.Response,
  _next: express.NextFunction
) => {
  console.error("Erro na API:", err);
  const status =
    err?.message === "Origem não autorizada pelo CORS." ? 403 :
    err?.$metadata?.httpStatusCode === 404 ? 404 :
    500;
  res.status(status).json({
    message: status === 403
      ? "Origem não autorizada."
      : "Erro interno. Tente novamente."
  });
});

let server: ReturnType<typeof app.listen>;

async function start() {
  await initDb();
  server = app.listen(env.PORT, () => {
    console.log(`API rodando na porta ${env.PORT}`);
    console.log("Origens autorizadas pelo CORS:", allowedOrigins);
    console.log(`Pool PostgreSQL máximo por réplica: ${env.DB_POOL_MAX}`);
  });
}

async function shutdown() {
  console.log("Encerrando API...");
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
  }
  await closeDb();
  console.log("API encerrada.");
}

process.on("SIGTERM", () => { shutdown().catch(console.error); });
process.on("SIGINT", () => { shutdown().catch(console.error); });

start().catch(error => {
  console.error("Falha ao inicializar a API:", error);
  process.exit(1);
});
