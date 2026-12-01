import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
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

export async function savePrivateFile(key: string, buffer: Buffer, mimeType: string) {
  if (!client || !env.S3_BUCKET) {
    throw new Error("Armazenamento privado não configurado. Configure as variáveis S3 no backend.");
  }
  await client.send(new PutObjectCommand({
    Bucket: env.S3_BUCKET, Key: key, Body: buffer, ContentType: mimeType
  }));
}

export async function getPrivateFileUrl(key: string) {
  if (!client || !env.S3_BUCKET) throw new Error("Armazenamento privado não configurado.");
  return getSignedUrl(client, new GetObjectCommand({
    Bucket: env.S3_BUCKET, Key: key
  }), { expiresIn: 180 });
}
