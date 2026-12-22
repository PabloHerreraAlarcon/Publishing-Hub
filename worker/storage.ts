import type { Env } from './types';
import { randomHex } from './auth';

/**
 * STRICT $0 FREE-TIER GUARDRAILS FOR CLOUDFLARE R2
 * Cloudflare R2 Free Tier includes 10 GB/month across all buckets in the account.
 * We enforce a hard cap of 5 GB for PH Studio (leaving 5 GB safety cushion)
 * and a max single file size of 25 MB, plus automatic deletion of unreferenced objects.
 */
export const MAX_STORAGE_BYTES = 5 * 1024 * 1024 * 1024; // 5 GB hard cap
export const MAX_FILE_BYTES = 500 * 1024 * 1024; // 500 MB max per file (via R2 multipart upload)
export const MAX_SINGLE_UPLOAD_BYTES = 95 * 1024 * 1024; // 95 MB single-request limit (Cloudflare Free 100 MB cap)

const MIME_TO_EXT: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
};

export interface StorageUsage {
  usedBytes: number;
  limitBytes: number;
  fileCount: number;
  usedPercent: number;
}

export async function getStorageUsage(db: D1Database): Promise<StorageUsage> {
  const row = await db
    .prepare(`SELECT COALESCE(SUM(size_bytes), 0) as total, COUNT(*) as cnt FROM media_objects`)
    .first<{ total: number; cnt: number }>();

  const usedBytes = Number(row?.total || 0);
  const fileCount = Number(row?.cnt || 0);
  const usedPercent = Math.min(100, Math.round((usedBytes / MAX_STORAGE_BYTES) * 1000) / 10);
  return {
    usedBytes,
    limitBytes: MAX_STORAGE_BYTES,
    fileCount,
    usedPercent,
  };
}

function sanitizeFileKey(originalName: string, contentType: string): string {
  const dotIdx = originalName.lastIndexOf('.');
  const rawExt = dotIdx > 0 ? originalName.slice(dotIdx).toLowerCase() : '';
  const ext =
    /^\.[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : MIME_TO_EXT[contentType] || '.bin';
  const rawBase = dotIdx > 0 ? originalName.slice(0, dotIdx) : originalName;
  const safeBase =
    rawBase
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'pieza';

  return `${Date.now()}-${safeBase}-${randomHex(3)}${ext}`;
}

export async function uploadFileToR2(env: Env, file: File): Promise<string> {
  const contentType = (file.type || '').toLowerCase();
  if (!contentType.startsWith('image/') && !contentType.startsWith('video/')) {
    throw new Error('Solo se permiten imágenes o videos (PNG, JPG, WebP, MP4, MOV, WebM).');
  }

  if (file.size <= 0) {
    throw new Error('El archivo recibido está vacío.');
  }

  if (file.size > MAX_SINGLE_UPLOAD_BYTES) {
    throw new Error('Usa la subida multiparte para archivos mayores a 95 MB.');
  }

  const usage = await getStorageUsage(env.DB);
  if (usage.usedBytes + file.size > MAX_STORAGE_BYTES) {
    throw new Error(
      'Se alcanzó el tope de seguridad gratuito (5 GB) para evitar cobros en Cloudflare R2. Elimina publicaciones antiguas antes de subir nuevos archivos.'
    );
  }

  const key = sanitizeFileKey(file.name || 'pieza', contentType);

  await env.MEDIA.put(key, file.stream(), {
    httpMetadata: {
      contentType,
      cacheControl: 'private, max-age=31536000, immutable',
    },
  });

  await env.DB.prepare(
    `INSERT OR REPLACE INTO media_objects (key, size_bytes, content_type, created_at)
     VALUES (?, ?, ?, ?)`
  )
    .bind(key, file.size, contentType, new Date().toISOString())
    .run();

  return `/uploads/${key}`;
}

export async function createMultipartR2Upload(
  env: Env,
  opts: { filename: string; contentType: string; size: number }
): Promise<{ uploadId: string; key: string }> {
  const contentType = (opts.contentType || '').toLowerCase();
  if (!contentType.startsWith('image/') && !contentType.startsWith('video/')) {
    throw new Error('Solo se permiten imágenes o videos (PNG, JPG, WebP, MP4, MOV, WebM).');
  }
  if (!Number.isFinite(opts.size) || opts.size <= 0) {
    throw new Error('El archivo recibido está vacío.');
  }
  if (opts.size > MAX_FILE_BYTES) {
    throw new Error('El archivo supera el límite de 500 MB por archivo.');
  }
  const usage = await getStorageUsage(env.DB);
  if (usage.usedBytes + opts.size > MAX_STORAGE_BYTES) {
    throw new Error(
      'Se alcanzó el tope de seguridad gratuito (5 GB) para evitar cobros en Cloudflare R2. Elimina publicaciones antiguas antes de subir nuevos archivos.'
    );
  }

  const key = sanitizeFileKey(opts.filename || 'video.mp4', contentType);
  const mp = await env.MEDIA.createMultipartUpload(key, {
    httpMetadata: {
      contentType,
      cacheControl: 'private, max-age=31536000, immutable',
    },
  });
  return { uploadId: mp.uploadId, key };
}

export async function uploadMultipartR2Part(
  env: Env,
  opts: { key: string; uploadId: string; partNumber: number; body: ReadableStream | ArrayBuffer }
): Promise<{ partNumber: number; etag: string }> {
  if (!opts.key || opts.key.includes('/') || opts.key.includes('..')) {
    throw new Error('Clave de archivo inválida.');
  }
  const mp = env.MEDIA.resumeMultipartUpload(opts.key, opts.uploadId);
  const uploaded = await mp.uploadPart(opts.partNumber, opts.body);
  return { partNumber: uploaded.partNumber, etag: uploaded.etag };
}

export async function completeMultipartR2Upload(
  env: Env,
  opts: {
    key: string;
    uploadId: string;
    parts: Array<{ partNumber: number; etag: string }>;
    size: number;
    contentType: string;
  }
): Promise<string> {
  if (!opts.key || opts.key.includes('/') || opts.key.includes('..')) {
    throw new Error('Clave de archivo inválida.');
  }
  const mp = env.MEDIA.resumeMultipartUpload(opts.key, opts.uploadId);
  await mp.complete(opts.parts);

  await env.DB.prepare(
    `INSERT OR REPLACE INTO media_objects (key, size_bytes, content_type, created_at)
     VALUES (?, ?, ?, ?)`
  )
    .bind(opts.key, Math.max(0, Math.round(opts.size)), opts.contentType || 'video/mp4', new Date().toISOString())
    .run();

  return `/uploads/${opts.key}`;
}

export async function abortMultipartR2Upload(
  env: Env,
  opts: { key: string; uploadId: string }
): Promise<void> {
  if (!opts.key || opts.key.includes('/') || opts.key.includes('..')) return;
  try {
    const mp = env.MEDIA.resumeMultipartUpload(opts.key, opts.uploadId);
    await mp.abort();
  } catch {
    // ignore cleanup errors
  }
}

/**
 * Deletes any /uploads/<key> objects that are no longer referenced by any client or post.
 * Keeps R2 storage clean and well inside the free tier automatically.
 */
export async function cleanupOrphanMedia(env: Env, candidateUrls: string[]): Promise<void> {
  const keys = Array.from(
    new Set(
      candidateUrls
        .filter((u) => typeof u === 'string' && u.startsWith('/uploads/'))
        .map((u) => u.slice('/uploads/'.length).trim())
        .filter((k) => k.length > 0 && !k.includes('/'))
    )
  );

  for (const key of keys) {
    const url = `/uploads/${key}`;
    const likePattern = `%${url}%`;

    const refClient = await env.DB.prepare(
      `SELECT id FROM clients WHERE logo_url = ? OR icon_url = ? LIMIT 1`
    )
      .bind(url, url)
      .first();
    if (refClient) continue;

    const refPost = await env.DB.prepare(
      `SELECT id FROM posts WHERE image_url = ? OR media_urls LIKE ? LIMIT 1`
    )
      .bind(url, likePattern)
      .first();
    if (refPost) continue;

    await env.MEDIA.delete(key);
    await env.DB.prepare(`DELETE FROM media_objects WHERE key = ?`).bind(key).run();
  }
}
