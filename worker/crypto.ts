import type { Env } from './types';

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function fromHex(hex: string): Uint8Array {
  const len = Math.floor(hex.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function getMasterSecret(env: Env): string {
  return (env.TOKEN_ENCRYPTION_KEY || 'ph-studio-dev-fallback-secret-change-me').trim();
}

async function deriveAesKey(env: Env): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(getMasterSecret(env))
  );
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

async function deriveHmacKey(env: Env): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(`media-sig:${getMasterSecret(env)}`),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

/**
 * Encrypts sensitive OAuth/Page tokens using AES-256-GCM before storing in D1.
 */
export async function encryptSecret(env: Env, plaintext: string): Promise<string> {
  const key = await deriveAesKey(env);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plaintext)
  );
  return `v1:${toHex(iv)}:${toHex(new Uint8Array(cipher))}`;
}

export async function decryptSecret(env: Env, encoded: string): Promise<string> {
  if (!encoded.startsWith('v1:')) {
    return encoded;
  }
  const parts = encoded.split(':');
  if (parts.length !== 3) {
    throw new Error('Token cifrado con formato inválido.');
  }
  const iv = fromHex(parts[1]);
  const cipher = fromHex(parts[2]);
  const key = await deriveAesKey(env);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  return new TextDecoder().decode(plain);
}

/**
 * Generates a short-lived HMAC-signed URL so Meta's servers can fetch a specific R2 asset
 * during publishing without making the R2 bucket public.
 */
export async function buildSignedMediaUrl(
  env: Env,
  origin: string,
  mediaUrl: string,
  ttlSeconds = 900
): Promise<string> {
  if (mediaUrl.startsWith('http://') || mediaUrl.startsWith('https://')) {
    return mediaUrl;
  }
  if (!mediaUrl.startsWith('/uploads/')) {
    return `${origin}${mediaUrl.startsWith('/') ? '' : '/'}${mediaUrl}`;
  }
  const key = mediaUrl.slice('/uploads/'.length);
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const hmacKey = await deriveHmacKey(env);
  const sigBuf = await crypto.subtle.sign(
    'HMAC',
    hmacKey,
    new TextEncoder().encode(`${key}:${exp}`)
  );
  const sig = toHex(new Uint8Array(sigBuf));
  return `${origin}/api/public-media/${encodeURIComponent(key)}?exp=${exp}&sig=${sig}`;
}

export async function verifyMediaSignature(
  env: Env,
  key: string,
  expStr: string | undefined,
  sigHex: string | undefined
): Promise<boolean> {
  if (!expStr || !sigHex) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  if (!/^[a-f0-9]{64}$/i.test(sigHex)) return false;

  const hmacKey = await deriveHmacKey(env);
  const expectedBuf = await crypto.subtle.sign(
    'HMAC',
    hmacKey,
    new TextEncoder().encode(`${key}:${exp}`)
  );
  const expected = new Uint8Array(expectedBuf);
  const actual = fromHex(sigHex);
  if (expected.length !== actual.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected[i] ^ actual[i];
  }
  return diff === 0;
}
