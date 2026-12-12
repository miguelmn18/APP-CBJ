import { Router } from "express";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { query, pool } from "../db.js";
import { createPrivateUploadUrl, privateFileExists } from "../lib/storage.js";
import { env } from "../lib/env.js";

export const publicRouter = Router();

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
  acquisitionType: z.enum(["FINANCING", "CONSORTIUM"]),
  houseStandard: z.enum(["BASIC", "STANDARD", "HIGH_STANDARD"]),
  privacyAccepted: z.literal(true),
  privacyVersion: z.string().max(30).optional(),
  analyticsSessionId: z.string().uuid().optional(),
  documents: z.array(z.object({
    documentTypeId: z.string().min(1).max(100),
    originalName: z.string().trim().min(1).max(180),
    mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
    sizeBytes: z.number().int().positive()
  })).min(1).max(16)
});

publicRouter.get("/document-types", async (_req, res, next) => {
  try {
    const result = await query(
      `SELECT id,name,description,required FROM document_types WHERE active=TRUE ORDER BY "sortOrder" ASC`
    );
    res.json(result.rows);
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

    await query(`
      INSERT INTO public_funnel_events (id,"sessionId",event)
      VALUES ($1,$2,$3)
      ON CONFLICT ("sessionId",event) DO NOTHING
    `, [randomUUID(), parsed.data.sessionId, parsed.data.event]);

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

    const typeIds = parsed.data.documents.map(document => document.documentTypeId);
    const filesPerType = new Map<string, number>();

    for (const typeId of typeIds) {
      const count = (filesPerType.get(typeId) || 0) + 1;
      filesPerType.set(typeId, count);

      if (count > 2) {
        return res.status(400).json({
          message: "Cada tipo de documento aceita no máximo dois arquivos (frente e verso)."
        });
      }
    }

    const activeTypes = await query(
      `SELECT id,required FROM document_types WHERE active=TRUE`
    );
    const activeIds = new Set(activeTypes.rows.map(type => String(type.id)));

    if (parsed.data.documents.some(document => !activeIds.has(document.documentTypeId))) {
      return res.status(400).json({
        message: "Um dos tipos de documento não está mais disponível."
      });
    }

    const providedIds = new Set(typeIds);
    if (activeTypes.rows.some(type => type.required && !providedIds.has(String(type.id)))) {
      return res.status(400).json({
        message: "Envie todos os documentos obrigatórios."
      });
    }

    let phone: string;
    try {
      phone = normalizeCustomerPhone(parsed.data.phone);
    } catch (error: any) {
      return res.status(400).json({ message: error.message });
    }

    const requestId = randomUUID();
    const docs = parsed.data.documents.map(document => ({
      id: randomUUID(),
      typeId: document.documentTypeId,
      key: `requests/${requestId}/${randomUUID()}`,
      originalName: document.originalName.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 180),
      mimeType: document.mimeType,
      sizeBytes: document.sizeBytes
    }));

    const sessionId = randomUUID();
    const payload = {
      requestId,
      fullName: parsed.data.fullName,
      phone,
      acquisitionType: parsed.data.acquisitionType,
      houseStandard: parsed.data.houseStandard,
      privacyAccepted: true,
      privacyVersion: parsed.data.privacyVersion || "v1",
      analyticsSessionId: parsed.data.analyticsSessionId || null,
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
publicRouter.post("/requests/complete", async (req, res, next) => {
  const input = z.object({ uploadSessionId: z.string().uuid() }).safeParse(req.body);
  if (!input.success) {
    return res.status(400).json({ message: "Sessão de envio inválida." });
  }

  const client = await pool.connect();

  try {
    const sessionResult = await client.query(`
      SELECT payload FROM customer_upload_sessions
      WHERE id=$1 AND "expiresAt">NOW() FOR UPDATE
    `, [input.data.uploadSessionId]);

    const session = sessionResult.rows[0];
    if (!session) {
      return res.status(400).json({
        message: "A sessão de envio expirou. Reinicie o envio dos documentos."
      });
    }

    const payload = session.payload as {
      requestId: string;
      fullName: string;
      phone: string;
      acquisitionType: "FINANCING" | "CONSORTIUM";
      houseStandard: "BASIC" | "STANDARD" | "HIGH_STANDARD";
      privacyAccepted: boolean;
      privacyVersion: string;
      analyticsSessionId?: string | null;
      documents: Array<{
        id: string;
        typeId: string;
        key: string;
        originalName: string;
        mimeType: string;
        sizeBytes: number;
      }>;
    };

    const objects = await Promise.all(payload.documents.map(async document => ({
      document,
      stored: await privateFileExists(document.key)
    })));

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

    const due = new Date(Date.now() + 48 * 60 * 60 * 1000);

    await client.query("BEGIN");
    await client.query(
      `INSERT INTO customer_requests
       (id,"fullName",phone,"acquisitionType","houseStandard","privacyAccepted","privacyVersion","contactDueAt")
       VALUES ($1,$2,$3,$4,$5,TRUE,$6,$7)`,
      [
        payload.requestId,
        payload.fullName,
        payload.phone,
        payload.acquisitionType,
        payload.houseStandard,
        payload.privacyVersion,
        due
      ]
    );

    for (const document of payload.documents) {
      await client.query(
        `INSERT INTO customer_documents
         (id,"requestId","documentTypeId","fileKey","originalName","mimeType","sizeBytes")
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          document.id,
          payload.requestId,
          document.typeId,
          document.key,
          document.originalName,
          document.mimeType,
          document.sizeBytes
        ]
      );
    }

    if (payload.analyticsSessionId) {
      await client.query(`
        INSERT INTO public_funnel_events (id,"sessionId",event)
        VALUES ($1,$2,'COMPLETED')
        ON CONFLICT ("sessionId",event) DO NOTHING
      `, [randomUUID(), payload.analyticsSessionId]);
    }

    await client.query(
      `DELETE FROM customer_upload_sessions WHERE id=$1`,
      [input.data.uploadSessionId]
    );
    await client.query("COMMIT");

    res.status(201).json({
      message: "Documentação recebida. A empresa entrará em contato em até 48 horas.",
      request: {
        id: payload.requestId,
        receivedAt: new Date(),
        contactDueAt: due,
        status: "RECEIVED"
      }
    });
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {}
    next(error);
  } finally {
    client.release();
  }
});
