import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { initDb, query, closeDb } from "../db.js";

const rl = readline.createInterface({ input, output });
try {
  await initDb();
  const name = (await rl.question("Nome do administrador: ")).trim();
  const email = (await rl.question("E-mail: ")).trim().toLowerCase();
  const password = await rl.question("Senha (mínimo 12 caracteres): ");
  if (name.length < 2) throw new Error("Informe um nome válido.");
  if (password.length < 12) throw new Error("Use uma senha com pelo menos 12 caracteres.");
  const passwordHash = await bcrypt.hash(password, 12);
  await query(
    `INSERT INTO admins (id,email,"passwordHash",name) VALUES ($1,$2,$3,$4)`,
    [randomUUID(), email, passwordHash, name]
  );
  console.log("Administrador criado com sucesso.");
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  rl.close();
  await closeDb();
}
