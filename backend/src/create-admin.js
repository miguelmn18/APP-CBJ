import "dotenv/config";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { initDb, query, closeDb } from "./db.js";

function normalizePhone(value) {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 11) return `+55${digits}`;
  if (digits.length === 13 && digits.startsWith("55")) return `+${digits}`;
  if (value.trim().startsWith("+") && digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  throw new Error("ADMIN_PHONE deve estar no formato +5583999999999.");
}

async function createAdmin() {
  try {
    await initDb();
    const name = process.env.ADMIN_NAME?.trim();
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;
    const phoneInput = process.env.ADMIN_PHONE;

    if (!name || !email || !password || !phoneInput) {
      throw new Error("Configure ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD e ADMIN_PHONE.");
    }
    if (password.length < 12) throw new Error("A senha precisa ter pelo menos 12 caracteres.");
    const phone = normalizePhone(phoneInput);

    const existing = await query(`SELECT id FROM admins WHERE email=$1 LIMIT 1`, [email]);
    if (existing.rowCount) {
      console.log("Já existe uma conta com esse e-mail. Para promovê-la, execute npm run admin:promote-boss.");
      return;
    }
    const boss = await query(`SELECT id FROM admins WHERE role='BOSS' LIMIT 1`);
    if (boss.rowCount) throw new Error("Já existe um usuário-chefe. Use o painel para criar operadores.");

    const passwordHash = await bcrypt.hash(password, 12);
    await query(`
      INSERT INTO admins (id,email,"passwordHash",name,phone,role,active,"mustChangePassword")
      VALUES ($1,$2,$3,$4,$5,'BOSS',TRUE,FALSE)
    `, [randomUUID(), email, passwordHash, name, phone]);
    console.log("Usuário-chefe criado. O telefone será verificado no primeiro login.");
  } catch (error) {
    console.error("Erro ao cadastrar usuário-chefe:", error);
    process.exitCode = 1;
  } finally {
    await closeDb();
  }
}

createAdmin();
