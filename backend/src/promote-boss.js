import "dotenv/config";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { initDb, query, closeDb } from "./db.js";

const rl = readline.createInterface({ input, output });
function normalizePhone(value) {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 11) return `+55${digits}`;
  if (digits.length === 13 && digits.startsWith("55")) return `+${digits}`;
  if (value.trim().startsWith("+") && digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  throw new Error("Informe o telefone no formato +5583999999999.");
}

try {
  await initDb();
  const email = (await rl.question("E-mail da conta que será o usuário-chefe: ")).trim().toLowerCase();
  const phone = normalizePhone((await rl.question("Telefone com código do país (+5583999999999): ")).trim());
  const account = await query(`SELECT id,email FROM admins WHERE email=$1 LIMIT 1`, [email]);
  if (!account.rowCount) throw new Error("Não existe uma conta com esse e-mail. Crie a conta primeiro.");
  const otherBoss = await query(`SELECT id,email FROM admins WHERE role='BOSS' AND id<>$1 LIMIT 1`, [account.rows[0].id]);
  if (otherBoss.rowCount) throw new Error(`Já existe um usuário-chefe (${otherBoss.rows[0].email}). Nenhuma alteração foi feita.`);
  await query(`
    UPDATE admins SET role='BOSS',phone=$1,"phoneVerifiedAt"=NULL,active=TRUE,
      "tokenVersion"="tokenVersion"+1,"updatedAt"=NOW()
    WHERE id=$2
  `, [phone, account.rows[0].id]);
  await query(`UPDATE admin_sessions SET "revokedAt"=NOW() WHERE "adminId"=$1 AND "revokedAt" IS NULL`, [account.rows[0].id]);
  console.log("Conta promovida a usuário-chefe. O telefone será verificado por SMS no próximo login.");
} catch (error) {
  console.error("Não foi possível promover o usuário-chefe:", error);
  process.exitCode = 1;
} finally {
  rl.close();
  await closeDb();
}
