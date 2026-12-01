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
app.use(helmet());
app.use(cors({
  origin: env.CORS_ORIGIN.split(",").map(v => v.trim()),
  methods: ["GET", "POST", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));
app.use(express.json({ limit: "1mb" }));
app.use(morgan("combined"));
app.use("/api", rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false }));
app.get("/health", (_req, res) => res.json({ ok: true, service: "consorcio-app-api" }));
app.use("/api/public", publicRouter);
app.use("/api/admin", adminRouter);
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  const status = err?.name === "MulterError" ? 400 : 500;
  res.status(status).json({ message: status === 400 ? err.message : "Erro interno. Tente novamente." });
});

let server: ReturnType<typeof app.listen>;
async function start() {
  await initDb();
  server = app.listen(env.PORT, () => console.log(`API rodando na porta ${env.PORT}`));
}
async function shutdown() {
  if (server) server.close();
  await closeDb();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
start().catch(error => {
  console.error("Falha ao inicializar a API:", error);
  process.exit(1);
});
