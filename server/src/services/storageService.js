import fs from 'node:fs';
import path from 'node:path';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { STORAGE_PROVIDER, S3_CONFIG, UPLOADS_DIR } from '../config/env.js';
import { db } from '../db/index.js';

let s3Client = null;

function getS3Client() {
  if (!s3Client) {
    s3Client = new S3Client({
      region: S3_CONFIG.region || 'auto',
      endpoint: S3_CONFIG.endpoint,
      credentials:
        S3_CONFIG.accessKeyId && S3_CONFIG.secretAccessKey
          ? {
              accessKeyId: S3_CONFIG.accessKeyId,
              secretAccessKey: S3_CONFIG.secretAccessKey
            }
          : undefined
    });
  }
  return s3Client;
}

/**
 * Upload a processed image buffer to S3/R2 (when STORAGE_PROVIDER=s3)
 * or local server/uploads/ (when STORAGE_PROVIDER=local).
 */
export async function uploadBuffer(buffer, { filename, contentType = 'image/webp' }) {
  const safeName = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');

  if (STORAGE_PROVIDER === 's3' && S3_CONFIG.bucket) {
    const key = `evidence/${safeName}`;
    await getS3Client().send(
      new PutObjectCommand({
        Bucket: S3_CONFIG.bucket,
        Key: key,
        Body: buffer,
        ContentType: contentType
      })
    );
    const url = S3_CONFIG.publicBaseUrl
      ? `${S3_CONFIG.publicBaseUrl}/${key}`
      : `https://${S3_CONFIG.bucket}.s3.${S3_CONFIG.region}.amazonaws.com/${key}`;
    return { url, filename: safeName, key, provider: 's3' };
  }

  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  const filePath = path.join(UPLOADS_DIR, safeName);
  fs.writeFileSync(filePath, buffer);
  if (typeof db.saveMediaFile === 'function') {
    await db.saveMediaFile({
      filename: safeName,
      contentType,
      dataBase64: buffer.toString('base64')
    });
  }
  return { url: `/uploads/${safeName}`, filename: safeName, key: safeName, provider: 'local' };
}
