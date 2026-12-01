import pg from "pg";
import "dotenv/config";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL não configurada. Adicione a variável do PostgreSQL do Railway.");
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } :
       (process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : undefined),
  max: Number(process.env.DB_POOL_MAX || 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 15_000
});

pool.on("error", (err) => console.error("Erro inesperado no pool PostgreSQL:", err));

export const query = (text, params = []) => pool.query(text, params);

export async function initDb() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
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

      CREATE TABLE IF NOT EXISTS customer_requests (
        id TEXT PRIMARY KEY,
        "fullName" VARCHAR(120) NOT NULL,
        phone VARCHAR(20) NOT NULL,
        "privacyAccepted" BOOLEAN NOT NULL DEFAULT FALSE,
        "privacyVersion" VARCHAR(30),
        status VARCHAR(30) NOT NULL DEFAULT 'RECEIVED'
          CHECK (status IN ('RECEIVED','DOCUMENTS_PENDING','IN_REVIEW','CONTACTED','COMPLETED','REJECTED')),
        "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "contactDueAt" TIMESTAMPTZ NOT NULL,
        notes TEXT,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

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

      CREATE TABLE IF NOT EXISTS admin_audit_logs (
        id TEXT PRIMARY KEY,
        "adminId" TEXT NOT NULL REFERENCES admins(id),
        action VARCHAR(120) NOT NULL,
        "entityId" TEXT,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_customer_requests_phone ON customer_requests(phone);
      CREATE INDEX IF NOT EXISTS idx_customer_requests_status_received ON customer_requests(status, "receivedAt" DESC);
      CREATE INDEX IF NOT EXISTS idx_customer_documents_request ON customer_documents("requestId");
      CREATE INDEX IF NOT EXISTS idx_admin_audit_admin_created ON admin_audit_logs("adminId", "createdAt" DESC);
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

    await client.query("COMMIT");
    console.log("Banco PostgreSQL verificado e estrutura inicializada.");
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
