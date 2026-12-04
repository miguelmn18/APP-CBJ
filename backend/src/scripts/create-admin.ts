import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { initDb, query, closeDb } from "../db.js";

const rl = readline.createInterface({ input, output });
function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 11) return `+55${digits}`;
  if (digits.length === 13 && digits.startsWith("55")) return `+${digits}`;
  if (value.trim().startsWith("+") && digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  throw new Error("Informe o telefone no formato +5583999999999.");
}
try {
  await initDb();
  const name = (await rl.question("Nome do usuário-chefe: ")).trim();
  const email = (await rl.question("E-mail: ")).trim().toLowerCase();
  const phone = normalizePhone((await rl.question("Telefone (+5583999999999): ")).trim());
  const password = await rl.question("Senha (mínimo 12 caracteres): ");
  if (name.length < 2) throw new Error("Informe um nome válido.");
  if (password.length < 12) throw new Error("Use uma senha com pelo menos 12 caracteres.");
  const existingBoss = await query(`SELECT id FROM admins WHERE role='BOSS' LIMIT 1`);
  if (existingBoss.rowCount) throw new Error("Já existe um usuário-chefe.");
  const passwordHash = await bcrypt.hash(password, 12);
  await query(
    `INSERT INTO admins (id,email,"passwordHash",name,phone,role) VALUES ($1,$2,$3,$4,$5,'BOSS')`,
    [randomUUID(), email, passwordHash, name, phone]
  );
  console.log("Usuário-chefe criado. O telefone será verificado no primeiro login.");
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  rl.close();
  await closeDb();
}
