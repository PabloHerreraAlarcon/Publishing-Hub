import type { AuthUser, Env, GlobalRole } from './types';

export const SESSION_COOKIE = 'grilla_session';
const SESSION_DAYS = 30;
const PBKDF2_ITERATIONS = 100000; // Max native Web Crypto iterations supported by Cloudflare Workers

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function fromHex(hex: string): Uint8Array {
  const len = hex.length / 2;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function randomHex(byteLength: number): string {
  const buf = new Uint8Array(byteLength);
  crypto.getRandomValues(buf);
  return toHex(buf);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `pbkdf2:${PBKDF2_ITERATIONS}:${toHex(salt)}:${toHex(new Uint8Array(derived))}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 1000 || iterations > 100000) return false;
  const salt = fromHex(parts[2]);
  const expected = fromHex(parts[3]);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    expected.length * 8
  );
  return timingSafeEqualBytes(new Uint8Array(derived), expected);
}

export function parseCookies(cookieHeader: string | undefined | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    try {
      out[key] = decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      out[key] = part.slice(idx + 1).trim();
    }
  }
  return out;
}

export function buildSessionCookie(token: string, isHttps: boolean): string {
  const maxAgeSec = SESSION_DAYS * 24 * 60 * 60;
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export function buildClearSessionCookie(isHttps: boolean): string {
  const parts = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
  if (isHttps) parts.push('Secure');
  return parts.join('; ');
}

export async function createSession(db: D1Database, userId: string): Promise<string> {
  const token = randomHex(32);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db
    .prepare(`INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`)
    .bind(token, userId, expires.toISOString(), now.toISOString())
    .run();
  return token;
}

export async function deleteSession(db: D1Database, token: string): Promise<void> {
  await db.prepare(`DELETE FROM sessions WHERE token = ?`).bind(token).run();
}

export async function getUserClientIds(db: D1Database, userId: string): Promise<string[]> {
  const { results } = await db
    .prepare(`SELECT client_id FROM user_client_access WHERE user_id = ?`)
    .bind(userId)
    .all<{ client_id: string }>();
  return (results ?? []).map((r) => r.client_id);
}

export async function hydrateUser(
  db: D1Database,
  row: Record<string, unknown>
): Promise<AuthUser> {
  const id = String(row.id);
  const globalRole: GlobalRole =
    row.global_role === 'admin'
      ? 'admin'
      : row.global_role === 'manager'
        ? 'manager'
        : 'client';
  return {
    id,
    name: String(row.name ?? ''),
    email: String(row.email ?? ''),
    title: String(row.title ?? ''),
    global_role: globalRole,
    active: Boolean(row.active),
    client_ids: globalRole === 'admin' ? [] : await getUserClientIds(db, id),
    created_at: String(row.created_at ?? ''),
  };
}

export async function getAuthUserFromRequest(
  env: Env,
  req: Request
): Promise<{ user: AuthUser; token: string } | null> {
  const cookies = parseCookies(req.headers.get('cookie'));
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;

  const session = await env.DB.prepare(
    `SELECT token, user_id, expires_at FROM sessions WHERE token = ?`
  )
    .bind(token)
    .first<{ token: string; user_id: string; expires_at: string }>();

  if (!session) return null;
  if (new Date(session.expires_at).getTime() < Date.now()) {
    await deleteSession(env.DB, token);
    return null;
  }

  const userRow = await env.DB.prepare(`SELECT * FROM users WHERE id = ?`)
    .bind(session.user_id)
    .first<Record<string, unknown>>();

  if (!userRow || !userRow.active) {
    await deleteSession(env.DB, token);
    return null;
  }

  return { user: await hydrateUser(env.DB, userRow), token };
}

export function canAccessClient(user: AuthUser, clientId: string): boolean {
  if (user.global_role === 'admin') return true;
  return user.client_ids.includes(clientId);
}
