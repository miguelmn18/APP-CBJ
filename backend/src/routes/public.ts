import { Router } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { query, pool } from "../db.js";
import { createPrivateUploadUrl, privateFileExists } from "../lib/storage.js";
import { env } from "../lib/env.js";

export const publicRouter = Router();

// Cache curto e compartilhado por requisições dentro desta réplica.
// Alterações administrativas aparecem em até 15 segundos, sem exigir reinício.
const DOCUMENT_TYPES_TTL_MS = 15_000;
let documentTypesCache: { rows: any[]; expiresAt: number } | null = null;
let documentTypesRefresh: Promise<any[]> | null = null;

async function getActiveDocumentTypes() {
  if (documentTypesCache && documentTypesCache.expiresAt > Date.now()) {
    return documentTypesCache.rows;
  }
  if (!documentTypesRefresh) {
    documentTypesRefresh = query(
      `SELECT id,name,description,required FROM document_types WHERE active=TRUE ORDER BY "sortOrder" ASC`
    ).then(result => {
      const rows = result.rows;
      documentTypesCache = { rows, expiresAt: Date.now() + DOCUMENT_TYPES_TTL_MS };
      return rows;
    }).finally(() => {
      documentTypesRefresh = null;
    });
  }
  return documentTypesRefresh;
}

function normalizeCustomerPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return `+55${digits}`;
  if (digits.length === 12 || digits.length === 13) return `+${digits}`;
  if (value.trim().startsWith("+") && digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  throw new Error("Informe um telefone válido com DDD.");
}

const prepareSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  phone: z.string().trim().min(10).max(20),
  maritalStatus: z.enum(["SINGLE", "MARRIED"]),
  spouse: z.object({
    fullName: z.string().trim().min(3).max(120),
    phone: z.string().trim().min(10).max(20)
  }).nullable().optional(),
  acquisitionType: z.enum(["FINANCING", "CONSORTIUM"]),
  houseStandard: z.enum(["BASIC", "STANDARD", "HIGH_STANDARD"]),
  privacyAccepted: z.literal(true),
  privacyVersion: z.string().max(30).optional(),
  analyticsSessionId: z.string().uuid().optional(),
  documents: z.array(z.object({
    documentTypeId: z.string().min(1).max(100),
    owner: z.enum(["HOLDER", "SPOUSE"]).default("HOLDER"),
    originalName: z.string().trim().min(1).max(180),
    mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
    sizeBytes: z.number().int().positive()
  })).min(1).max(16)
}).superRefine((data, ctx) => {
  if (data.maritalStatus === "MARRIED" && !data.spouse) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["spouse"], message: "Informe os dados do(a) cônjuge." });
  }
  if (data.maritalStatus === "SINGLE" && data.spouse) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["spouse"], message: "Dados de cônjuge não podem ser enviados para o perfil solteiro(a)." });
  }
  if (data.maritalStatus !== "MARRIED" && data.documents.some(document => document.owner === "SPOUSE")) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["documents"], message: "Documentos de cônjuge exigem estado civil casado(a)." });
  }
  if (data.maritalStatus === "MARRIED" && !data.documents.some(document => document.owner === "HOLDER")) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["documents"], message: "Envie ao menos um documento do titular da solicitação." });
  }
  if (data.maritalStatus === "MARRIED" && !data.documents.some(document => document.owner === "SPOUSE")) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["documents"], message: "Envie ao menos um documento do(a) cônjuge." });
  }
});

publicRouter.get("/document-types", async (_req, res, next) => {
  try {
    const rows = await getActiveDocumentTypes();
    res.setHeader("Cache-Control", "private, max-age=10");
    res.json(rows);
  } catch (error) {
    next(error);
  }
});

// Registra eventos anônimos do funil. Não coleta nome, telefone, IP ou documentos.
publicRouter.post("/analytics/event", async (req, res, next) => {
  try {
    const parsed = z.object({
      sessionId: z.string().uuid(),
      event: z.enum(["ENTRY", "DOCUMENTS_STARTED"])
    }).safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ message: "Evento de acompanhamento inválido." });
    }

    const loadTestRunId =
      env.LOAD_TEST_MODE === "true"
        ? req.get("x-load-test-run-id")!
        : null;

    await query(`
      INSERT INTO public_funnel_events
        (id,"sessionId",event,"loadTestRunId")
      VALUES ($1,$2,$3,$4)
      ON CONFLICT ("sessionId",event) DO NOTHING
    `, [
      randomUUID(),
      parsed.data.sessionId,
      parsed.data.event,
      loadTestRunId
    ]);

    res.status(202).json({ recorded: true });
  } catch (error) {
    next(error);
  }
});

// Cria uma sessão temporária e URLs assinadas. Os arquivos vão direto do navegador para o R2.
publicRouter.post("/uploads/prepare", async (req, res, next) => {
  try {
    const parsed = prepareSchema.safeParse(req.body);

    if (!parsed.success) {
      // Devolve os caminhos dos campos inválidos sem ecoar dados pessoais do formulário.
      const fieldErrors = parsed.error.issues.map(issue => ({
        path: issue.path.join("."),
        message: issue.message
      }));

      console.warn("[uploads/prepare] payload rejeitado:", fieldErrors);

      return res.status(400).json({
        message: "Confira os dados e os documentos selecionados.",
        errors: parsed.error.flatten(),
        fieldErrors
      });
    }

    const maxBytes = env.MAX_FILE_SIZE_MB * 1024 * 1024;
    if (parsed.data.documents.some(document => document.sizeBytes > maxBytes)) {
      return res.status(413).json({
        message: `Cada documento pode ter no máximo ${env.MAX_FILE_SIZE_MB} MB.`
      });
    }

    const filesPerType = new Map<string, number>();

    for (const document of parsed.data.documents) {
      const countKey = `${document.owner}:${document.documentTypeId}`;
      const count = (filesPerType.get(countKey) || 0) + 1;
      filesPerType.set(countKey, count);

      if (count > 2) {
        return res.status(400).json({
          message: "Cada tipo de documento aceita no máximo dois arquivos (frente e verso)."
        });
      }
    }

    const activeTypes = await getActiveDocumentTypes();
    const activeIds = new Set(activeTypes.map(type => String(type.id)));

    if (parsed.data.documents.some(document => !activeIds.has(document.documentTypeId))) {
      return res.status(400).json({
        message: "Um dos tipos de documento não está mais disponível."
      });
    }

    const requiredTypes = activeTypes.filter(type => type.required).map(type => String(type.id));
    const ownersToValidate = parsed.data.maritalStatus === "MARRIED" ? ["HOLDER", "SPOUSE"] : ["HOLDER"];
    for (const owner of ownersToValidate) {
      const providedForOwner = new Set(
        parsed.data.documents.filter(document => document.owner === owner).map(document => document.documentTypeId)
      );
      if (requiredTypes.some(typeId => !providedForOwner.has(typeId))) {
        return res.status(400).json({
          message: owner === "SPOUSE"
            ? "Envie todos os documentos obrigatórios do(a) cônjuge."
            : "Envie todos os seus documentos obrigatórios."
        });
      }
    }

    let phone: string;
    let spousePhone: string | null = null;
    try {
      phone = normalizeCustomerPhone(parsed.data.phone);
      spousePhone = parsed.data.spouse ? normalizeCustomerPhone(parsed.data.spouse.phone) : null;
    } catch (error: any) {
      return res.status(400).json({ message: error.message });
    }

    const loadTestRunId =
      env.LOAD_TEST_MODE === "true"
        ? req.get("x-load-test-run-id")!
        : null;

    const requestId = randomUUID();
    const docs = parsed.data.documents.map(document => ({
      id: randomUUID(),
      typeId: document.documentTypeId,
      key: loadTestRunId
        ? `load-tests/${loadTestRunId}/requests/${requestId}/${randomUUID()}`
        : `requests/${requestId}/${randomUUID()}`,
      originalName: document.originalName.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 180),
      mimeType: document.mimeType,
      sizeBytes: document.sizeBytes,
      owner: document.owner
    }));

    const sessionId = randomUUID();
    const payload = {
      requestId,
      fullName: parsed.data.fullName,
      phone,
      maritalStatus: parsed.data.maritalStatus || null,
      spouseName: parsed.data.spouse?.fullName || null,
      spousePhone,
      acquisitionType: parsed.data.acquisitionType,
      houseStandard: parsed.data.houseStandard,
      privacyAccepted: true,
      privacyVersion: parsed.data.privacyVersion || "v1",
      analyticsSessionId: parsed.data.analyticsSessionId || null,
      loadTestRunId,
      documents: docs
    };

    // Gera as URLs antes de gravar a sessão: se a assinatura falhar,
    // não deixa uma sessão temporária sem URLs entregues ao navegador.
    const uploads = await Promise.all(docs.map(async document => ({
      documentId: document.id,
      documentTypeId: document.typeId,
      originalName: document.originalName,
      mimeType: document.mimeType,
      sizeBytes: document.sizeBytes,
      uploadUrl: await createPrivateUploadUrl(document.key, document.mimeType)
    })));

    await query(
      `INSERT INTO customer_upload_sessions (id,payload,"expiresAt")
       VALUES ($1,$2::jsonb,NOW()+($3::text || ' minutes')::interval)`,
      [sessionId, JSON.stringify(payload), env.UPLOAD_SESSION_MINUTES]
    );

    res.status(201).json({
      uploadSessionId: sessionId,
      expiresInMinutes: env.UPLOAD_SESSION_MINUTES,
      uploads
    });
  } catch (error) {
    next(error);
  }
});

// Confirma que todos os objetos chegaram ao R2 antes de gravar a solicitação definitiva.
// A verificação do R2 ocorre antes da transação para não manter uma conexão/lock
// do PostgreSQL ocupados enquanto aguardamos a rede. A sessão é bloqueada novamente
// dentro da transação antes de gravar os dados, evitando finalizações duplicadas.
publicRouter.post("/requests/complete", async (req, res, next) => {
  const startedAt = Date.now();
  const input = z.object({ uploadSessionId: z.string().uuid() }).safeParse(req.body);

  if (!input.success) {
    return res.status(400).json({ message: "Sessão de envio inválida." });
  }

  type UploadPayload = {
    requestId: string;
    fullName: string;
    phone: string;
    acquisitionType: "FINANCING" | "CONSORTIUM";
    houseStandard: "BASIC" | "STANDARD" | "HIGH_STANDARD";
    maritalStatus?: "SINGLE" | "MARRIED" | null;
    spouseName?: string | null;
    spousePhone?: string | null;
    privacyAccepted: boolean;
    privacyVersion: string;
    analyticsSessionId?: string | null;
    loadTestRunId?: string | null;
    documents: Array<{
      id: string;
      typeId: string;
      key: string;
      originalName: string;
      mimeType: string;
      sizeBytes: number;
      owner?: "HOLDER" | "SPOUSE";
    }>;
  };

  let client: PoolClient | undefined;
  let transactionStarted = false;

  try {
    // Primeira leitura sem lock: evita segurar uma transação enquanto consulta o R2.
    const sessionLookupStartedAt = Date.now();
    const initialSessionResult = await query(
      `SELECT payload
         FROM customer_upload_sessions
        WHERE id=$1 AND "expiresAt" > NOW()`,
      [input.data.uploadSessionId]
    );

    const sessionLookupMs = Date.now() - sessionLookupStartedAt;
    const initialSession = initialSessionResult.rows[0];
    if (!initialSession) {
      return res.status(400).json({
        message: "A sessão de envio expirou. Reinicie o envio dos documentos."
      });
    }

    const initialPayload = initialSession.payload as UploadPayload;

    if (!Array.isArray(initialPayload.documents) || initialPayload.documents.length === 0) {
      return res.status(400).json({
        message: "Não foram encontrados documentos nesta sessão. Reinicie o envio."
      });
    }

    // O R2 é consultado em paralelo. Não baixamos os arquivos: HEAD verifica metadados.
    const r2StartedAt = Date.now();
    // privateFileExists usa semáforo global por processo para limitar HEAD simultâneos.
    const objects = await Promise.all(
      initialPayload.documents.map(async document => ({
        document,
        stored: await privateFileExists(document.key)
      }))
    );
    const r2DurationMs = Date.now() - r2StartedAt;

    const missing = objects.find(({ document, stored }) =>
      !stored.exists ||
      stored.size !== document.sizeBytes ||
      stored.mimeType !== document.mimeType
    );

    if (missing) {
      return res.status(409).json({
        message: `O arquivo "${missing.document.originalName}" não foi recebido corretamente. Tente enviá-lo novamente.`
      });
    }

    // Só adquirimos conexão e iniciamos transação depois de confirmar os arquivos.
    const databaseStartedAt = Date.now();
    client = await pool.connect();
    await client.query("BEGIN");
    transactionStarted = true;

    // O lock impede duas requisições concorrentes de concluir a mesma sessão.
    // Revalidamos a existência/validade porque outra requisição pode ter concluído
    // a sessão enquanto esta verificava os objetos no R2.
    const lockedSessionResult = await client.query(
      `SELECT payload
         FROM customer_upload_sessions
        WHERE id=$1 AND "expiresAt" > NOW()
        FOR UPDATE`,
      [input.data.uploadSessionId]
    );

    const lockedSession = lockedSessionResult.rows[0];
    if (!lockedSession) {
      await client.query("ROLLBACK");
      transactionStarted = false;
      return res.status(409).json({
        message: "Esta sessão já foi finalizada ou expirou. Se necessário, reinicie o envio dos documentos."
      });
    }

    // O payload da sessão é criado pelo servidor e não é editável pelo cliente.
    const payload = lockedSession.payload as UploadPayload;
    const due = new Date(Date.now() + 48 * 60 * 60 * 1000);

    await client.query(
      `INSERT INTO customer_requests
       (id,"fullName",phone,"maritalStatus","spouseName","spousePhone","acquisitionType","houseStandard","privacyAccepted","privacyVersion","contactDueAt","loadTestRunId")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE,$9,$10,$11)`,
      [
        payload.requestId,
        payload.fullName,
        payload.phone,
        payload.maritalStatus || null,
        payload.spouseName || null,
        payload.spousePhone || null,
        payload.acquisitionType,
        payload.houseStandard,
        payload.privacyVersion,
        due,
        payload.loadTestRunId || null
      ]
    );

    // Insere todos os documentos em uma única consulta, em vez de uma ida ao banco
    // para cada arquivo. O limite atual é de 16 documentos (128 parâmetros), abaixo
    // do limite de parâmetros do PostgreSQL.
    const documentValues: Array<string | number> = [];
    const documentRows = payload.documents.map((document, index) => {
      const offset = index * 8;
      documentValues.push(
        document.id,
        payload.requestId,
        document.typeId,
        document.key,
        document.originalName,
        document.mimeType,
        document.sizeBytes,
        document.owner || "HOLDER"
      );

      return `(
        $${offset + 1},
        $${offset + 2},
        $${offset + 3},
        $${offset + 4},
        $${offset + 5},
        $${offset + 6},
        $${offset + 7},
        $${offset + 8}
      )`;
    });

    await client.query(
      `INSERT INTO customer_documents
       (id,"requestId","documentTypeId","fileKey","originalName","mimeType","sizeBytes","documentOwner")
       VALUES ${documentRows.join(",")}`,
      documentValues
    );

    if (payload.analyticsSessionId) {
      await client.query(
        `INSERT INTO public_funnel_events
          (id,"sessionId",event,"loadTestRunId")
         VALUES ($1,$2,'COMPLETED',$3)
         ON CONFLICT ("sessionId",event) DO NOTHING`,
        [
          randomUUID(),
          payload.analyticsSessionId,
          payload.loadTestRunId || null
        ]
      );
    }

    const deletedSession = await client.query(
      `DELETE FROM customer_upload_sessions WHERE id=$1`,
      [input.data.uploadSessionId]
    );

    if (deletedSession.rowCount !== 1) {
      throw new Error("Não foi possível confirmar a finalização da sessão de envio.");
    }

    await client.query("COMMIT");
    transactionStarted = false;

    const databaseDurationMs = Date.now() - databaseStartedAt;
    console.info("[requests/complete] concluída", {
      documentCount: payload.documents.length,
      sessionLookupMs,
      r2VerificationMs: r2DurationMs,
      databaseTransactionMs: databaseDurationMs,
      totalMs: Date.now() - startedAt
    });

    return res.status(201).json({
      message: "Documentação recebida. A empresa entrará em contato em até 48 horas.",
      request: {
        id: payload.requestId,
        receivedAt: new Date(),
        contactDueAt: due,
        status: "RECEIVED"
      }
    });
  } catch (error) {
    if (client && transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("[requests/complete] falha ao desfazer transação:", rollbackError);
      }
    }

    next(error);
  } finally {
    client?.release();
  }
});
