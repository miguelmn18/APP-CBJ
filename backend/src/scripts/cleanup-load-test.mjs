import pg from 'pg';
import { S3Client, DeleteObjectCommand } from '@aws-sdk/client-s3';

const { Pool } = pg;
const RUN_ID = process.env.LOAD_TEST_RUN_ID;
const CONFIRM = process.env.CONFIRM_LOAD_TEST_CLEANUP;
if (!RUN_ID || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(RUN_ID)) {
  throw new Error('Informe um LOAD_TEST_RUN_ID válido.');
}
if (CONFIRM !== RUN_ID) {
  throw new Error('CONFIRM_LOAD_TEST_CLEANUP precisa ser exatamente igual ao LOAD_TEST_RUN_ID.');
}

const accountId = process.env.R2_ACCOUNT_ID;
const endpoint = process.env.R2_ENDPOINT || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : undefined);
const bucket = process.env.R2_BUCKET;
if (!process.env.DATABASE_URL || !endpoint || !bucket || !process.env.R2_ACCESS_KEY_ID || !process.env.R2_SECRET_ACCESS_KEY) {
  throw new Error('DATABASE_URL ou variáveis de acesso ao R2 ausentes.');
}

const ssl = process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false }
  : process.env.DATABASE_SSL === 'false' ? undefined
  : (process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined);
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl, max: 2, connectionTimeoutMillis: 15000 });
const s3 = new S3Client({
  region: 'auto', endpoint, forcePathStyle: true,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY },
});

async function main() {
  // Confere os registros e coleta apenas chaves pertencentes ao UUID informado.
  const requests = await pool.query(
    'SELECT id FROM customer_requests WHERE "loadTestRunId" = $1', [RUN_ID]
  );
  const docs = await pool.query(
    `SELECT cd."fileKey" FROM customer_documents cd
       JOIN customer_requests cr ON cr.id = cd."requestId"
      WHERE cr."loadTestRunId" = $1`, [RUN_ID]
  );
  const sessions = await pool.query(
    `SELECT payload FROM customer_upload_sessions WHERE payload->>'loadTestRunId' = $1`, [RUN_ID]
  );
  const keys = new Set(docs.rows.map(row => row.fileKey));
  for (const row of sessions.rows) {
    for (const doc of (row.payload?.documents || [])) if (doc.key) keys.add(doc.key);
  }

  console.log(`Execução: ${RUN_ID}`);
  console.log(`Solicitações encontradas: ${requests.rowCount}`);
  console.log(`Sessões temporárias encontradas: ${sessions.rowCount}`);
  console.log(`Objetos R2 identificados: ${keys.size}`);
  console.log('Removendo somente os objetos e registros associados a este UUID...');

  // DeleteObject é idempotente; se houver falha, o script pode ser executado novamente.
  for (const key of keys) {
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const events = await client.query('DELETE FROM public_funnel_events WHERE "loadTestRunId" = $1', [RUN_ID]);
    const deletedRequests = await client.query('DELETE FROM customer_requests WHERE "loadTestRunId" = $1', [RUN_ID]);
    const deletedSessions = await client.query(
      `DELETE FROM customer_upload_sessions WHERE payload->>'loadTestRunId' = $1`, [RUN_ID]
    );
    await client.query('COMMIT');
    console.log('Limpeza concluída:');
    console.log(`- Solicitações: ${deletedRequests.rowCount}`);
    console.log(`- Eventos: ${events.rowCount}`);
    console.log(`- Sessões: ${deletedSessions.rowCount}`);
    console.log(`- Objetos R2: ${keys.size}`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

main().catch(error => { console.error('Falha na limpeza:', error); process.exitCode = 1; })
  .finally(async () => { s3.destroy(); await pool.end(); });
