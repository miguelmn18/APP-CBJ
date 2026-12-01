import { initDb, closeDb } from "../db.js";
try { await initDb(); console.log("Inicialização concluída."); }
catch (error) { console.error(error); process.exitCode = 1; }
finally { await closeDb(); }
