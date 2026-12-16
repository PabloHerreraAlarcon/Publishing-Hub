import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';

export type GlobalRole = 'admin' | 'client';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  title: string;
  global_role: GlobalRole;
  active: boolean;
  client_ids: string[];
  created_at: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      sessionToken?: string;
    }
  }
}

export const SESSION_COOKIE = 'grilla_session';
const SESSION_DAYS = 30;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  const expected = Buffer.from(hex, 'hex');
  const actual = crypto.scryptSync(password, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

export function setSessionCookie(res: Response, token: string) {
  const maxAgeSec = SESSION_DAYS * 24 * 60 * 60;
  const isProd = process.env.NODE_ENV === 'production';
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isProd) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

export function createSession(userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  db.prepare(
    `INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`
  ).run(token, userId, expires.toISOString(), now.toISOString());
  return token;
}

export function deleteSession(token: string) {
  db.prepare(`DELETE FROM sessions WHERE token = ?`).run(token);
}

export function getUserClientIds(userId: string): string[] {
  const rows = db
    .prepare(`SELECT client_id FROM user_client_access WHERE user_id = ?`)
    .all(userId) as { client_id: string }[];
  return rows.map((r) => r.client_id);
}

export function hydrateUser(row: Record<string, unknown>): AuthUser {
  const id = String(row.id);
  const globalRole: GlobalRole = row.global_role === 'admin' ? 'admin' : 'client';
  return {
    id,
    name: String(row.name ?? ''),
    email: String(row.email ?? ''),
    title: String(row.title ?? ''),
    global_role: globalRole,
    active: Boolean(row.active),
    client_ids: globalRole === 'admin' ? [] : getUserClientIds(id),
    created_at: String(row.created_at ?? ''),
  };
}

export function getAuthUserFromRequest(req: Request): { user: AuthUser; token: string } | null {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;

  const session = db
    .prepare(`SELECT token, user_id, expires_at FROM sessions WHERE token = ?`)
    .get(token) as { token: string; user_id: string; expires_at: string } | undefined;

  if (!session) return null;
  if (new Date(session.expires_at).getTime() < Date.now()) {
    deleteSession(token);
    return null;
  }

  const userRow = db
    .prepare(`SELECT * FROM users WHERE id = ?`)
    .get(session.user_id) as Record<string, unknown> | undefined;

  if (!userRow || !userRow.active) {
    deleteSession(token);
    return null;
  }

  return { user: hydrateUser(userRow), token };
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const auth = getAuthUserFromRequest(req);
  if (!auth) {
    res.status(401).json({ error: 'Debes iniciar sesión para acceder.' });
    return;
  }
  req.user = auth.user;
  req.sessionToken = auth.token;
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const auth = getAuthUserFromRequest(req);
  if (!auth) {
    res.status(401).json({ error: 'Debes iniciar sesión para acceder.' });
    return;
  }
  if (auth.user.global_role !== 'admin') {
    res.status(403).json({ error: 'Acceso restringido solo a administradores.' });
    return;
  }
  req.user = auth.user;
  req.sessionToken = auth.token;
  next();
}

export function canAccessClient(user: AuthUser, clientId: string): boolean {
  if (user.global_role === 'admin') return true;
  return user.client_ids.includes(clientId);
}
