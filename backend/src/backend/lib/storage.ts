import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { storageConfig, storageConfigured, env } from "./env.js";

const client = storageConfigured
  ? new S3Client({
      region: storageConfig.region,
      endpoint: storageConfig.endpoint,
      forcePathStyle: storageConfig.forcePathStyle,
      maxAttempts: 2,
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      credentials: {
        accessKeyId: storageConfig.accessKeyId!,
        secretAccessKey: storageConfig.secretAccessKey!
      }
    })
  : null;

function getClient() {
  if (!client || !storageConfig.bucket) {
    throw new Error(
      "Armazenamento privado não configurado. Configure R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID e R2_SECRET_ACCESS_KEY no backend."
    );
  }
  return client;
}

/**
 * Semáforo por processo para evitar rajadas ilimitadas de HEAD no R2.
 * A fila é limitada: em sobrecarga, falha de forma temporária e recuperável.
 */
let activeHeadRequests = 0;
const headQueue: Array<() => void> = [];

async function withHeadSlot<T>(operation: () => Promise<T>): Promise<T> {
  const maxConcurrent = env.R2_MAX_CONCURRENT;
  const maxQueue = env.R2_MAX_QUEUE;

  if (activeHeadRequests >= maxConcurrent) {
    if (headQueue.length >= maxQueue) {
      const error: any = new Error("Serviço de documentos ocupado. Tente novamente em instantes.");
      error.statusCode = 503;
      error.retryAfter = 3;
      throw error;
    }
    await new Promise<void>(resolve => headQueue.push(resolve));
  } else {
    activeHeadRequests++;
  }

  try {
    return await operation();
  } finally {
    const next = headQueue.shift();
    if (next) next();
    else activeHeadRequests--;
  }
}

export async function createPrivateUploadUrl(key: string, mimeType: string) {
  const command = new PutObjectCommand({
    Bucket: storageConfig.bucket!,
    Key: key,
    ContentType: mimeType
  });
  return getSignedUrl(getClient(), command, { expiresIn: 300 });
}

export async function privateFileExists(key: string) {
  return withHeadSlot(async () => {
    try {
      const result = await getClient().send(
        new HeadObjectCommand({ Bucket: storageConfig.bucket!, Key: key })
      );
      return {
        exists: true,
        size: result.ContentLength ?? 0,
        mimeType: result.ContentType ?? ""
      };
    } catch (error: any) {
      if (
        error?.$metadata?.httpStatusCode === 404 ||
        error?.name === "NotFound" ||
        error?.name === "NoSuchKey"
      ) {
        return { exists: false, size: 0, mimeType: "" };
      }
      throw error;
    }
  });
}

export async function getPrivateFileUrl(key: string) {
  const command = new GetObjectCommand({ Bucket: storageConfig.bucket!, Key: key });
  return getSignedUrl(getClient(), command, { expiresIn: 180 });
}

export async function deletePrivateFile(key: string) {
  await getClient().send(
    new DeleteObjectCommand({ Bucket: storageConfig.bucket!, Key: key })
  );
}
