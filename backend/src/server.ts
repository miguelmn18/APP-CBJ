import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";

import { env } from "./lib/env.js";
import { initDb, closeDb, getDbPoolStats, query } from "./db.js";
import { publicRouter } from "./routes/public.js";
import { adminRouter } from "./routes/admin.js";

const app = express();
app.set("trust proxy", 1);

const normalizeOrigin = (origin: string) => origin.trim().replace(/\/+$/, "");
const allowedOrigins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://app-cbj.vercel.app",
  ...(process.env.CORS_ORIGIN || "").split(",").map(normalizeOrigin).filter(Boolean)
].map(normalizeOrigin);

const corsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes(normalizeOrigin(origin))) return callback(null, true);
    console.warn(`CORS bloqueou a origem: ${origin}`);
    return callback(new Error("Origem não autorizada pelo CORS."));
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "x-load-test-token", "x-load-test-run-id"],
  optionsSuccessStatus: 204,
  credentials: false
};

app.use(helmet());
app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions));
app.use(express.json({ limit: "1mb" }));
// Log compacto: evita custo e volume desnecessários do formato combined em carga alta.
app.use(morgan(':method :url :status :response-time ms :res[content-length]', {
  skip: req => (req.url || "").split("?")[0] === "/health" || (req.url || "").split("?")[0] === "/health/ready"
}));

const isAuthorizedLoadTest = (req: express.Request): boolean => {
  if (env.LOAD_TEST_MODE !== "true") return false;
  const configuredToken = env.LOAD_TEST_TOKEN;
  const receivedToken = req.get("x-load-test-token");
  const runId = req.get("x-load-test-run-id");
  if (!configuredToken || !receivedToken || !runId) return false;
  const validRunId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(runId);
  return validRunId && receivedToken === configuredToken;
};

const isPublicApiRequest = (req: express.Request) =>
  req.originalUrl.split("?")[0].startsWith("/api/public/");

// O bypass de teste nunca alcança /api/admin ou outros namespaces.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: true,
  legacyHeaders: false,
  skip: req =>
    req.originalUrl.startsWith("/api/admin/login") ||
    (isPublicApiRequest(req) && isAuthorizedLoadTest(req)),
  message: { message: "Muitas requisições à API. Aguarde alguns minutos e tente novamente." }
});

// Limite exclusivo e finito para o tráfego de teste autorizado, por IP e por processo.
const loadTestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.LOAD_TEST_RATE_LIMIT,
  standardHeaders: true,
  legacyHeaders: false,
  skip: req => !isAuthorizedLoadTest(req),
  message: { message: "Limite de requisições da execução de teste atingido." }
});
app.use("/api", apiLimiter);
app.use("/api/public", loadTestLimiter);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { message: "Muitas tentativas de login neste endereço. Aguarde alguns minutos antes de tentar novamente." }
});

app.get("/health", (_req, res) => res.status(200).json({ ok: true, service: "consorcio-app-api" }));

// Readiness separado do health leve usado pelos testes de carga.
app.get("/health/ready", async (_req, res) => {
  try {
    await query("SELECT 1");
    res.status(200).json({ ok: true, database: "ready" });
  } catch {
    res.status(503).json({ ok: false, database: "unavailable" });
  }
});

// Enquanto o modo de teste estiver ativo, bloqueia gravações públicas sem credencial temporária.
app.use("/api/public", (req, res, next) => {
  if (env.LOAD_TEST_MODE === "true" && !["GET", "OPTIONS"].includes(req.method) && !isAuthorizedLoadTest(req)) {
    return res.status(503).json({ message: "Sistema temporariamente reservado para testes." });
  }
  next();
});

app.use("/api/public", publicRouter);
app.post("/admin/login", (_req, res) => res.redirect(307, "/api/admin/login"));
app.use("/api/admin/login", loginLimiter);
app.use("/api/admin", adminRouter);

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("Erro na API:", err);
  const status =
    err?.message === "Origem não autorizada pelo CORS." ? 403 :
    err?.statusCode === 503 || err?.status === 503 ? 503 :
    err?.status === 413 ? 413 :
    err?.$metadata?.httpStatusCode === 404 ? 404 : 500;
  if (status === 503) res.setHeader("Retry-After", String(err?.retryAfter || 3));
  res.status(status).json({
    message: status === 403 ? "Origem não autorizada." :
      status === 413 ? "O conteúdo enviado é maior que o permitido." :
      status === 503 ? "Serviço temporariamente ocupado. Tente novamente em instantes." :
      "Erro interno. Tente novamente."
  });
});

let server: ReturnType<typeof app.listen> | undefined;
let shuttingDown = false;

async function start() {
  await initDb();
  server = app.listen(env.PORT, () => {
    server?.setTimeout(30_000);
    if (server) {
      server.keepAliveTimeout = 65_000;
      server.headersTimeout = 66_000;
    }
    console.log(`API rodando na porta ${env.PORT}`);
    console.log("Origens autorizadas pelo CORS:", allowedOrigins);
    console.log("Pool PostgreSQL:", getDbPoolStats());
    console.log("Rate limit geral: 600/15min; bypass apenas para teste autorizado em /api/public.");
    console.log(`Limite teste: ${env.LOAD_TEST_RATE_LIMIT}/15min por IP; modo=${env.LOAD_TEST_MODE}.`);
    console.log(`R2 HEAD concorrentes por réplica: ${env.R2_MAX_CONCURRENT}; fila máxima: ${env.R2_MAX_QUEUE}.`);
    console.log(`Timeouts PostgreSQL: conexão=${env.DB_CONNECTION_TIMEOUT_MS}ms; statement=${env.DB_STATEMENT_TIMEOUT_MS}ms; query=${env.DB_QUERY_TIMEOUT_MS}ms.`);
    console.log(`Token de teste: ${env.LOAD_TEST_TOKEN ? "configurado" : "não configurado"}.`);
  });
}

async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("Encerrando API...");
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server!.close(error => error ? reject(error) : resolve());
      server!.closeIdleConnections?.();
    });
  }
  await closeDb();
  console.log("API encerrada.");
}

process.on("SIGTERM", () => { shutdown().catch(error => console.error("Erro ao encerrar API:", error)); });
process.on("SIGINT", () => { shutdown().catch(error => console.error("Erro ao encerrar API:", error)); });
start().catch(error => {
  console.error("Falha ao inicializar a API:", error);
  process.exit(1);
});
