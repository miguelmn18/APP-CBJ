import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { query, pool } from "../db.js";
import { savePrivateFile } from "../lib/storage.js";
import { env } from "../lib/env.js";

export const publicRouter = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_FILE_SIZE_MB * 1024 * 1024, files: 8 },
  fileFilter: (_req, file, cb) => {
  const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];

  if (allowed.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error("Formato não permitido. Envie JPG, PNG, WEBP ou PDF."));
  }
  }
});

publicRouter.get("/document-types", async (_req, res, next) => {
  try {
    const result = await query(`SELECT id,name,description,required FROM document_types WHERE active=TRUE ORDER BY "sortOrder" ASC`);
    res.json(result.rows);
  } catch (e) { next(e); }
});

const submitSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  phone: z.string().trim().min(10).max(20),
  privacyAccepted: z.coerce.boolean().refine(Boolean, "É necessário aceitar o aviso de privacidade."),
  privacyVersion: z.string().max(30).optional()
});

publicRouter.post("/requests", upload.array("documents", 8), async (req, res, next) => {
  const client = await pool.connect();
  const storedKeys: string[] = [];
  try {
    const parsed = submitSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Confira nome, telefone e consentimento.", errors: parsed.error.flatten() });

    const files = (req.files as Express.Multer.File[]) || [];
    if (!files.length) return res.status(400).json({ message: "Anexe os documentos solicitados." });

    let documentMeta: Array<{ fieldName: string; documentTypeId: string }>;
    try { documentMeta = JSON.parse(String(req.body.documentMeta || "[]")); }
    catch { return res.status(400).json({ message: "A identificação dos documentos é inválida." }); }

    const activeTypes = await query(`SELECT id,required FROM document_types WHERE active=TRUE`);
    const typeIds = new Set(activeTypes.rows.map(t => t.id));
    if (documentMeta.length !== files.length || documentMeta.some(m => !typeIds.has(m.documentTypeId))) {
      return res.status(400).json({ message: "A identificação dos documentos é inválida." });
    }
    const uploadedTypes = new Set(documentMeta.map(m => m.documentTypeId));
    if (activeTypes.rows.some(t => t.required && !uploadedTypes.has(t.id))) {
      return res.status(400).json({ message: "Envie todos os documentos obrigatórios." });
    }

    const requestId = randomUUID();
    const due = new Date(Date.now() + 48 * 60 * 60 * 1000);
    const docs = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const key = `requests/${requestId}/${randomUUID()}`;
      await savePrivateFile(key, file.buffer, file.mimetype);
      storedKeys.push(key);
      docs.push({ id: randomUUID(), typeId: documentMeta[i].documentTypeId, key, file });
    }

    await client.query("BEGIN");
    await client.query(
      `INSERT INTO customer_requests (id,"fullName",phone,"privacyAccepted","privacyVersion","contactDueAt")
       VALUES ($1,$2,$3,TRUE,$4,$5)`,
      [requestId, parsed.data.fullName, parsed.data.phone, parsed.data.privacyVersion || "v1", due]
    );
    for (const doc of docs) {
      await client.query(
        `INSERT INTO customer_documents (id,"requestId","documentTypeId","fileKey","originalName","mimeType","sizeBytes")
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [doc.id, requestId, doc.typeId, doc.key, doc.file.originalname.slice(0,180), doc.file.mimetype, doc.file.size]
      );
    }
    await client.query("COMMIT");
    res.status(201).json({
      message: "Documentação recebida. A empresa entrará em contato em até 48 horas.",
      request: { id: requestId, receivedAt: new Date(), contactDueAt: due, status: "RECEIVED" }
    });
  } catch (e) {
    try { await client.query("ROLLBACK"); } catch {}
    next(e);
  } finally { client.release(); }
});
