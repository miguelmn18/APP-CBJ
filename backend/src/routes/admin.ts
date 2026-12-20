import { Router } from "express";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { query, getDbPoolStats } from "../db.js";
import { env } from "../lib/env.js";
import { requireAdmin, requireBoss, type AdminRequest } from "../middleware/auth.js";
import { getPrivateFileUrl, deletePrivateFile } from "../lib/storage.js";

export const adminRouter = Router();

const phoneSchema = z.string().trim().min(10).max(20);
function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 11) return `+55${digits}`;
  if (digits.length === 13 && digits.startsWith("55")) return `+${digits}`;
  if (value.trim().startsWith("+") && digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  throw new Error("Informe o telefone com DDD e código do país. Exemplo: +5583999999999.");
}
function isBoss(req: AdminRequest) { return req.admin?.role === "BOSS"; }
function requestScope(req: AdminRequest) {
  return isBoss(req) ? "" : `r."receivedAt" >= NOW() - INTERVAL '168 hours'`;
}
function digitsOnly(value: string) { return value.replace(/\D/g, ""); }
function isValidCpf(value: string) {
  const cpf = digitsOnly(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(cpf[i]) * (10 - i);
  let digit = (sum * 10) % 11;
  if (digit === 10) digit = 0;
  if (digit !== Number(cpf[9])) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += Number(cpf[i]) * (11 - i);
  digit = (sum * 10) % 11;
  if (digit === 10) digit = 0;
  return digit === Number(cpf[10]);
}
function slugName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Padrão de acesso dos vendedores:
//   e-mail: sobrenome.nomecbjLAJE@gmail.com
//   senha : <Inicial do nome em maiúscula>_jbc<inicial do sobrenome em minúscula>@2027
// O e-mail é gravado em minúsculas (o login ignora maiúsculas/minúsculas);
// "displayEmail" é apenas a forma de exibição pedida.
function makeCredentials(firstName: string, lastName: string) {
  const first = slugName(firstName);
  const last = slugName(lastName);
  if (!first || !last) throw new Error("Nome e sobrenome devem conter letras ou números.");
  const local = `${last}.${first}cbjLAJE`;
  return {
    email: `${local}@gmail.com`.toLowerCase(),
    displayEmail: `${local}@gmail.com`,
    password: `${first[0].toUpperCase()}_jbc${last[0]}@2027`
  };
}

async function audit(req: AdminRequest, action: string, entityId: string | null = null, details: Record<string, unknown> = {}) {
  await query(
    `INSERT INTO admin_audit_logs (id,"adminId",action,"entityId",details,ip,"userAgent",route)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8)`,
    [randomUUID(), req.admin!.id, action, entityId, JSON.stringify(details), req.ip || null,
      req.get("user-agent") || null, req.originalUrl || req.path]
  );
}

const REQUEST_STATUSES = ["RECEIVED","DOCUMENTS_PENDING","IN_REVIEW","CONTACTED","COMPLETED","REJECTED"] as const;

// Filtros compartilhados pela listagem, pela contagem e pela seleção em massa.
// Retorna `error` quando algum filtro é inválido.
function buildRequestFilters(req: AdminRequest, opts: { includeStatus: boolean }) {
  const values: unknown[] = [];
  const conditions: string[] = [];
  if (!isBoss(req)) conditions.push(`r."receivedAt" >= NOW() - INTERVAL '168 hours'`);

  const q = String(req.query.q || "").trim().slice(0, 100);
  if (q) { values.push(`%${q}%`); conditions.push(`(r."fullName" ILIKE $${values.length} OR r.phone ILIKE $${values.length})`); }

  if (opts.includeStatus) {
    const statuses = String(req.query.status || "").split(",").map(v => v.trim()).filter(Boolean);
    if (statuses.some(v => !(REQUEST_STATUSES as readonly string[]).includes(v))) return { error: "Filtro de status inválido." };
    if (statuses.length) { values.push(statuses); conditions.push(`r.status = ANY($${values.length}::text[])`); }
  }

  const acquisitionType = String(req.query.acquisitionType || "");
  if (acquisitionType) {
    if (!["FINANCING","CONSORTIUM"].includes(acquisitionType)) return { error: "Filtro de modalidade inválido." };
    values.push(acquisitionType); conditions.push(`r."acquisitionType"=$${values.length}`);
  }
  const houseStandard = String(req.query.houseStandard || "");
  if (houseStandard) {
    if (!["BASIC","STANDARD","HIGH_STANDARD"].includes(houseStandard)) return { error: "Filtro de padrão inválido." };
    values.push(houseStandard); conditions.push(`r."houseStandard"=$${values.length}`);
  }
  // Datas no formato YYYY-MM-DD, interpretadas no fuso de Brasília.
  const from = String(req.query.from || "");
  const to = String(req.query.to || "");
  if (from) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return { error: "Data inicial inválida." };
    values.push(from); conditions.push(`r."receivedAt" >= ($${values.length}::date)::timestamp AT TIME ZONE 'America/Sao_Paulo'`);
  }
  if (to) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(to)) return { error: "Data final inválida." };
    values.push(to); conditions.push(`r."receivedAt" < (($${values.length}::date + 1)::timestamp) AT TIME ZONE 'America/Sao_Paulo'`);
  }
  return { values, where: conditions.length ? `WHERE ${conditions.join(" AND ")}` : "" };
}

adminRouter.post("/login", async (req, res, next) => {
  try {
    const input = z.object({
      email: z.string().email(),
      password: z.string().min(8)
    }).safeParse(req.body);

    if (!input.success) {
      return res.status(400).json({ message: "Informe e-mail e senha válidos." });
    }

    const result = await query(`
      SELECT id,email,name,active,"passwordHash",role,"tokenVersion","mustChangePassword"
      FROM admins
      WHERE email=$1
      LIMIT 1
    `, [input.data.email.toLowerCase()]);

    const admin = result.rows[0];

    if (!admin || !admin.active || !(await bcrypt.compare(input.data.password, admin.passwordHash))) {
      return res.status(401).json({ message: "E-mail ou senha incorretos." });
    }

    // VERIFICAÇÃO POR CÓDIGO/SMS DESATIVADA.
    // O acesso é validado por e-mail e senha; a sessão continua vinculada
    // ao banco, com expiração, controle de versão e possibilidade de revogação.
    const sessionId = randomUUID();
    const expiresAt = new Date(Date.now() + env.JWT_SESSION_HOURS * 60 * 60 * 1000);

    await query(`
      INSERT INTO admin_sessions (id,"adminId","tokenVersion","expiresAt")
      VALUES ($1,$2,$3,$4)
    `, [sessionId, admin.id, admin.tokenVersion, expiresAt]);

    const token = jwt.sign({
      email: admin.email,
      role: admin.role,
      sid: sessionId,
      ver: admin.tokenVersion
    }, env.JWT_SECRET, {
      subject: admin.id,
      expiresIn: `${env.JWT_SESSION_HOURS}h`
    });

    await query(
      `INSERT INTO admin_audit_logs (id,"adminId",action,"entityId",details,ip,"userAgent",route)
       VALUES ($1,$2,'LOGIN',$3,'{}'::jsonb,$4,$5,'/admin/login')`,
      [randomUUID(), admin.id, sessionId, req.ip || null, req.get("user-agent") || null]
    );

    res.json({
      token,
      admin: {
        id: admin.id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        mustChangePassword: admin.mustChangePassword ?? false
      }
    });
  } catch (e) {
    next(e);
  }
});

adminRouter.use(requireAdmin);

adminRouter.get("/me", async (req: AdminRequest, res, next) => {
  try {
    const result = await query(`SELECT id,name,email,phone,role,"mustChangePassword" FROM admins WHERE id=$1`, [req.admin!.id]);
    res.json(result.rows[0]);
  } catch (e) { next(e); }
});

adminRouter.post("/logout", async (req: AdminRequest, res, next) => {
  try {
    await query(`UPDATE admin_sessions SET "revokedAt"=NOW() WHERE id=$1`, [req.admin!.sessionId]);
    await audit(req, "LOGOUT", req.admin!.sessionId);
    res.json({ message: "Sessão encerrada." });
  } catch (e) { next(e); }
});

adminRouter.patch("/me/password", async (req: AdminRequest, res, next) => {
  try {
    const parsed = z.object({
      currentPassword: z.string().min(8),
      newPassword: z.string().min(12).max(100)
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "A nova senha deve ter pelo menos 12 caracteres." });
    const result = await query(`SELECT "passwordHash" FROM admins WHERE id=$1`, [req.admin!.id]);
    if (!result.rows[0] || !(await bcrypt.compare(parsed.data.currentPassword, result.rows[0].passwordHash))) {
      return res.status(401).json({ message: "Senha atual incorreta." });
    }
    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
    await query(`UPDATE admins SET "passwordHash"=$1,"mustChangePassword"=FALSE,"tokenVersion"="tokenVersion"+1,"updatedAt"=NOW() WHERE id=$2`,
      [passwordHash, req.admin!.id]);
    await query(`UPDATE admin_sessions SET "revokedAt"=NOW() WHERE "adminId"=$1 AND "revokedAt" IS NULL`, [req.admin!.id]);
    await audit(req, "PASSWORD_CHANGED", req.admin!.id);
    res.json({ message: "Senha alterada. Entre novamente com a nova senha." });
  } catch (e) { next(e); }
});

adminRouter.get("/dashboard", async (req: AdminRequest, res, next) => {
  try {
    const scope = isBoss(req) ? "" : `WHERE "receivedAt" >= NOW() - INTERVAL '168 hours'`;
    // Uma única ida ao PostgreSQL para reduzir latência e ocupação do pool.
    const result = await query(`
      SELECT COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status='RECEIVED')::int AS received,
        COUNT(*) FILTER (WHERE status='DOCUMENTS_PENDING')::int AS pending,
        COUNT(*) FILTER (WHERE status='IN_REVIEW')::int AS "inReview",
        COUNT(*) FILTER (WHERE status='CONTACTED')::int AS contacted,
        COUNT(*) FILTER (WHERE status='COMPLETED')::int AS completed,
        (SELECT COUNT(*)::int FROM customer_documents d
          JOIN customer_requests r ON r.id=d."requestId"
          ${isBoss(req) ? "" : `WHERE r."receivedAt" >= NOW() - INTERVAL '168 hours'`}) AS documents
      FROM customer_requests ${scope}`);
    res.json({ ...result.rows[0], role: req.admin!.role,
      scope: isBoss(req) ? "ALL" : "LAST_168_HOURS" });
  } catch (e) { next(e); }
});


// Métricas do funil público: acesso exclusivo ao usuário-chefe (BOSS).
adminRouter.get("/analytics/funnel", requireBoss, async (_req, res, next) => {
  try {
    const [totals, daily] = await Promise.all([
      query(`
        SELECT
          COUNT(*) FILTER (WHERE event='ENTRY')::int AS entries,
          COUNT(*) FILTER (WHERE event='DOCUMENTS_STARTED')::int AS "documentsStarted",
          COUNT(*) FILTER (WHERE event='COMPLETED')::int AS completed
        FROM public_funnel_events
      `),
      query(`
        SELECT
          TO_CHAR(DATE_TRUNC('day',"createdAt"),'YYYY-MM-DD') AS day,
          COUNT(*) FILTER (WHERE event='ENTRY')::int AS entries,
          COUNT(*) FILTER (WHERE event='DOCUMENTS_STARTED')::int AS "documentsStarted",
          COUNT(*) FILTER (WHERE event='COMPLETED')::int AS completed
        FROM public_funnel_events
        WHERE "createdAt" >= NOW() - INTERVAL '30 days'
        GROUP BY DATE_TRUNC('day',"createdAt")
        ORDER BY DATE_TRUNC('day',"createdAt") DESC
      `)
    ]);

    res.json({ ...totals.rows[0], daily: daily.rows });
  } catch (e) {
    next(e);
  }
});

adminRouter.get("/requests", async (req: AdminRequest, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
    const limit = Math.min(50, Math.max(1, Number.parseInt(String(req.query.limit || "25"), 10) || 25));
    const offset = (page - 1) * limit;

    const filters = buildRequestFilters(req, { includeStatus: true });
    if ("error" in filters) return res.status(400).json({ message: filters.error });
    const { values, where } = filters;
    // Contagem por situação ignora o filtro de status para alimentar as abas.
    const base = buildRequestFilters(req, { includeStatus: false });
    if ("error" in base) return res.status(400).json({ message: base.error });

    const listValues = [...values, limit, offset];
    // Contagem, totais por situação e página atual são independentes.
    // Executá-los em paralelo reduz o tempo total percebido no painel.
    const [countResult, byStatus, result] = await Promise.all([
      query(`SELECT COUNT(*)::int AS total FROM customer_requests r ${where}`, values),
      query(`SELECT r.status, COUNT(*)::int AS total FROM customer_requests r ${base.where} GROUP BY r.status`, base.values),
      query(`
      SELECT r.id,r."fullName",r.phone,r.status,r."receivedAt",r."contactDueAt",r."updatedAt",
        r."acquisitionType",r."houseStandard",r."maritalStatus",r."spouseName",r."spousePhone",
        COALESCE(json_agg(json_build_object('id',d.id,'originalName',d."originalName",'status',d.status,'isVerified',d.status='APPROVED','owner',d."documentOwner",'documentType',json_build_object('name',t.name))) FILTER (WHERE d.id IS NOT NULL),'[]') AS documents
      FROM customer_requests r
      LEFT JOIN customer_documents d ON d."requestId"=r.id
      LEFT JOIN document_types t ON t.id=d."documentTypeId"
      ${where}
      GROUP BY r.id ORDER BY r."receivedAt" DESC
      LIMIT $${values.length + 1} OFFSET $${values.length + 2}`, listValues)
    ]);
    const counts: Record<string, number> = {};
    for (const row of byStatus.rows) counts[row.status] = row.total;
    res.json({ items: result.rows, total: countResult.rows[0].total, page, limit,
      pages: Math.ceil(countResult.rows[0].total / limit), counts });
  } catch (e) { next(e); }
});

// IDs de todos os registros que atendem aos filtros atuais (seleção em massa). Somente o chefe.
adminRouter.get("/requests/ids", requireBoss, async (req: AdminRequest, res, next) => {
  try {
    const filters = buildRequestFilters(req, { includeStatus: true });
    if ("error" in filters) return res.status(400).json({ message: filters.error });
    const result = await query(`SELECT r.id FROM customer_requests r ${filters.where} ORDER BY r."receivedAt" DESC LIMIT 5000`, filters.values);
    res.json({ ids: result.rows.map(r => r.id) });
  } catch (e) { next(e); }
});

// Exclusão definitiva de solicitações e dos arquivos no armazenamento. Somente o chefe.
async function deleteRequests(req: AdminRequest, ids: string[]) {
  const files = await query(`SELECT d."fileKey" FROM customer_documents d WHERE d."requestId" = ANY($1::text[])`, [ids]);
  const deleted = await query(`DELETE FROM customer_requests WHERE id = ANY($1::text[]) RETURNING id,"fullName",status`, [ids]);
  let filesRemoved = 0, filesFailed = 0;
  for (const row of files.rows) {
    try { await deletePrivateFile(row.fileKey); filesRemoved++; }
    catch (error) { filesFailed++; console.error("Falha ao apagar arquivo no armazenamento:", row.fileKey, error); }
  }
  for (const row of deleted.rows) {
    await audit(req, "REQUEST_DELETED", row.id, { name: row.fullName, status: row.status });
  }
  return { deleted: deleted.rowCount ?? 0, filesRemoved, filesFailed };
}

adminRouter.post("/requests/bulk-delete", requireBoss, async (req: AdminRequest, res, next) => {
  try {
    const parsed = z.object({ ids: z.array(z.string().min(1).max(100)).min(1).max(5000) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Selecione ao menos um registro para apagar." });
    res.json(await deleteRequests(req, [...new Set(parsed.data.ids)]));
  } catch (e) { next(e); }
});

adminRouter.delete("/requests/:id", requireBoss, async (req: AdminRequest, res, next) => {
  try {
    const result = await deleteRequests(req, [String(req.params.id)]);
    if (!result.deleted) return res.status(404).json({ message: "Solicitação não encontrada." });
    res.json(result);
  } catch (e) { next(e); }
});

adminRouter.get("/requests/:id", async (req: AdminRequest, res, next) => {
  try {
    const scopeCondition = isBoss(req) ? "" : `AND "receivedAt" >= NOW() - INTERVAL '168 hours'`;
    const requestResult = await query(`SELECT * FROM customer_requests WHERE id=$1 ${scopeCondition}`, [req.params.id]);
    const item = requestResult.rows[0];
    if (!item) return res.status(404).json({ message: "Solicitação não encontrada ou fora do período de acesso da sua conta." });
    const docsResult = await query(`
      SELECT d.id,d."originalName",d.status,d."uploadedAt",d."fileKey",d."mimeType",d."verifiedAt",d."verifiedBy",d."documentOwner",t.name
      FROM customer_documents d JOIN document_types t ON t.id=d."documentTypeId"
      WHERE d."requestId"=$1`, [req.params.id]);
    const docs = await Promise.all(docsResult.rows.map(async d => ({
      id: d.id, name: d.name, originalName: d.originalName, status: d.status,
      owner: d.documentOwner || "HOLDER",
      mimeType: d.mimeType, isVerified: d.status === "APPROVED", verifiedAt: d.verifiedAt,
      uploadedAt: d.uploadedAt, viewUrl: await getPrivateFileUrl(d.fileKey)
    })));
    const { fileKey, ...safeItem } = item;
    await audit(req, "REQUEST_VIEWED", String(req.params.id));
    if (docs.length) {
      await audit(req, "DOCUMENT_LINKS_ISSUED", String(req.params.id), { documents: docs.length });
    }
    res.json({ ...safeItem, documents: docs });
  } catch (e) { next(e); }
});

// Conferência individual dos documentos. O contato só é liberado no painel
// quando todos os documentos da solicitação estiverem marcados como verificados.
adminRouter.patch("/requests/:requestId/documents/:documentId/verification", async (req: AdminRequest, res, next) => {
  try {
    const parsed = z.object({ verified: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Informe se o documento foi verificado." });

    const scopeCondition = isBoss(req) ? "" : `AND r."receivedAt" >= NOW() - INTERVAL '168 hours'`;
    const result = await query(`
      UPDATE customer_documents d
      SET status=$1, "verifiedAt"=CASE WHEN $2 THEN NOW() ELSE NULL END,
          "verifiedBy"=CASE WHEN $2 THEN $3 ELSE NULL END
      FROM customer_requests r
      WHERE d.id=$4 AND d."requestId"=$5 AND r.id=d."requestId" ${scopeCondition}
      RETURNING d.id,d.status,d."verifiedAt",d."verifiedBy"
    `, [parsed.data.verified ? "APPROVED" : "UPLOADED", parsed.data.verified, req.admin!.id, req.params.documentId, req.params.requestId]);

    if (!result.rowCount) return res.status(404).json({ message: "Documento não encontrado ou fora do período de acesso da sua conta." });
    await audit(req, parsed.data.verified ? "DOCUMENT_VERIFIED" : "DOCUMENT_UNVERIFIED", String(req.params.documentId), { requestId: req.params.requestId });
    const summary = await query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status='APPROVED')::int AS verified FROM customer_documents WHERE "requestId"=$1`, [req.params.requestId]);
    res.json({ ...result.rows[0], allDocumentsVerified: summary.rows[0].total > 0 && summary.rows[0].total === summary.rows[0].verified });
  } catch (e) { next(e); }
});

// Configuração de contato WhatsApp: o link wa.me abre o WhatsApp instalado
// e exige que o administrador confirme o envio manualmente.
const DEFAULT_WHATSAPP_MESSAGE = "Olá, {{nome}}! Aqui é da Casa da Laje. Sua documentação foi conferida e gostaríamos de conversar sobre o resultado da análise da sua solicitação.";

adminRouter.get("/settings/whatsapp", async (_req, res, next) => {
  try {
    const result = await query(`SELECT value FROM admin_settings WHERE key='whatsapp_contact'`);
    const value = result.rows[0]?.value || {};
    res.json({ phone: value.phone || "", message: value.message || DEFAULT_WHATSAPP_MESSAGE });
  } catch (e) { next(e); }
});

adminRouter.put("/settings/whatsapp", requireBoss, async (req: AdminRequest, res, next) => {
  try {
    const parsed = z.object({
      phone: z.string().trim().max(20).default(""),
      message: z.string().trim().min(5).max(1000)
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Informe uma mensagem válida (até 1.000 caracteres)." });
    const digits = parsed.data.phone.replace(/\D/g, "");
    if (digits && !([10,11,12,13].includes(digits.length))) {
      return res.status(400).json({ message: "Informe o número da empresa com DDD e código do país, ou deixe em branco." });
    }
    const phone = digits ? (digits.startsWith("55") ? `+${digits}` : `+55${digits}`) : "";
    const value = { phone, message: parsed.data.message };
    await query(`
      INSERT INTO admin_settings (key,value,"updatedBy","updatedAt")
      VALUES ('whatsapp_contact',$1::jsonb,$2,NOW())
      ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value,"updatedBy"=EXCLUDED."updatedBy","updatedAt"=NOW()
    `, [JSON.stringify(value), req.admin!.id]);
    await audit(req, "WHATSAPP_SETTINGS_UPDATED", "whatsapp_contact");
    res.json(value);
  } catch (e) { next(e); }
});

adminRouter.patch("/requests/:id/status", async (req: AdminRequest, res, next) => {
  try {
    const parsed = z.object({
      status: z.enum(["RECEIVED", "DOCUMENTS_PENDING", "IN_REVIEW", "CONTACTED", "COMPLETED", "REJECTED"]),
      notes: z.string().max(2000).optional()
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Status inválido." });
    const scopeCondition = isBoss(req) ? "" : `AND "receivedAt" >= NOW() - INTERVAL '168 hours'`;
    const before = await query(`SELECT status FROM customer_requests WHERE id=$1 ${scopeCondition}`, [req.params.id]);
    if (!before.rowCount) return res.status(404).json({ message: "Solicitação não encontrada ou fora do período de acesso da sua conta." });
    const updated = await query(
      `UPDATE customer_requests SET status=$1,notes=COALESCE($2,notes),"updatedAt"=NOW()
       WHERE id=$3 ${scopeCondition} RETURNING id,status,notes`,
      [parsed.data.status, parsed.data.notes ?? null, req.params.id]
    );
    if (!updated.rowCount) return res.status(404).json({ message: "Solicitação não encontrada ou fora do período de acesso da sua conta." });
    await audit(req, `STATUS_${parsed.data.status}`, String(req.params.id), { previousStatus: before.rows[0].status, newStatus: parsed.data.status });
    res.json(updated.rows[0]);
  } catch (e) { next(e); }
});

// Gestão de usuários administrativos: exclusiva do usuário-chefe.
adminRouter.get("/users", requireBoss, async (_req, res, next) => {
  try {
    const result = await query(`
      SELECT a.id,a.name,a.email,a.phone,a.cpf,a.state,a.city,a.street,a."addressComplement",
        a.role,a.active,a."phoneVerifiedAt",a."mustChangePassword",a."createdAt",creator.name AS "createdByName"
      FROM admins a LEFT JOIN admins creator ON creator.id=a."createdBy"
      ORDER BY a."createdAt" DESC
    `);
    res.json(result.rows);
  } catch (e) { next(e); }
});

adminRouter.post("/users", requireBoss, async (req: AdminRequest, res, next) => {
  try {
    const parsed = z.object({
      firstName: z.string().trim().min(1).max(60),
      lastName: z.string().trim().min(1).max(60),
      cpf: z.string().trim().min(11).max(14),
      phone: phoneSchema,
      state: z.string().trim().min(2).max(80),
      city: z.string().trim().min(2).max(120),
      street: z.string().trim().min(2).max(500),
      addressComplement: z.string().optional().default("")
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Preencha todos os campos obrigatórios do funcionário." });
    const data = parsed.data;
    const cpf = digitsOnly(data.cpf);
    if (!isValidCpf(cpf)) return res.status(400).json({ message: "CPF inválido. Confira os números informados." });
    let phone: string;
    try { phone = normalizePhone(data.phone); }
    catch (e: any) { return res.status(400).json({ message: e.message }); }

    let credentials: ReturnType<typeof makeCredentials>;
    try { credentials = makeCredentials(data.firstName, data.lastName); }
    catch (e: any) { return res.status(400).json({ message: e.message }); }

    const fullName = `${data.firstName} ${data.lastName}`.trim();
    const passwordHash = await bcrypt.hash(credentials.password, 12);
    const id = randomUUID();
    const result = await query(`
      INSERT INTO admins (id,email,"passwordHash",name,phone,cpf,state,city,street,"addressComplement",role,active,"createdBy","mustChangePassword")
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'STAFF',TRUE,$11,TRUE)
      RETURNING id,name,email,phone,cpf,state,city,street,"addressComplement",role,active,"mustChangePassword","createdAt"
    `, [id, credentials.email, passwordHash, fullName, phone, cpf, data.state, data.city, data.street,
      data.addressComplement, req.admin!.id]);
    await audit(req, "ADMIN_CREATED", id, { name: fullName, email: credentials.email, cpf });
    res.status(201).json({ ...result.rows[0], displayEmail: credentials.displayEmail, initialPassword: credentials.password });
  } catch (e: any) {
    if (e.code === "23505") return res.status(409).json({ message: "Já existe um funcionário com esse e-mail, CPF ou telefone." });
    next(e);
  }
});

adminRouter.patch("/users/:id/active", requireBoss, async (req: AdminRequest, res, next) => {
  try {
    const parsed = z.object({ active: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Informe se a conta deve ficar ativa." });
    if (req.params.id === req.admin!.id && !parsed.data.active) {
      return res.status(400).json({ message: "O usuário-chefe não pode desativar a própria conta." });
    }
    const result = await query(`
      UPDATE admins SET active=$1,
        "tokenVersion"=CASE WHEN $1=FALSE THEN "tokenVersion"+1 ELSE "tokenVersion" END,
        "updatedAt"=NOW()
      WHERE id=$2 AND role='STAFF'
      RETURNING id,name,email,phone,role,active
    `, [parsed.data.active, req.params.id]);
    if (!result.rowCount) return res.status(404).json({ message: "Usuário não encontrado ou não pode ser alterado por esta operação." });
    if (!parsed.data.active) {
      await query(`UPDATE admin_sessions SET "revokedAt"=NOW() WHERE "adminId"=$1 AND "revokedAt" IS NULL`, [req.params.id]);
    }
    await audit(req, parsed.data.active ? "ADMIN_ACTIVATED" : "ADMIN_DEACTIVATED", String(req.params.id));
    res.json(result.rows[0]);
  } catch (e) { next(e); }
});

// Presença, navegação e trilha de auditoria: somente o BOSS pode consultar.
adminRouter.post("/heartbeat", async (req: AdminRequest, res, next) => {
  try {
    await query(`UPDATE admin_sessions SET "lastSeenAt"=NOW() WHERE id=$1 AND "revokedAt" IS NULL`, [req.admin!.sessionId]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

adminRouter.post("/activity/navigation", async (req: AdminRequest, res, next) => {
  try {
    const parsed = z.object({
      page: z.string().trim().min(1).max(120),
      requestId: z.string().max(100).optional()
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Identificação da tela inválida." });
    await audit(req, "NAVIGATION", parsed.data.requestId ?? null, { page: parsed.data.page });
    res.status(201).json({ ok: true });
  } catch (e) { next(e); }
});

adminRouter.get("/monitoring/summary", requireBoss, async (_req, res, next) => {
  try {
    const [online, today] = await Promise.all([
      query(`
        SELECT DISTINCT ON (a.id) a.id,a.name,a.email,a.role,s."lastSeenAt",s."createdAt" AS "sessionStartedAt"
        FROM admin_sessions s JOIN admins a ON a.id=s."adminId"
        WHERE a.role='STAFF' AND a.active=TRUE AND s."revokedAt" IS NULL
          AND s."expiresAt">NOW() AND s."lastSeenAt">NOW()-INTERVAL '2 minutes'
        ORDER BY a.id,s."lastSeenAt" DESC
      `),
      query(`
        SELECT COUNT(*)::int AS total,
          COUNT(*) FILTER (WHERE l.action='LOGIN')::int AS logins,
          COUNT(*) FILTER (WHERE l.action='NAVIGATION')::int AS navigations,
          COUNT(*) FILTER (WHERE l.action LIKE 'STATUS_%')::int AS "recordChanges"
        FROM admin_audit_logs l JOIN admins a ON a.id=l."adminId"
        WHERE a.role='STAFF' AND l."createdAt">=DATE_TRUNC('day',NOW())
      `)
    ]);
    res.json({
      online: online.rows,
      today: { ...today.rows[0], accountChanges: 0 },
      infrastructure: { databasePool: getDbPoolStats() }
    });
  } catch (e) { next(e); }
});

adminRouter.get("/monitoring/:id", requireBoss, async (req, res, next) => {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page || "1"), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || "50"), 10) || 50));
    const offset = (page - 1) * limit;
    const exists = await query(`SELECT id,name,email,role FROM admins WHERE id=$1 AND role='STAFF'`, [req.params.id]);
    if (!exists.rowCount) return res.status(404).json({ message: "Funcionário não encontrado." });
    const result = await query(`
      SELECT l.id,l.action,l."entityId",l.details,l.ip,l."userAgent",l.route,l."createdAt"
      FROM admin_audit_logs l WHERE l."adminId"=$1
      ORDER BY l."createdAt" DESC LIMIT $2 OFFSET $3
    `, [req.params.id, limit, offset]);
    const count = await query(`SELECT COUNT(*)::int AS total FROM admin_audit_logs WHERE "adminId"=$1`, [req.params.id]);
    res.json({ user: exists.rows[0], items: result.rows, total: count.rows[0].total, page, limit });
  } catch (e) { next(e); }
});

adminRouter.get("/document-types", requireBoss, async (_req, res, next) => {
  try {
    const result = await query(`SELECT id,name,description,required,active,"sortOrder" FROM document_types ORDER BY "sortOrder" ASC`);
    res.json(result.rows);
  } catch (e) { next(e); }
});

adminRouter.post("/document-types", requireBoss, async (req, res, next) => {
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

adminRouter.patch("/document-types/:id", requireBoss, async (req, res, next) => {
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
