import "dotenv/config";
import { z } from "zod";

const optionalTrimmed = z.string().trim().min(1).optional();
const optionalUrl = z.string().trim().url().optional();

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().default(3333),
  DATABASE_URL: z.string().trim().min(1),
  DATABASE_SSL: z.string().trim().default("false"),
  DB_POOL_MAX: z.coerce.number().int().min(2).max(30).default(12),
  DB_POOL_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300000).default(30000),
  DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(20000),
  DB_QUERY_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(25000),
  DB_SLOW_QUERY_MS: z.coerce.number().int().min(100).max(30000).default(1000),
  JWT_SECRET: z.string().trim().min(32, "JWT_SECRET precisa ter pelo menos 32 caracteres"),
  JWT_EXPIRES_IN: z.string().trim().default("8h"),
  JWT_SESSION_HOURS: z.coerce.number().int().min(1).max(72).default(8),
  CORS_ORIGIN: z.string().trim().default("http://localhost:5173"),
  MAX_FILE_SIZE_MB: z.coerce.number().int().min(1).max(25).default(12),
  UPLOAD_SESSION_MINUTES: z.coerce.number().int().min(5).max(60).default(30),

  // Proteção temporária para uma janela exclusiva de teste de carga.
  LOAD_TEST_MODE: z.enum(["true", "false"]).default("false"),
  LOAD_TEST_TOKEN: optionalTrimmed,
  LOAD_TEST_RATE_LIMIT: z.coerce.number().int().min(100).max(20000).default(12000),
  // Concorrência global por processo para verificações HEAD no R2.
  R2_MAX_CONCURRENT: z.coerce.number().int().min(4).max(120).default(60),
  R2_MAX_QUEUE: z.coerce.number().int().min(100).max(10000).default(5000),

  // Cloudflare R2 (compatível com a API S3).
  R2_ACCOUNT_ID: optionalTrimmed,
  R2_ENDPOINT: optionalUrl,
  R2_BUCKET: optionalTrimmed,
  R2_ACCESS_KEY_ID: optionalTrimmed,
  R2_SECRET_ACCESS_KEY: optionalTrimmed,

  // Compatibilidade com instalações anteriores que usavam S3.
  S3_ENDPOINT: optionalUrl,
  S3_REGION: z.string().trim().default("auto"),
  S3_BUCKET: optionalTrimmed,
  S3_ACCESS_KEY_ID: optionalTrimmed,
  S3_SECRET_ACCESS_KEY: optionalTrimmed,
  S3_FORCE_PATH_STYLE: z.string().trim().default("true"),

  TWILIO_ACCOUNT_SID: optionalTrimmed,
  TWILIO_AUTH_TOKEN: optionalTrimmed,
  TWILIO_FROM_NUMBER: optionalTrimmed
});

export const env = schema.parse(process.env);

if (env.LOAD_TEST_MODE === "true" && !env.LOAD_TEST_TOKEN) {
  throw new Error("LOAD_TEST_TOKEN é obrigatório quando LOAD_TEST_MODE=true.");
}

const accountId = env.R2_ACCOUNT_ID?.trim();
const configuredEndpoint = env.R2_ENDPOINT?.trim();

const r2Endpoint = configuredEndpoint || (accountId
  ? `https://${accountId}.r2.cloudflarestorage.com`
  : undefined);

export const storageConfig = {
  endpoint: (r2Endpoint || env.S3_ENDPOINT)?.trim(),
  bucket: (env.R2_BUCKET || env.S3_BUCKET)?.trim(),
  accessKeyId: (env.R2_ACCESS_KEY_ID || env.S3_ACCESS_KEY_ID)?.trim(),
  secretAccessKey: (env.R2_SECRET_ACCESS_KEY || env.S3_SECRET_ACCESS_KEY)?.trim(),
  region: "auto",
  forcePathStyle: true
};

export const storageConfigured = Boolean(
  storageConfig.endpoint &&
  storageConfig.bucket &&
  storageConfig.accessKeyId &&
  storageConfig.secretAccessKey
);

export const smsConfigured = Boolean(
  env.TWILIO_ACCOUNT_SID &&
  env.TWILIO_AUTH_TOKEN &&
  env.TWILIO_FROM_NUMBER
);
