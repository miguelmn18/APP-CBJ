import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.string().default("development"),
  PORT: z.coerce.number().default(3333),
  DATABASE_URL: z.string().min(1),
  DATABASE_SSL: z.string().default("false"),
  DB_POOL_MAX: z.coerce.number().int().min(2).max(30).default(10),
  JWT_SECRET: z.string().min(32, "JWT_SECRET precisa ter pelo menos 32 caracteres"),
  JWT_EXPIRES_IN: z.string().default("8h"),
  JWT_SESSION_HOURS: z.coerce.number().int().min(1).max(72).default(8),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  MAX_FILE_SIZE_MB: z.coerce.number().int().min(1).max(25).default(12),
  UPLOAD_SESSION_MINUTES: z.coerce.number().int().min(5).max(60).default(30),
  // Cloudflare R2 (compatível com a API S3).
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ENDPOINT: z.string().url().optional(),
  R2_BUCKET: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  // Compatibilidade com instalações anteriores que usavam nomes S3_*.
  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().default("auto"),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_FORCE_PATH_STYLE: z.string().default("true"),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM_NUMBER: z.string().optional()
});

export const env = schema.parse(process.env);

const r2Endpoint = env.R2_ENDPOINT || (env.R2_ACCOUNT_ID
  ? `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
  : undefined);

export const storageConfig = {
  endpoint: r2Endpoint || env.S3_ENDPOINT,
  bucket: env.R2_BUCKET || env.S3_BUCKET,
  accessKeyId: env.R2_ACCESS_KEY_ID || env.S3_ACCESS_KEY_ID,
  secretAccessKey: env.R2_SECRET_ACCESS_KEY || env.S3_SECRET_ACCESS_KEY,
  region: "auto",
  forcePathStyle: true
};

export const storageConfigured = Boolean(
  storageConfig.endpoint && storageConfig.bucket &&
  storageConfig.accessKeyId && storageConfig.secretAccessKey
);
export const smsConfigured = Boolean(
  env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_FROM_NUMBER
);
