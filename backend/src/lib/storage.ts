import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { storageConfig, storageConfigured } from "./env.js";

const client = storageConfigured
  ? new S3Client({
      region: storageConfig.region,
      endpoint: storageConfig.endpoint,
      forcePathStyle: storageConfig.forcePathStyle,
      // Evita que o SDK acrescente checksum automático desnecessário
      // às URLs pré-assinadas de PUT para o R2.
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

export async function createPrivateUploadUrl(key: string, mimeType: string) {
  const command = new PutObjectCommand({
    Bucket: storageConfig.bucket!,
    Key: key,
    ContentType: mimeType
  });

  return getSignedUrl(getClient(), command, { expiresIn: 300 });
}

export async function privateFileExists(key: string) {
  try {
    const result = await getClient().send(
      new HeadObjectCommand({
        Bucket: storageConfig.bucket!,
        Key: key
      })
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
}

export async function getPrivateFileUrl(key: string) {
  const command = new GetObjectCommand({
    Bucket: storageConfig.bucket!,
    Key: key
  });

  return getSignedUrl(getClient(), command, { expiresIn: 180 });
}

export async function deletePrivateFile(key: string) {
  await getClient().send(
    new DeleteObjectCommand({
      Bucket: storageConfig.bucket!,
      Key: key
    })
  );
}
