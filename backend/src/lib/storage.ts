import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env, storageConfigured } from "./env.js";

const client = storageConfigured ? new S3Client({
  region: env.S3_REGION,
  endpoint: env.S3_ENDPOINT,
  forcePathStyle: env.S3_FORCE_PATH_STYLE === "true",
  credentials: {
    accessKeyId: env.S3_ACCESS_KEY_ID!,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY!
  }
}) : null;

function getClient() {
  if (!client || !env.S3_BUCKET) {
    throw new Error("Armazenamento privado não configurado. Configure as variáveis S3 no backend.");
  }
  return client;
}

export async function createPrivateUploadUrl(key: string, mimeType: string) {
  const command = new PutObjectCommand({
    Bucket: env.S3_BUCKET!,
    Key: key,
    ContentType: mimeType
  });
  return getSignedUrl(getClient(), command, { expiresIn: 300 });
}

export async function privateFileExists(key: string) {
  try {
    const result = await getClient().send(new HeadObjectCommand({
      Bucket: env.S3_BUCKET!,
      Key: key
    }));
    return { exists: true, size: result.ContentLength ?? 0, mimeType: result.ContentType ?? "" };
  } catch (error: any) {
    if (error?.$metadata?.httpStatusCode === 404 || error?.name === "NotFound" || error?.name === "NoSuchKey") {
      return { exists: false, size: 0, mimeType: "" };
    }
    throw error;
  }
}

export async function getPrivateFileUrl(key: string) {
  return getSignedUrl(getClient(), new GetObjectCommand({
    Bucket: env.S3_BUCKET!,
    Key: key
  }), { expiresIn: 180 });
}
