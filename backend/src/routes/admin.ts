import { Router } from "express";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { query } from "../db.js";
import { env } from "../lib/env.js";
import { requireAdmin, type AdminRequest } from "../middleware/auth.js";
import { getPrivateFileUrl } from "../lib/storage.js";

export const adminRouter = Router();

adminRouter.post("/login", async (req, res, next) => {
  try {
    const input = z.object({ email: z.string().email(), password: z.string().min(8) }).safeParse(req.body);
    if (!input.success) return res.status(400).json({ message: "Informe e-mail e senha válidos." });
    const result = await query(`SELECT id,email,name,active,"passwordHash" FROM admins WHERE email=$1 LIMIT 1`, [input.data.email.toLowerCase()]);
    const admin = result.rows[0];
    if (!admin || !admin.active || !(await bcrypt.compare(input.data.password, admin.passwordHash))) {
      return res.status(401).json({ message: "E-mail ou senha incorretos." });
    }
    const token = jwt.sign({ email: admin.email }, env.JWT_SECRET, { subject: admin.id, expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions["expiresIn"] });
    res.json({ token, admin: { id: admin.id, name: admin.name, email: admin.email } });
  } catch (e) { next(e); }
});

adminRouter.use(requireAdmin);

adminRouter.get("/dashboard", async (_req, res, next) => {
  try {
    const result = await query(`
      SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status='RECEIVED')::int AS received,
        COUNT(*) FILTER (WHERE status='DOCUMENTS_PENDING')::int AS pending,
        COUNT(*) FILTER (WHERE status='IN_REVIEW')::int AS "inReview",
        COUNT(*) FILTER (WHERE status='CONTACTED')::int AS contacted,
        COUNT(*) FILTER (WHERE status='COMPLETED')::int AS completed
      FROM customer_requests`);
    const docs = await query(`SELECT COUNT(*)::int AS documents FROM customer_documents`);
    res.json({ ...result.rows[0], documents: docs.rows[0].documents });
  } catch (e) { next(e); }
});

adminRouter.get("/requests", async (req, res, next) => {
  try {
    const q = String(req.query.q || "").trim();
    const status = String(req.query.status || "");
    const values: unknown[] = [];
    const conditions: string[] = [];
    if (q) { values.push(`%${q}%`); conditions.push(`(r."fullName" ILIKE $${values.length} OR r.phone ILIKE $${values.length})`); }
    if (status) { values.push(status); conditions.push(`r.status=$${values.length}`); }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
    const result = await query(`
      SELECT r.id,r."fullName",r.phone,r.status,r."receivedAt",r."contactDueAt",
        COALESCE(json_agg(json_build_object('id',d.id,'originalName',d."originalName",'status',d.status,'documentType',json_build_object('name',t.name))) FILTER (WHERE d.id IS NOT NULL),'[]') AS documents
      FROM customer_requests r
      LEFT JOIN customer_documents d ON d."requestId"=r.id
      LEFT JOIN document_types t ON t.id=d."documentTypeId"
      ${where}
      GROUP BY r.id ORDER BY r."receivedAt" DESC LIMIT 100`, values);
    res.json(result.rows);
  } catch (e) { next(e); }
});

adminRouter.get("/requests/:id", async (req, res, next) => {
  try {
    const requestResult = await query(`SELECT * FROM customer_requests WHERE id=$1`, [req.params.id]);
    const item = requestResult.rows[0];
    if (!item) return res.status(404).json({ message: "Solicitação não encontrada." });
    const docsResult = await query(`
      SELECT d.id,d."originalName",d.status,d."uploadedAt",d."fileKey",t.name
      FROM customer_documents d JOIN document_types t ON t.id=d."documentTypeId"
      WHERE d."requestId"=$1`, [req.params.id]);
    const docs = await Promise.all(docsResult.rows.map(async d => ({
      id: d.id, name: d.name, originalName: d.originalName, status: d.status,
      uploadedAt: d.uploadedAt, viewUrl: await getPrivateFileUrl(d.fileKey)
    })));
    const { fileKey, ...safeItem } = item;
    res.json({ ...safeItem, documents: docs });
  } catch (e) { next(e); }
});

adminRouter.patch("/requests/:id/status", async (req: AdminRequest, res, next) => {
  try {
    const parsed = z.object({
      status: z.enum(["RECEIVED", "DOCUMENTS_PENDING", "IN_REVIEW", "CONTACTED", "COMPLETED", "REJECTED"]),
      notes: z.string().max(2000).optional()
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Status inválido." });
    const updated = await query(
      `UPDATE customer_requests SET status=$1,notes=COALESCE($2,notes),"updatedAt"=NOW() WHERE id=$3 RETURNING id,status,notes`,
      [parsed.data.status, parsed.data.notes ?? null, req.params.id]
    );
    if (!updated.rowCount) return res.status(404).json({ message: "Solicitação não encontrada." });
    await query(`INSERT INTO admin_audit_logs (id,"adminId",action,"entityId") VALUES ($1,$2,$3,$4)`,
      [randomUUID(), req.admin!.id, `STATUS_${parsed.data.status}`, req.params.id]);
    res.json(updated.rows[0]);
  } catch (e) { next(e); }
});

adminRouter.get("/document-types", async (_req, res, next) => {
  try {
    const result = await query(`SELECT id,name,description,required,active,"sortOrder" FROM document_types ORDER BY "sortOrder" ASC`);
    res.json(result.rows);
  } catch (e) { next(e); }
});

adminRouter.post("/document-types", async (req, res, next) => {
  try {
    const parsed = z.object({ name: z.string().trim().min(2).max(80), description: z.string().max(250).optional(), required: z.boolean().default(true) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Confira os dados do documento." });
    const id = randomUUID();
    const result = await query(
      `INSERT INTO document_types (id,name,description,required) VALUES ($1,$2,$3,$4) RETURNING id,name,description,required,active,"sortOrder"`,
      [id, parsed.data.name, parsed.data.description ?? null, parsed.data.required]);
    res.status(201).json(result.rows[0]);
  } catch (e) { next(e); }
});

adminRouter.patch("/document-types/:id", async (req, res, next) => {
  try {
    const parsed = z.object({ name: z.string().trim().min(2).max(80).optional(), description: z.string().max(250).optional(), required: z.boolean().optional(), active: z.boolean().optional() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Dados inválidos." });
    const fields = parsed.data;
    const sets: string[] = [];
    const values: unknown[] = [];
    for (const key of ["name","description","required","active"] as const) {
      if (fields[key] !== undefined) { values.push(fields[key]); sets.push(`"${key}"=$${values.length}`); }
    }
    if (!sets.length) return res.status(400).json({ message: "Nenhuma alteração informada." });
    sets.push(`"updatedAt"=NOW()`);
    values.push(req.params.id);
    const result = await query(`UPDATE document_types SET ${sets.join(",")} WHERE id=$${values.length} RETURNING id,name,description,required,active,"sortOrder"`, values);
    if (!result.rowCount) return res.status(404).json({ message: "Tipo de documento não encontrado." });
    res.json(result.rows[0]);
  } catch (e) { next(e); }
});
