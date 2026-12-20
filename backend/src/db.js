import pg from "pg";
import "dotenv/config";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL não configurada. Adicione a variável do PostgreSQL do Railway.");
}

const configuredPoolMax = Number(process.env.DB_POOL_MAX || 12);
if (!Number.isInteger(configuredPoolMax) || configuredPoolMax < 2 || configuredPoolMax > 30) {
  throw new Error("DB_POOL_MAX deve ser um número inteiro entre 2 e 30.");
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } :
       process.env.DATABASE_SSL === "false" ? undefined :
       (process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : undefined),
  max: configuredPoolMax,
  idleTimeoutMillis: Number(process.env.DB_POOL_IDLE_TIMEOUT_MS || 30_000),
  connectionTimeoutMillis: Number(process.env.DB_CONNECTION_TIMEOUT_MS || 10_000),
  statement_timeout: Number(process.env.DB_STATEMENT_TIMEOUT_MS || 20_000),
  query_timeout: Number(process.env.DB_QUERY_TIMEOUT_MS || 25_000),
  keepAlive: true
});

pool.on("error", (err) => console.error("Erro inesperado no pool PostgreSQL:", err));

// Métricas locais do pool: úteis para identificar espera por conexões no Railway.
export function getDbPoolStats() {
  return {
    total: pool.totalCount,
    idle: pool.idleCount,
    waiting: pool.waitingCount,
    active: Math.max(0, pool.totalCount - pool.idleCount),
    max: configuredPoolMax
  };
}

// Registra apenas consultas lentas, sem imprimir parâmetros que possam conter dados pessoais.
const SLOW_QUERY_MS = Number(process.env.DB_SLOW_QUERY_MS || 1000);
export async function query(text, params = []) {
  const startedAt = Date.now();
  try {
    return await pool.query(text, params);
  } finally {
    const durationMs = Date.now() - startedAt;
    if (durationMs >= SLOW_QUERY_MS) {
      const normalized = String(text).replace(/\s+/g, " ").trim().slice(0, 180);
      console.warn(`[db] consulta lenta ${durationMs}ms: ${normalized}`);
    }
  }
}

export async function initDb() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serializa o bootstrap quando mais de uma réplica iniciar ao mesmo tempo.
    await client.query("SELECT pg_advisory_xact_lock(834729103)");
    await client.query(`
      CREATE TABLE IF NOT EXISTS admins (
        id TEXT PRIMARY KEY,
        email VARCHAR(255) NOT NULL UNIQUE,
        "passwordHash" TEXT NOT NULL,
        name VARCHAR(120) NOT NULL,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      -- Migração aditiva: preserva as contas administrativas existentes.
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS role VARCHAR(10) NOT NULL DEFAULT 'STAFF';
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS phone VARCHAR(20);
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS "phoneVerifiedAt" TIMESTAMPTZ;
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS "createdBy" TEXT REFERENCES admins(id) ON DELETE SET NULL;
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS cpf VARCHAR(14);
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS state VARCHAR(80);
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS city VARCHAR(120);
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS street TEXT;
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS "addressComplement" TEXT;

      CREATE TABLE IF NOT EXISTS customer_requests (
        id TEXT PRIMARY KEY,
        "fullName" VARCHAR(120) NOT NULL,
        phone VARCHAR(20) NOT NULL,
        "privacyAccepted" BOOLEAN NOT NULL DEFAULT FALSE,
        "privacyVersion" VARCHAR(30),
        "acquisitionType" VARCHAR(20),
        "houseStandard" VARCHAR(20),
        status VARCHAR(30) NOT NULL DEFAULT 'RECEIVED'
          CHECK (status IN ('RECEIVED','DOCUMENTS_PENDING','IN_REVIEW','CONTACTED','COMPLETED','REJECTED')),
        "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "contactDueAt" TIMESTAMPTZ NOT NULL,
        notes TEXT,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      -- Marcador exclusivo para identificar solicitações geradas por teste de carga.
      ALTER TABLE customer_requests ADD COLUMN IF NOT EXISTS "loadTestRunId" UUID;

      -- Campos opcionais na criação da tabela para preservar solicitações antigas.
      ALTER TABLE customer_requests ADD COLUMN IF NOT EXISTS "acquisitionType" VARCHAR(20);
      ALTER TABLE customer_requests ADD COLUMN IF NOT EXISTS "houseStandard" VARCHAR(20);
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_requests_acquisition_type_check') THEN
          ALTER TABLE customer_requests ADD CONSTRAINT customer_requests_acquisition_type_check
            CHECK ("acquisitionType" IS NULL OR "acquisitionType" IN ('FINANCING','CONSORTIUM'));
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_requests_house_standard_check') THEN
          ALTER TABLE customer_requests ADD CONSTRAINT customer_requests_house_standard_check
            CHECK ("houseStandard" IS NULL OR "houseStandard" IN ('BASIC','STANDARD','HIGH_STANDARD'));
        END IF;
      END $$;

      CREATE TABLE IF NOT EXISTS document_types (
        id TEXT PRIMARY KEY,
        name VARCHAR(80) NOT NULL UNIQUE,
        description VARCHAR(250),
        required BOOLEAN NOT NULL DEFAULT TRUE,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        "sortOrder" INTEGER NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS customer_documents (
        id TEXT PRIMARY KEY,
        "requestId" TEXT NOT NULL REFERENCES customer_requests(id) ON DELETE CASCADE,
        "documentTypeId" TEXT NOT NULL REFERENCES document_types(id),
        "fileKey" TEXT NOT NULL,
        "originalName" VARCHAR(180) NOT NULL,
        "mimeType" VARCHAR(120) NOT NULL,
        "sizeBytes" INTEGER NOT NULL,
        status VARCHAR(30) NOT NULL DEFAULT 'UPLOADED'
          CHECK (status IN ('UPLOADED','NEEDS_REPLACEMENT','APPROVED')),
        "uploadedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS admin_settings (
        key VARCHAR(100) PRIMARY KEY,
        value JSONB NOT NULL DEFAULT '{}'::jsonb,
        "updatedBy" TEXT REFERENCES admins(id) ON DELETE SET NULL,
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      -- Metadados de conferência documental, sem alterar os arquivos já enviados.
      ALTER TABLE customer_documents ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMPTZ;
      ALTER TABLE customer_documents ADD COLUMN IF NOT EXISTS "verifiedBy" TEXT REFERENCES admins(id) ON DELETE SET NULL;

      -- Estado civil e cônjuge. Migração aditiva: solicitações antigas continuam válidas (colunas nulas).
      ALTER TABLE customer_requests ADD COLUMN IF NOT EXISTS "maritalStatus" VARCHAR(20);
      ALTER TABLE customer_requests ADD COLUMN IF NOT EXISTS "spouseName" VARCHAR(120);
      ALTER TABLE customer_requests ADD COLUMN IF NOT EXISTS "spousePhone" VARCHAR(20);

      -- De quem é cada documento: HOLDER = quem iniciou a solicitação; SPOUSE = cônjuge.
      -- Documentos já enviados ficam como HOLDER pelo valor padrão.
      ALTER TABLE customer_documents ADD COLUMN IF NOT EXISTS "documentOwner" VARCHAR(10) NOT NULL DEFAULT 'HOLDER';

      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_requests_marital_status_check') THEN
          ALTER TABLE customer_requests ADD CONSTRAINT customer_requests_marital_status_check
            CHECK ("maritalStatus" IS NULL OR "maritalStatus" IN ('SINGLE','MARRIED'));
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_requests_spouse_required_check') THEN
          ALTER TABLE customer_requests ADD CONSTRAINT customer_requests_spouse_required_check
            CHECK ("maritalStatus" IS DISTINCT FROM 'MARRIED' OR ("spouseName" IS NOT NULL AND "spousePhone" IS NOT NULL));
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_documents_owner_check') THEN
          ALTER TABLE customer_documents ADD CONSTRAINT customer_documents_owner_check
            CHECK ("documentOwner" IN ('HOLDER','SPOUSE'));
        END IF;
      END $$;

      CREATE INDEX IF NOT EXISTS idx_customer_documents_request_owner ON customer_documents("requestId", "documentOwner");
      CREATE INDEX IF NOT EXISTS idx_customer_requests_spouse_phone ON customer_requests("spousePhone") WHERE "spousePhone" IS NOT NULL;

      CREATE TABLE IF NOT EXISTS admin_audit_logs (
        id TEXT PRIMARY KEY,
        "adminId" TEXT NOT NULL REFERENCES admins(id),
        action VARCHAR(120) NOT NULL,
        "entityId" TEXT,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE admin_audit_logs ADD COLUMN IF NOT EXISTS details JSONB NOT NULL DEFAULT '{}'::jsonb;
      ALTER TABLE admin_audit_logs ADD COLUMN IF NOT EXISTS ip VARCHAR(80);
      ALTER TABLE admin_audit_logs ADD COLUMN IF NOT EXISTS "userAgent" TEXT;
      ALTER TABLE admin_audit_logs ADD COLUMN IF NOT EXISTS route TEXT;

      CREATE TABLE IF NOT EXISTS admin_phone_verifications (
        id TEXT PRIMARY KEY,
        "adminId" TEXT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
        "codeHash" TEXT NOT NULL,
        "expiresAt" TIMESTAMPTZ NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0,
        "consumedAt" TIMESTAMPTZ,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS admin_sessions (
        id TEXT PRIMARY KEY,
        "adminId" TEXT NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
        "tokenVersion" INTEGER NOT NULL,
        "expiresAt" TIMESTAMPTZ NOT NULL,
        "revokedAt" TIMESTAMPTZ,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "lastSeenAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS public_funnel_events (
        id TEXT PRIMARY KEY,
        "sessionId" UUID NOT NULL,
        event VARCHAR(30) NOT NULL
          CHECK (event IN ('ENTRY','DOCUMENTS_STARTED','COMPLETED')),
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT uq_public_funnel_session_event UNIQUE ("sessionId",event)
      );

      -- Marcador dos eventos gerados por uma execução de teste de carga.
      ALTER TABLE public_funnel_events ADD COLUMN IF NOT EXISTS "loadTestRunId" UUID;

      CREATE TABLE IF NOT EXISTS customer_upload_sessions (
        id TEXT PRIMARY KEY,
        payload JSONB NOT NULL,
        "expiresAt" TIMESTAMPTZ NOT NULL,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_customer_requests_phone ON customer_requests(phone);
      CREATE INDEX IF NOT EXISTS idx_customer_requests_load_test
        ON customer_requests("loadTestRunId") WHERE "loadTestRunId" IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_public_funnel_load_test
        ON public_funnel_events("loadTestRunId") WHERE "loadTestRunId" IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_customer_requests_received ON customer_requests("receivedAt" DESC);
      CREATE INDEX IF NOT EXISTS idx_customer_requests_status_received ON customer_requests(status, "receivedAt" DESC);
      CREATE INDEX IF NOT EXISTS idx_customer_requests_received_status ON customer_requests("receivedAt" DESC, status) INCLUDE (phone, "fullName");
      CREATE INDEX IF NOT EXISTS idx_customer_documents_request ON customer_documents("requestId");
      CREATE INDEX IF NOT EXISTS idx_admin_audit_admin_created ON admin_audit_logs("adminId", "createdAt" DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_admins_phone_unique ON admins(phone) WHERE phone IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_admin_sessions_admin_active ON admin_sessions("adminId", "expiresAt") WHERE "revokedAt" IS NULL;
      CREATE INDEX IF NOT EXISTS idx_admin_phone_verifications_admin_created ON admin_phone_verifications("adminId", "createdAt" DESC);
      CREATE INDEX IF NOT EXISTS idx_upload_sessions_expiry ON customer_upload_sessions("expiresAt");
      CREATE INDEX IF NOT EXISTS idx_public_funnel_created ON public_funnel_events("createdAt" DESC);
      CREATE INDEX IF NOT EXISTS idx_public_funnel_created_event ON public_funnel_events("createdAt" DESC, event);
      CREATE UNIQUE INDEX IF NOT EXISTS idx_admins_cpf_unique ON admins(cpf) WHERE cpf IS NOT NULL;
      CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs("createdAt" DESC);
      CREATE INDEX IF NOT EXISTS idx_admin_audit_action ON admin_audit_logs(action, "createdAt" DESC);
    `);

    const initialTypes = [
      ["RG ou CNH", "Frente e verso, quando aplicável.", true, 1],
      ["CPF", "Enviar somente se o número não estiver legível no documento de identificação.", true, 2],
      ["Comprovante de residência", "Conta de água, energia, internet ou documento aceito pela empresa.", true, 3],
      ["Comprovante de renda", "Contracheque, extrato ou comprovante aceito pela empresa.", true, 4]
    ];
    for (const [name, description, required, sortOrder] of initialTypes) {
      await client.query(
        `INSERT INTO document_types (id,name,description,required,active,"sortOrder")
         VALUES ($1,$2,$3,$4,TRUE,$5)
         ON CONFLICT (name) DO NOTHING`,
        [`doctype_${String(sortOrder).padStart(2,"0")}`, name, description, required, sortOrder]
      );
    }

    // Remove desafios expirados e sessões antigas sem alterar solicitações/documentos.
    await client.query(`DELETE FROM admin_phone_verifications WHERE "expiresAt" < NOW() - INTERVAL '1 day'`);
    await client.query(`DELETE FROM customer_upload_sessions WHERE "expiresAt" < NOW() - INTERVAL '1 day'`);
    await client.query(`DELETE FROM admin_sessions WHERE "expiresAt" < NOW() - INTERVAL '30 days' OR "revokedAt" < NOW() - INTERVAL '30 days'`);

    await client.query("COMMIT");
    console.log("Banco PostgreSQL verificado e migrações administrativas inicializadas.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function closeDb() {
  await pool.end();
}
