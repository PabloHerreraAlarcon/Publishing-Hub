import { Hono } from 'hono';
import type { Context, Next } from 'hono';
import type { AuthUser, Env } from './types';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  canAccessClient,
  createSession,
  deleteSession,
  getAuthUserFromRequest,
  hashPassword,
  hydrateUser,
  randomHex,
  verifyPassword,
} from './auth';
import {
  abortMultipartR2Upload,
  cleanupOrphanMedia,
  completeMultipartR2Upload,
  createMultipartR2Upload,
  getStorageUsage,
  uploadFileToR2,
  uploadMultipartR2Part,
} from './storage';
import {
  generateLocalEditorialCopy,
  generateWithGemini,
  generateWithOpenAICompatible,
  type ClientBrandProfile,
} from './copyGenerator';
import { decryptSecret, encryptSecret, verifyMediaSignature } from './crypto';
import {
  discoverLinkedInAccounts,
  discoverMetaAccounts,
  exchangeMetaLongLivedToken,
  publishPostNow,
  runScheduledPublisher,
  testSocialConnection,
} from './publisher';
import { fetchClientAnalytics } from './analytics';
import {
  fetchSocialInbox,
  replyToSocialComment,
  suggestReplyWithBrandVoice,
} from './inbox';
import { recordClientActivity } from './notifications';
import {
  buildYouTubeOAuthUrl,
  discoverYouTubeChannels,
  exchangeYouTubeOAuthCode,
  getGoogleOAuthCredentials,
} from './youtube';

type Variables = {
  user?: AuthUser;
  sessionToken?: string;
};

const app = new Hono<{ Bindings: Env; Variables: Variables }>();

const ALLOWED_PLATFORMS = new Set([
  'instagram',
  'facebook',
  'linkedin',
  'youtube',
  'google_business',
  'tiktok',
]);

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 36) || 'empresa'
  );
}

function normalizeMediaUrls(mediaUrlsInput: unknown, fallbackImageUrl = ''): string[] {
  if (Array.isArray(mediaUrlsInput)) {
    return mediaUrlsInput
      .map((u) => String(u ?? '').trim())
      .filter(Boolean)
      .slice(0, 10);
  }
  if (typeof mediaUrlsInput === 'string' && mediaUrlsInput.trim()) {
    try {
      const parsed = JSON.parse(mediaUrlsInput);
      if (Array.isArray(parsed)) {
        const cleaned = parsed
          .map((u) => String(u ?? '').trim())
          .filter(Boolean)
          .slice(0, 10);
        if (cleaned.length > 0) return cleaned;
      }
    } catch {
      // fall through
    }
  }
  return fallbackImageUrl.trim() ? [fallbackImageUrl.trim()] : [];
}

function normalizePlatforms(platformsInput: unknown, fallbackPlatform = 'instagram'): string[] {
  const clean = (arr: unknown[]): string[] => {
    const out: string[] = [];
    for (const item of arr) {
      const p = String(item ?? '').trim();
      if (ALLOWED_PLATFORMS.has(p) && !out.includes(p)) out.push(p);
    }
    return out;
  };

  if (Array.isArray(platformsInput)) {
    const list = clean(platformsInput);
    if (list.length > 0) return list;
  }

  if (typeof platformsInput === 'string' && platformsInput.trim()) {
    try {
      const parsed = JSON.parse(platformsInput);
      if (Array.isArray(parsed)) {
        const list = clean(parsed);
        if (list.length > 0) return list;
      }
    } catch {
      // fall through
    }
  }

  return ALLOWED_PLATFORMS.has(fallbackPlatform) ? [fallbackPlatform] : ['instagram'];
}

function hydratePostRow(
  row: Record<string, unknown>,
  comments: Record<string, unknown>[],
  publications: Record<string, unknown>[] = []
) {
  const media_urls = normalizeMediaUrls(row.media_urls, String(row.image_url ?? ''));
  const image_url = media_urls[0] ?? String(row.image_url ?? '');
  const platforms = normalizePlatforms(row.platforms, String(row.platform ?? 'instagram'));
  const platform = platforms[0] ?? 'instagram';
  return {
    ...row,
    platform,
    platforms,
    image_url,
    media_urls,
    auto_publish: row.auto_publish !== 0,
    hidden_from_client: Boolean(row.hidden_from_client),
    comments: comments.map((c) => ({
      ...c,
      resolved: Boolean(c.resolved),
    })),
    publications,
  };
}

async function getPostPublications(db: D1Database, postId: string) {
  const { results } = await db
    .prepare(`SELECT * FROM post_publications WHERE post_id = ? ORDER BY updated_at DESC`)
    .bind(postId)
    .all<Record<string, unknown>>();
  return results ?? [];
}

async function getConnectedPlatforms(db: D1Database, clientId: string): Promise<string[]> {
  const { results } = await db
    .prepare(`SELECT platform FROM client_social_accounts WHERE client_id = ? AND status = 'connected'`)
    .bind(clientId)
    .all<{ platform: string }>();
  return (results ?? []).map((r) => r.platform);
}

async function getPostsWithComments(
  db: D1Database,
  clientId: string,
  excludeHidden = false
) {
  const { results: posts } = await db
    .prepare(
      excludeHidden
        ? `SELECT * FROM posts WHERE client_id = ? AND COALESCE(hidden_from_client, 0) = 0 ORDER BY scheduled_date ASC, scheduled_time ASC, created_at ASC`
        : `SELECT * FROM posts WHERE client_id = ? ORDER BY scheduled_date ASC, scheduled_time ASC, created_at ASC`
    )
    .bind(clientId)
    .all<Record<string, unknown>>();

  const [{ results: allComments }, { results: allPubs }] = await Promise.all([
    db
      .prepare(
        `SELECT c.* FROM comments c
         INNER JOIN posts p ON p.id = c.post_id
         WHERE p.client_id = ?
         ORDER BY c.created_at ASC`
      )
      .bind(clientId)
      .all<Record<string, unknown>>(),
    db
      .prepare(
        `SELECT pp.* FROM post_publications pp
         INNER JOIN posts p ON p.id = pp.post_id
         WHERE p.client_id = ?
         ORDER BY pp.updated_at DESC`
      )
      .bind(clientId)
      .all<Record<string, unknown>>(),
  ]);

  const commentsByPost = new Map<string, Record<string, unknown>[]>();
  for (const cm of allComments ?? []) {
    const pid = String(cm.post_id);
    const list = commentsByPost.get(pid) ?? [];
    list.push(cm);
    commentsByPost.set(pid, list);
  }

  const pubsByPost = new Map<string, Record<string, unknown>[]>();
  for (const pub of allPubs ?? []) {
    const pid = String(pub.post_id);
    const list = pubsByPost.get(pid) ?? [];
    list.push(pub);
    pubsByPost.set(pid, list);
  }

  return (posts ?? []).map((p) =>
    hydratePostRow(
      p,
      commentsByPost.get(String(p.id)) ?? [],
      pubsByPost.get(String(p.id)) ?? []
    )
  );
}

async function getClientStats(db: D1Database, clientId: string) {
  const { results: rows } = await db
    .prepare(`SELECT status, COUNT(*) as cnt FROM posts WHERE client_id = ? GROUP BY status`)
    .bind(clientId)
    .all<{ status: string; cnt: number }>();

  const stats = {
    total: 0,
    pending: 0,
    approved: 0,
    changes_requested: 0,
    published: 0,
    unresolved_comments: 0,
  };

  for (const row of rows ?? []) {
    const count = Number(row.cnt);
    stats.total += count;
    if (row.status === 'pending') stats.pending = count;
    if (row.status === 'approved') stats.approved = count;
    if (row.status === 'changes_requested') stats.changes_requested = count;
    if (row.status === 'published') stats.published = count;
  }

  const unresolvedRow = await db
    .prepare(
      `SELECT COUNT(*) as cnt FROM comments c
       INNER JOIN posts p ON p.id = c.post_id
       WHERE p.client_id = ? AND c.resolved = 0 AND c.author_role = 'client'`
    )
    .bind(clientId)
    .first<{ cnt: number }>();

  stats.unresolved_comments = Number(unresolvedRow?.cnt || 0);
  return stats;
}

async function getAccessibleClientsForUser(db: D1Database, user: AuthUser) {
  let clients: Record<string, unknown>[] = [];
  if (user.global_role === 'admin') {
    const res = await db
      .prepare(`SELECT * FROM clients ORDER BY created_at ASC`)
      .all<Record<string, unknown>>();
    clients = res.results ?? [];
  } else if (user.client_ids.length > 0) {
    const placeholders = user.client_ids.map(() => '?').join(',');
    const res = await db
      .prepare(`SELECT * FROM clients WHERE id IN (${placeholders}) ORDER BY created_at ASC`)
      .bind(...user.client_ids)
      .all<Record<string, unknown>>();
    clients = res.results ?? [];
  }

  return Promise.all(
    clients.map(async (c) => {
      const cid = String(c.id);
      const [stats, connected_platforms] = await Promise.all([
        getClientStats(db, cid),
        getConnectedPlatforms(db, cid),
      ]);
      return {
        ...c,
        use_brand_theme: c.use_brand_theme !== 0 && c.use_brand_theme !== false,
        stats,
        connected_platforms,
      };
    })
  );
}

async function requireAuth(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  next: Next
) {
  const auth = await getAuthUserFromRequest(c.env, c.req.raw);
  if (!auth) {
    return c.json({ error: 'Debes iniciar sesión para acceder.' }, 401);
  }
  c.set('user', auth.user);
  c.set('sessionToken', auth.token);
  await next();
}

async function requireAdmin(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  next: Next
) {
  const auth = await getAuthUserFromRequest(c.env, c.req.raw);
  if (!auth) {
    return c.json({ error: 'Debes iniciar sesión para acceder.' }, 401);
  }
  if (auth.user.global_role !== 'admin') {
    return c.json({ error: 'Acceso restringido solo a administradores.' }, 403);
  }
  c.set('user', auth.user);
  c.set('sessionToken', auth.token);
  await next();
}

async function requireEditor(
  c: Context<{ Bindings: Env; Variables: Variables }>,
  next: Next
) {
  const auth = await getAuthUserFromRequest(c.env, c.req.raw);
  if (!auth) {
    return c.json({ error: 'Debes iniciar sesión para acceder.' }, 401);
  }
  if (auth.user.global_role !== 'admin' && auth.user.global_role !== 'manager') {
    return c.json({ error: 'Acceso restringido a administradores y gestores de marca.' }, 403);
  }
  c.set('user', auth.user);
  c.set('sessionToken', auth.token);
  await next();
}

async function readJsonBody(c: Context): Promise<Record<string, unknown>> {
  try {
    return (await c.req.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function isHttpsRequest(req: Request): boolean {
  try {
    return new URL(req.url).protocol === 'https:';
  } catch {
    return true;
  }
}

// ==========================================
// HEALTH & STORAGE USAGE
// ==========================================
app.get('/api/health', (c) => {
  return c.json({ ok: true, service: 'ph-studio', runtime: 'cloudflare-workers' });
});

app.get('/api/storage/usage', requireAdmin, async (c) => {
  const usage = await getStorageUsage(c.env.DB);
  return c.json(usage);
});

// ==========================================
// AUTH-PROTECTED MEDIA SERVING FROM R2
// ==========================================
app.get('/uploads/:key', requireAuth, async (c) => {
  const key = c.req.param('key');
  if (!key || key.includes('/') || key.includes('..')) {
    return c.json({ error: 'Archivo inválido.' }, 400);
  }

  const rangeHeader = c.req.header('range');
  const ifNoneMatch = c.req.header('if-none-match');

  // Fast 304 conditional check without reading body
  if (ifNoneMatch && !rangeHeader) {
    const head = await c.env.MEDIA.head(key);
    if (!head) return c.json({ error: 'Archivo no encontrado.' }, 404);
    if (head.httpEtag === ifNoneMatch) {
      return new Response(null, {
        status: 304,
        headers: {
          ETag: head.httpEtag,
          'Cache-Control': 'private, max-age=31536000, immutable',
        },
      });
    }
  }

  let rangeOpt: R2Range | undefined;
  if (rangeHeader && rangeHeader.startsWith('bytes=')) {
    const [startStr, endStr] = rangeHeader.replace('bytes=', '').split('-');
    const offset = startStr ? Number(startStr) : undefined;
    const end = endStr ? Number(endStr) : undefined;
    if (offset !== undefined && !Number.isNaN(offset)) {
      rangeOpt =
        end !== undefined && !Number.isNaN(end) && end >= offset
          ? { offset, length: end - offset + 1 }
          : { offset };
    }
  }

  const object = await c.env.MEDIA.get(key, rangeOpt ? { range: rangeOpt } : undefined);
  if (!object) {
    return c.json({ error: 'Archivo no encontrado.' }, 404);
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  if (!headers.get('content-type')) {
    headers.set('content-type', 'application/octet-stream');
  }
  headers.set('etag', object.httpEtag);
  headers.set('accept-ranges', 'bytes');
  headers.set('cache-control', 'private, max-age=31536000, immutable');

  if (rangeOpt && object.range && 'offset' in object.range) {
    const start = object.range.offset ?? 0;
    const len = object.range.length ?? object.size - start;
    const end = start + len - 1;
    headers.set('content-range', `bytes ${start}-${end}/${object.size}`);
    headers.set('content-length', String(len));
    return new Response(object.body, { status: 206, headers });
  }

  headers.set('content-length', String(object.size));
  return new Response(object.body, { status: 200, headers });
});

// ==========================================
// AUTHENTICATION & SESSION ENDPOINTS
// ==========================================
app.post('/api/auth/login', async (c) => {
  const body = await readJsonBody(c);
  const cleanEmail = String(body.email ?? '').trim().toLowerCase();
  const cleanPassword = String(body.password ?? '');

  if (!cleanEmail || !cleanPassword) {
    return c.json({ error: 'Ingresa tu correo y contraseña.' }, 400);
  }

  const row = await c.env.DB.prepare(`SELECT * FROM users WHERE lower(email) = ?`)
    .bind(cleanEmail)
    .first<Record<string, unknown>>();

  if (!row || !(await verifyPassword(cleanPassword, String(row.password_hash ?? '')))) {
    return c.json({ error: 'Correo o contraseña incorrectos.' }, 401);
  }

  if (!row.active) {
    return c.json(
      { error: 'Tu acceso se encuentra desactivado. Contacta al administrador.' },
      403
    );
  }

  const user = await hydrateUser(c.env.DB, row);
  const token = await createSession(c.env.DB, user.id);
  c.header('Set-Cookie', buildSessionCookie(token, isHttpsRequest(c.req.raw)));

  return c.json({
    user,
    clients: await getAccessibleClientsForUser(c.env.DB, user),
  });
});

app.post('/api/auth/logout', requireAuth, async (c) => {
  const token = c.get('sessionToken');
  if (token) await deleteSession(c.env.DB, token);
  c.header('Set-Cookie', buildClearSessionCookie(isHttpsRequest(c.req.raw)));
  return c.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, async (c) => {
  const user = c.get('user')!;
  return c.json({
    user,
    clients: await getAccessibleClientsForUser(c.env.DB, user),
  });
});

app.patch('/api/auth/password', requireAuth, async (c) => {
  const user = c.get('user')!;
  const body = await readJsonBody(c);
  const cur = String(body.current_password ?? '');
  const next = String(body.new_password ?? '');

  if (next.length < 6) {
    return c.json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' }, 400);
  }

  const row = await c.env.DB.prepare(`SELECT * FROM users WHERE id = ?`)
    .bind(user.id)
    .first<Record<string, unknown>>();

  if (!row || !(await verifyPassword(cur, String(row.password_hash ?? '')))) {
    return c.json({ error: 'La contraseña actual no es correcta.' }, 400);
  }

  const newHash = await hashPassword(next);
  await c.env.DB.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`)
    .bind(newHash, user.id)
    .run();

  return c.json({ ok: true });
});

// ==========================================
// ADMIN USER & MULTI-COMPANY ACCESS MANAGEMENT
// ==========================================
app.get('/api/users', requireAdmin, async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT * FROM users ORDER BY created_at ASC`).all<
    Record<string, unknown>
  >();
  const hydrated = await Promise.all((results ?? []).map((r) => hydrateUser(c.env.DB, r)));
  return c.json(hydrated);
});

app.post('/api/users', requireAdmin, async (c) => {
  const body = await readJsonBody(c);
  const cleanName = String(body.name ?? '').trim();
  const cleanEmail = String(body.email ?? '').trim().toLowerCase();
  const cleanTitle = String(body.title ?? '').trim();
  const cleanPass = String(body.password ?? '');
  const role =
    body.global_role === 'admin'
      ? 'admin'
      : body.global_role === 'manager'
        ? 'manager'
        : 'client';
  const client_ids = Array.isArray(body.client_ids) ? body.client_ids : [];

  if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
    return c.json({ error: 'Nombre y correo electrónico válido son obligatorios.' }, 400);
  }
  if (cleanPass.length < 6) {
    return c.json({ error: 'La contraseña debe tener al menos 6 caracteres.' }, 400);
  }

  const exists = await c.env.DB.prepare(`SELECT id FROM users WHERE lower(email) = ?`)
    .bind(cleanEmail)
    .first();
  if (exists) {
    return c.json({ error: 'Ya existe un usuario registrado con ese correo.' }, 409);
  }

  const id = `usr_${randomHex(5)}`;
  const now = new Date().toISOString();
  const passHash = await hashPassword(cleanPass);

  await c.env.DB.prepare(
    `INSERT INTO users (id, name, email, title, global_role, password_hash, active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
  )
    .bind(id, cleanName, cleanEmail, cleanTitle, role, passHash, now)
    .run();

  if (role === 'client' || role === 'manager') {
    for (const cid of client_ids) {
      if (typeof cid === 'string' && cid.trim()) {
        await c.env.DB.prepare(
          `INSERT OR IGNORE INTO user_client_access (user_id, client_id) VALUES (?, ?)`
        )
          .bind(id, cid.trim())
          .run();
      }
    }
  }

  const created = await c.env.DB.prepare(`SELECT * FROM users WHERE id = ?`)
    .bind(id)
    .first<Record<string, unknown>>();
  return c.json(await hydrateUser(c.env.DB, created!), 201);
});

app.patch('/api/users/:id', requireAdmin, async (c) => {
  const id = c.req.param('id');
  const currentUser = c.get('user')!;
  const body = await readJsonBody(c);

  const existing = await c.env.DB.prepare(`SELECT * FROM users WHERE id = ?`)
    .bind(id)
    .first<Record<string, unknown>>();
  if (!existing) {
    return c.json({ error: 'Usuario no encontrado.' }, 404);
  }

  const nextName = body.name !== undefined ? String(body.name).trim() : String(existing.name);
  const nextEmail =
    body.email !== undefined
      ? String(body.email).trim().toLowerCase()
      : String(existing.email);
  const nextTitle = body.title !== undefined ? String(body.title).trim() : String(existing.title);
  const nextRole =
    body.global_role !== undefined
      ? body.global_role === 'admin'
        ? 'admin'
        : body.global_role === 'manager'
          ? 'manager'
          : 'client'
      : String(existing.global_role);
  const nextActive =
    body.active !== undefined ? (body.active ? 1 : 0) : Number(existing.active);

  if (id === currentUser.id && (!nextActive || nextRole !== 'admin')) {
    return c.json({ error: 'No puedes desactivar ni quitar permisos a tu propia cuenta.' }, 400);
  }

  if (nextEmail !== String(existing.email).toLowerCase()) {
    const clash = await c.env.DB.prepare(`SELECT id FROM users WHERE lower(email) = ? AND id != ?`)
      .bind(nextEmail, id)
      .first();
    if (clash) {
      return c.json({ error: 'Ese correo ya pertenece a otro usuario.' }, 409);
    }
  }

  let nextHash = String(existing.password_hash);
  if (typeof body.password === 'string' && body.password.trim()) {
    if (body.password.trim().length < 6) {
      return c.json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' }, 400);
    }
    nextHash = await hashPassword(body.password.trim());
  }

  await c.env.DB.prepare(
    `UPDATE users SET name = ?, email = ?, title = ?, global_role = ?, password_hash = ?, active = ?
     WHERE id = ?`
  )
    .bind(nextName, nextEmail, nextTitle, nextRole, nextHash, nextActive, id)
    .run();

  if (Array.isArray(body.client_ids)) {
    await c.env.DB.prepare(`DELETE FROM user_client_access WHERE user_id = ?`).bind(id).run();
    if (nextRole === 'client' || nextRole === 'manager') {
      for (const cid of body.client_ids) {
        if (typeof cid === 'string' && cid.trim()) {
          await c.env.DB.prepare(
            `INSERT OR IGNORE INTO user_client_access (user_id, client_id) VALUES (?, ?)`
          )
            .bind(id, cid.trim())
            .run();
        }
      }
    }
  }

  if (!nextActive) {
    await c.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(id).run();
  }

  const updated = await c.env.DB.prepare(`SELECT * FROM users WHERE id = ?`)
    .bind(id)
    .first<Record<string, unknown>>();
  return c.json(await hydrateUser(c.env.DB, updated!));
});

app.delete('/api/users/:id', requireAdmin, async (c) => {
  const id = c.req.param('id');
  const currentUser = c.get('user')!;
  if (id === currentUser.id) {
    return c.json({ error: 'No puedes eliminar tu propia cuenta de administrador.' }, 400);
  }
  const result = await c.env.DB.prepare(`DELETE FROM users WHERE id = ?`).bind(id).run();
  if (!result.meta?.changes) {
    return c.json({ error: 'Usuario no encontrado.' }, 404);
  }
  return c.json({ ok: true });
});

// ==========================================
// UPLOADS TO R2 (WITH STRICT $0 FREE-TIER CAPS)
// ==========================================
app.post('/api/upload', requireEditor, async (c) => {
  try {
    const formData = await c.req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return c.json({ error: 'No se recibió ningún archivo.' }, 400);
    }
    const url = await uploadFileToR2(c.env, file);
    return c.json({ url });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error subiendo archivo.';
    return c.json({ error: msg }, msg.includes('tope') || msg.includes('límite') ? 413 : 400);
  }
});

app.post('/api/upload/multiple', requireEditor, async (c) => {
  try {
    const formData = await c.req.formData();
    const rawFiles = formData.getAll('files').filter((f): f is File => f instanceof File);
    if (rawFiles.length === 0) {
      return c.json({ error: 'No se recibieron archivos.' }, 400);
    }
    const urls: string[] = [];
    for (const file of rawFiles.slice(0, 10)) {
      urls.push(await uploadFileToR2(c.env, file));
    }
    return c.json({ urls });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error subiendo archivos.';
    return c.json({ error: msg }, msg.includes('tope') || msg.includes('límite') ? 413 : 400);
  }
});

// ==========================================
// CLIENTS
// ==========================================
app.get('/api/clients', requireAuth, async (c) => {
  return c.json(await getAccessibleClientsForUser(c.env.DB, c.get('user')!));
});

app.post('/api/clients', requireAdmin, async (c) => {
  const body = await readJsonBody(c);
  const name = String(body.name ?? '').trim();
  if (!name) {
    return c.json({ error: 'El nombre de la empresa es obligatorio.' }, 400);
  }

  const validNewUsers: Array<{ name: string; email: string; title: string; password: string }> = [];
  if (Array.isArray(body.new_users)) {
    const seenEmails = new Set<string>();
    for (const raw of body.new_users as Record<string, unknown>[]) {
      const uName = String(raw?.name ?? '').trim();
      const uEmail = String(raw?.email ?? '').trim().toLowerCase();
      const uTitle = String(raw?.title ?? '').trim();
      const uPass = String(raw?.password ?? '').trim();

      if (!uName || !uEmail || !uEmail.includes('@')) {
        return c.json(
          { error: 'Cada integrante nuevo debe tener nombre y correo electrónico válido.' },
          400
        );
      }
      if (uPass.length < 6) {
        return c.json(
          { error: `La contraseña de ${uName} debe tener al menos 6 caracteres.` },
          400
        );
      }
      if (seenEmails.has(uEmail)) {
        return c.json({ error: `El correo ${uEmail} está duplicado en el formulario.` }, 400);
      }
      seenEmails.add(uEmail);

      const exists = await c.env.DB.prepare(`SELECT id FROM users WHERE lower(email) = ?`)
        .bind(uEmail)
        .first();
      if (exists) {
        return c.json(
          {
            error: `El correo ${uEmail} ya existe. Selecciónalo en "Usuarios existentes" en lugar de crearlo nuevamente.`,
          },
          409
        );
      }
      validNewUsers.push({ name: uName, email: uEmail, title: uTitle, password: uPass });
    }
  }

  const id = `cli_${randomHex(5)}`;
  const initials =
    (body.logo_initials && String(body.logo_initials).trim().slice(0, 2).toUpperCase()) ||
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') ||
    'EM';

  let token = body.share_token ? slugify(String(body.share_token)) : slugify(name);
  const existingToken = await c.env.DB.prepare(`SELECT id FROM clients WHERE share_token = ?`)
    .bind(token)
    .first();
  if (existingToken) {
    token = `${token}-${randomHex(2)}`;
  }

  const assigned_user_ids = Array.isArray(body.assigned_user_ids) ? body.assigned_user_ids : [];
  let resolvedContact = String(body.contact_name ?? '').trim();
  if (!resolvedContact && validNewUsers.length > 0) {
    resolvedContact = validNewUsers[0].name;
  }
  if (!resolvedContact && assigned_user_ids.length > 0) {
    const firstUser = await c.env.DB.prepare(`SELECT name FROM users WHERE id = ?`)
      .bind(String(assigned_user_ids[0]))
      .first<{ name: string }>();
    if (firstUser?.name) resolvedContact = firstUser.name;
  }

  const now = new Date().toISOString();
  const useBrandTheme = body.use_brand_theme === false || body.use_brand_theme === 0 ? 0 : 1;
  await c.env.DB.prepare(
    `INSERT INTO clients (
      id, name, handle, industry, location, brand_color, use_brand_theme, logo_initials,
      logo_url, icon_url, contact_name, share_token, agency_note,
      brand_voice, target_audience, services, default_cta, brand_rules, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      name,
      String(body.handle ?? '').trim() || `@${slugify(name).replace(/-/g, '')}`,
      String(body.industry ?? '').trim(),
      String(body.location ?? '').trim(),
      String(body.brand_color ?? '').trim() || '#1D4ED8',
      useBrandTheme,
      initials,
      String(body.logo_url ?? '').trim(),
      String(body.icon_url ?? '').trim(),
      resolvedContact || `Equipo ${name}`,
      token,
      String(body.agency_note ?? '').trim() ||
        `¡Hola equipo ${name}! Aquí pueden revisar la programación de contenidos del mes, aprobar publicaciones y dejarnos sus observaciones.`,
      String(body.brand_voice ?? '').trim(),
      String(body.target_audience ?? '').trim(),
      String(body.services ?? '').trim(),
      String(body.default_cta ?? '').trim(),
      String(body.brand_rules ?? '').trim(),
      now
    )
    .run();

  for (const uid of assigned_user_ids) {
    if (typeof uid === 'string' && uid.trim()) {
      await c.env.DB.prepare(
        `INSERT OR IGNORE INTO user_client_access (user_id, client_id) VALUES (?, ?)`
      )
        .bind(uid.trim(), id)
        .run();
    }
  }

  const createdUsers: Array<{ id: string; name: string; email: string; title: string }> = [];
  for (const nu of validNewUsers) {
    const uid = `usr_${randomHex(5)}`;
    const passHash = await hashPassword(nu.password);
    await c.env.DB.prepare(
      `INSERT INTO users (id, name, email, title, global_role, password_hash, active, created_at)
       VALUES (?, ?, ?, ?, 'client', ?, 1, ?)`
    )
      .bind(uid, nu.name, nu.email, nu.title, passHash, now)
      .run();
    await c.env.DB.prepare(
      `INSERT OR IGNORE INTO user_client_access (user_id, client_id) VALUES (?, ?)`
    )
      .bind(uid, id)
      .run();
    createdUsers.push({ id: uid, name: nu.name, email: nu.email, title: nu.title });
  }

  const created = await c.env.DB.prepare(`SELECT * FROM clients WHERE id = ?`)
    .bind(id)
    .first<Record<string, unknown>>();
  return c.json(
    { ...created, stats: await getClientStats(c.env.DB, id), created_users: createdUsers },
    201
  );
});

app.patch('/api/clients/:id', requireEditor, async (c) => {
  const id = String(c.req.param('id') ?? '');
  const actor = c.get('user')!;
  const body = await readJsonBody(c);

  const existing = await c.env.DB.prepare(`SELECT * FROM clients WHERE id = ?`)
    .bind(id)
    .first<Record<string, unknown>>();
  if (!existing) {
    return c.json({ error: 'Empresa no encontrada.' }, 404);
  }

  // Gestor de Marca: strictly scoped to assigned companies & ONLY Brand Manual fields
  if (actor.global_role === 'manager') {
    if (!canAccessClient(actor, id)) {
      return c.json({ error: 'No tienes acceso a esta empresa.' }, 403);
    }
    const brandVoice =
      body.brand_voice !== undefined ? String(body.brand_voice).trim() : String(existing.brand_voice ?? '');
    const targetAudience =
      body.target_audience !== undefined
        ? String(body.target_audience).trim()
        : String(existing.target_audience ?? '');
    const services =
      body.services !== undefined ? String(body.services).trim() : String(existing.services ?? '');
    const defaultCta =
      body.default_cta !== undefined ? String(body.default_cta).trim() : String(existing.default_cta ?? '');
    const brandRules =
      body.brand_rules !== undefined ? String(body.brand_rules).trim() : String(existing.brand_rules ?? '');

    await c.env.DB.prepare(
      `UPDATE clients SET brand_voice = ?, target_audience = ?, services = ?, default_cta = ?, brand_rules = ? WHERE id = ?`
    )
      .bind(brandVoice, targetAudience, services, defaultCta, brandRules, id)
      .run();

    const updated = await c.env.DB.prepare(`SELECT * FROM clients WHERE id = ?`)
      .bind(id)
      .first<Record<string, unknown>>();
    return c.json({
      ...updated,
      use_brand_theme: updated?.use_brand_theme !== 0 && updated?.use_brand_theme !== false,
      stats: await getClientStats(c.env.DB, id),
      connected_platforms: await getConnectedPlatforms(c.env.DB, id),
      created_users: [],
    });
  }

  const validNewUsers: Array<{ name: string; email: string; title: string; password: string }> = [];
  if (Array.isArray(body.new_users)) {
    const seenEmails = new Set<string>();
    for (const raw of body.new_users as Record<string, unknown>[]) {
      const uName = String(raw?.name ?? '').trim();
      const uEmail = String(raw?.email ?? '').trim().toLowerCase();
      const uTitle = String(raw?.title ?? '').trim();
      const uPass = String(raw?.password ?? '').trim();

      if (!uName || !uEmail || !uEmail.includes('@')) {
        return c.json(
          { error: 'Cada integrante nuevo debe tener nombre y correo electrónico válido.' },
          400
        );
      }
      if (uPass.length < 6) {
        return c.json(
          { error: `La contraseña de ${uName} debe tener al menos 6 caracteres.` },
          400
        );
      }
      if (seenEmails.has(uEmail)) {
        return c.json({ error: `El correo ${uEmail} está duplicado en el formulario.` }, 400);
      }
      seenEmails.add(uEmail);

      const exists = await c.env.DB.prepare(`SELECT id FROM users WHERE lower(email) = ?`)
        .bind(uEmail)
        .first();
      if (exists) {
        return c.json(
          { error: `El correo ${uEmail} ya existe. Selecciónalo en "Usuarios existentes".` },
          409
        );
      }
      validNewUsers.push({ name: uName, email: uEmail, title: uTitle, password: uPass });
    }
  }

  const fields = [
    'name',
    'handle',
    'industry',
    'location',
    'brand_color',
    'logo_initials',
    'logo_url',
    'icon_url',
    'contact_name',
    'share_token',
    'agency_note',
    'brand_voice',
    'target_audience',
    'services',
    'default_cta',
    'brand_rules',
    'whatsapp_phone',
    'og_title',
    'og_description',
  ] as const;

  const nextValues: Record<string, string> = {};
  for (const field of fields) {
    if (body[field] !== undefined) {
      nextValues[field] =
        field === 'share_token' ? slugify(String(body[field])) : String(body[field]).trim();
    } else {
      nextValues[field] = String(existing[field] ?? '');
    }
  }

  if (nextValues.share_token !== existing.share_token) {
    const clash = await c.env.DB.prepare(
      `SELECT id FROM clients WHERE share_token = ? AND id != ?`
    )
      .bind(nextValues.share_token, id)
      .first();
    if (clash) {
      return c.json({ error: 'Ese enlace privado ya está en uso por otra empresa.' }, 409);
    }
  }

  const oldMediaCandidates: string[] = [];
  if (existing.logo_url && existing.logo_url !== nextValues.logo_url) {
    oldMediaCandidates.push(String(existing.logo_url));
  }
  if (existing.icon_url && existing.icon_url !== nextValues.icon_url) {
    oldMediaCandidates.push(String(existing.icon_url));
  }

  const nextUseBrandTheme =
    body.use_brand_theme !== undefined
      ? body.use_brand_theme === false || body.use_brand_theme === 0
        ? 0
        : 1
      : existing.use_brand_theme === 0
        ? 0
        : 1;

  await c.env.DB.prepare(
    `UPDATE clients SET
      name = ?, handle = ?, industry = ?, location = ?, brand_color = ?, use_brand_theme = ?,
      logo_initials = ?, logo_url = ?, icon_url = ?, contact_name = ?, share_token = ?, agency_note = ?,
      brand_voice = ?, target_audience = ?, services = ?, default_cta = ?, brand_rules = ?,
      whatsapp_phone = ?, og_title = ?, og_description = ?
     WHERE id = ?`
  )
    .bind(
      nextValues.name,
      nextValues.handle,
      nextValues.industry,
      nextValues.location,
      nextValues.brand_color,
      nextUseBrandTheme,
      nextValues.logo_initials.slice(0, 2).toUpperCase(),
      nextValues.logo_url,
      nextValues.icon_url,
      nextValues.contact_name,
      nextValues.share_token,
      nextValues.agency_note,
      nextValues.brand_voice,
      nextValues.target_audience,
      nextValues.services,
      nextValues.default_cta,
      nextValues.brand_rules,
      nextValues.whatsapp_phone,
      nextValues.og_title,
      nextValues.og_description,
      id
    )
    .run();

  if (Array.isArray(body.assigned_user_ids)) {
    await c.env.DB.prepare(`DELETE FROM user_client_access WHERE client_id = ?`).bind(id).run();
    for (const uid of body.assigned_user_ids) {
      if (typeof uid === 'string' && uid.trim()) {
        await c.env.DB.prepare(
          `INSERT OR IGNORE INTO user_client_access (user_id, client_id) VALUES (?, ?)`
        )
          .bind(uid.trim(), id)
          .run();
      }
    }
  }

  const now = new Date().toISOString();
  const createdUsers: Array<{ id: string; name: string; email: string; title: string }> = [];
  for (const nu of validNewUsers) {
    const uid = `usr_${randomHex(5)}`;
    const passHash = await hashPassword(nu.password);
    await c.env.DB.prepare(
      `INSERT INTO users (id, name, email, title, global_role, password_hash, active, created_at)
       VALUES (?, ?, ?, ?, 'client', ?, 1, ?)`
    )
      .bind(uid, nu.name, nu.email, nu.title, passHash, now)
      .run();
    await c.env.DB.prepare(
      `INSERT OR IGNORE INTO user_client_access (user_id, client_id) VALUES (?, ?)`
    )
      .bind(uid, id)
      .run();
    createdUsers.push({ id: uid, name: nu.name, email: nu.email, title: nu.title });
  }

  if (oldMediaCandidates.length > 0) {
    await cleanupOrphanMedia(c.env, oldMediaCandidates);
  }

  const updated = await c.env.DB.prepare(`SELECT * FROM clients WHERE id = ?`)
    .bind(id)
    .first<Record<string, unknown>>();
  return c.json({
    ...updated,
    stats: await getClientStats(c.env.DB, id),
    created_users: createdUsers,
  });
});

app.delete('/api/clients/:id', requireAdmin, async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT logo_url, icon_url FROM clients WHERE id = ?`)
    .bind(id)
    .first<{ logo_url: string; icon_url: string }>();
  if (!existing) {
    return c.json({ error: 'Empresa no encontrada.' }, 404);
  }

  const { results: clientPosts } = await c.env.DB.prepare(
    `SELECT image_url, media_urls FROM posts WHERE client_id = ?`
  )
    .bind(id)
    .all<{ image_url: string; media_urls: string }>();

  const candidateUrls: string[] = [existing.logo_url, existing.icon_url];
  for (const p of clientPosts ?? []) {
    candidateUrls.push(...normalizeMediaUrls(p.media_urls, p.image_url));
  }

  await c.env.DB.prepare(`DELETE FROM clients WHERE id = ?`).bind(id).run();
  await cleanupOrphanMedia(c.env, candidateUrls);

  return c.json({ ok: true });
});

// ==========================================
// CLIENT PORTAL & POSTS
// ==========================================
app.get('/api/portal/:shareToken', requireAuth, async (c) => {
  const shareToken = c.req.param('shareToken');
  const client = await c.env.DB.prepare(`SELECT * FROM clients WHERE share_token = ?`)
    .bind(shareToken)
    .first<Record<string, unknown>>();

  if (!client) {
    return c.json({ error: 'Empresa no encontrada.' }, 404);
  }

  const clientId = String(client.id);
  if (!canAccessClient(c.get('user')!, clientId)) {
    return c.json({ error: 'No tienes permiso para ver el calendario de esta empresa.' }, 403);
  }

  const [stats, posts, connected_platforms] = await Promise.all([
    getClientStats(c.env.DB, clientId),
    getPostsWithComments(c.env.DB, clientId, true),
    getConnectedPlatforms(c.env.DB, clientId),
  ]);

  return c.json({
    client: {
      ...client,
      use_brand_theme: client.use_brand_theme !== 0 && client.use_brand_theme !== false,
      stats,
      connected_platforms,
    },
    posts,
  });
});

app.get('/api/clients/:clientId/posts', requireAuth, async (c) => {
  const clientId = String(c.req.param('clientId') ?? '');
  if (!canAccessClient(c.get('user')!, clientId)) {
    return c.json({ error: 'No tienes acceso a esta empresa.' }, 403);
  }
  const client = await c.env.DB.prepare(`SELECT id FROM clients WHERE id = ?`)
    .bind(clientId)
    .first();
  if (!client) {
    return c.json({ error: 'Empresa no encontrada.' }, 404);
  }
  return c.json(await getPostsWithComments(c.env.DB, clientId));
});

app.post('/api/clients/:clientId/posts', requireEditor, async (c) => {
  const clientId = String(c.req.param('clientId') ?? '');
  if (!canAccessClient(c.get('user')!, clientId)) {
    return c.json({ error: 'No tienes acceso a esta empresa.' }, 403);
  }
  const client = await c.env.DB.prepare(`SELECT id FROM clients WHERE id = ?`)
    .bind(clientId)
    .first();
  if (!client) {
    return c.json({ error: 'Empresa no encontrada.' }, 404);
  }

  const body = await readJsonBody(c);
  const title = String(body.title ?? '').trim();
  const scheduled_date = String(body.scheduled_date ?? '').trim();

  if (!title || !scheduled_date) {
    return c.json({ error: 'Título y fecha de publicación son obligatorios.' }, 400);
  }

  const normalizedMedia = normalizeMediaUrls(body.media_urls, String(body.image_url ?? ''));
  const coverUrl = normalizedMedia[0] ?? '';
  const normalizedPlatforms = normalizePlatforms(
    body.platforms,
    String(body.platform ?? 'instagram')
  );
  const primaryPlatform = normalizedPlatforms[0];

  const id = `post_${randomHex(5)}`;
  const now = new Date().toISOString();
  const autoPublishInt = body.auto_publish === false || body.auto_publish === 0 ? 0 : 1;
  const hiddenInt = body.hidden_from_client === true || body.hidden_from_client === 1 ? 1 : 0;

  await c.env.DB.prepare(
    `INSERT INTO posts (
      id, client_id, title, scheduled_date, scheduled_time, platform, platforms, format,
      pillar, copy, hashtags, image_url, media_urls, status, auto_publish, hidden_from_client, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      clientId,
      title,
      scheduled_date,
      String(body.scheduled_time ?? '18:00').trim(),
      primaryPlatform,
      JSON.stringify(normalizedPlatforms),
      String(body.format ?? 'post').trim(),
      String(body.pillar ?? 'Contenido').trim() || 'Contenido',
      String(body.copy ?? ''),
      String(body.hashtags ?? '').trim(),
      coverUrl,
      JSON.stringify(normalizedMedia),
      String(body.status ?? 'pending').trim(),
      autoPublishInt,
      hiddenInt,
      now,
      now
    )
    .run();

  const created = await c.env.DB.prepare(`SELECT * FROM posts WHERE id = ?`)
    .bind(id)
    .first<Record<string, unknown>>();
  return c.json(hydratePostRow(created!, [], []), 201);
});

app.patch('/api/posts/:id', requireEditor, async (c) => {
  const id = String(c.req.param('id') ?? '');
  const body = await readJsonBody(c);

  const existing = await c.env.DB.prepare(`SELECT * FROM posts WHERE id = ?`)
    .bind(id)
    .first<Record<string, unknown>>();
  if (!existing) {
    return c.json({ error: 'Publicación no encontrada.' }, 404);
  }
  if (!canAccessClient(c.get('user')!, String(existing.client_id))) {
    return c.json({ error: 'No tienes acceso a esta empresa.' }, 403);
  }

  const prevMedia = normalizeMediaUrls(existing.media_urls, String(existing.image_url ?? ''));

  const fields = [
    'title',
    'scheduled_date',
    'scheduled_time',
    'platform',
    'format',
    'pillar',
    'copy',
    'hashtags',
    'image_url',
    'status',
  ] as const;

  const nextValues: Record<string, string> = {};
  for (const f of fields) {
    nextValues[f] = body[f] !== undefined ? String(body[f]) : String(existing[f] ?? '');
  }

  const nextMedia =
    body.media_urls !== undefined
      ? normalizeMediaUrls(body.media_urls)
      : body.image_url !== undefined
        ? normalizeMediaUrls(undefined, nextValues.image_url)
        : prevMedia;

  const coverUrl = nextMedia[0] ?? '';

  const nextPlatforms =
    body.platforms !== undefined
      ? normalizePlatforms(body.platforms, nextValues.platform)
      : body.platform !== undefined
        ? normalizePlatforms(undefined, nextValues.platform)
        : normalizePlatforms(existing.platforms, String(existing.platform ?? 'instagram'));
  const primaryPlatform = nextPlatforms[0];

  const now = new Date().toISOString();
  const statusChanged = nextValues.status.trim() !== String(existing.status ?? '');
  const actor = c.get('user')!;
  const nextUpdatedBy = statusChanged ? actor.name : String(existing.status_updated_by ?? '');
  const nextUpdatedAt = statusChanged ? now : String(existing.status_updated_at ?? '');
  const nextAutoPublish =
    body.auto_publish !== undefined
      ? body.auto_publish
        ? 1
        : 0
      : existing.auto_publish === 0
        ? 0
        : 1;
  const nextHidden =
    body.hidden_from_client !== undefined
      ? body.hidden_from_client
        ? 1
        : 0
      : existing.hidden_from_client
        ? 1
        : 0;

  await c.env.DB.prepare(
    `UPDATE posts SET
      title = ?, scheduled_date = ?, scheduled_time = ?, platform = ?, platforms = ?, format = ?,
      pillar = ?, copy = ?, hashtags = ?, image_url = ?, media_urls = ?, status = ?, auto_publish = ?,
      hidden_from_client = ?, status_updated_by = ?, status_updated_at = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(
      nextValues.title.trim(),
      nextValues.scheduled_date.trim(),
      nextValues.scheduled_time.trim(),
      primaryPlatform,
      JSON.stringify(nextPlatforms),
      nextValues.format.trim(),
      nextValues.pillar.trim(),
      nextValues.copy,
      nextValues.hashtags.trim(),
      coverUrl,
      JSON.stringify(nextMedia),
      nextValues.status.trim(),
      nextAutoPublish,
      nextHidden,
      nextUpdatedBy,
      nextUpdatedAt,
      now,
      id
    )
    .run();

  const removedMedia = prevMedia.filter((u) => !nextMedia.includes(u));
  if (removedMedia.length > 0) {
    await cleanupOrphanMedia(c.env, removedMedia);
  }

  const updated = await c.env.DB.prepare(`SELECT * FROM posts WHERE id = ?`)
    .bind(id)
    .first<Record<string, unknown>>();
  const [{ results: comments }, publications] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM comments WHERE post_id = ? ORDER BY created_at ASC`)
      .bind(id)
      .all<Record<string, unknown>>(),
    getPostPublications(c.env.DB, String(id)),
  ]);

  return c.json(hydratePostRow(updated!, comments ?? [], publications));
});

app.post('/api/posts/:id/duplicate', requireEditor, async (c) => {
  const existing = await c.env.DB.prepare(`SELECT * FROM posts WHERE id = ?`)
    .bind(c.req.param('id'))
    .first<Record<string, unknown>>();
  if (!existing) {
    return c.json({ error: 'Publicación no encontrada.' }, 404);
  }
  if (!canAccessClient(c.get('user')!, String(existing.client_id))) {
    return c.json({ error: 'No tienes acceso a esta empresa.' }, 403);
  }

  const id = `post_${randomHex(5)}`;
  const now = new Date().toISOString();
  const baseDate = new Date(`${String(existing.scheduled_date)}T12:00:00Z`);
  baseDate.setUTCDate(baseDate.getUTCDate() + 2);
  const nextDate = baseDate.toISOString().slice(0, 10);
  const existingMedia = normalizeMediaUrls(existing.media_urls, String(existing.image_url ?? ''));
  const existingPlatforms = normalizePlatforms(
    existing.platforms,
    String(existing.platform ?? 'instagram')
  );

  await c.env.DB.prepare(
    `INSERT INTO posts (
      id, client_id, title, scheduled_date, scheduled_time, platform, platforms, format,
      pillar, copy, hashtags, image_url, media_urls, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
  )
    .bind(
      id,
      String(existing.client_id),
      `${String(existing.title)} (Copia)`,
      nextDate,
      String(existing.scheduled_time),
      existingPlatforms[0],
      JSON.stringify(existingPlatforms),
      String(existing.format),
      String(existing.pillar),
      String(existing.copy),
      String(existing.hashtags),
      existingMedia[0] ?? '',
      JSON.stringify(existingMedia),
      now,
      now
    )
    .run();

  const created = await c.env.DB.prepare(`SELECT * FROM posts WHERE id = ?`)
    .bind(id)
    .first<Record<string, unknown>>();
  return c.json(hydratePostRow(created!, []), 201);
});

app.delete('/api/posts/:id', requireEditor, async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT client_id, image_url, media_urls FROM posts WHERE id = ?`)
    .bind(id)
    .first<{ client_id: string; image_url: string; media_urls: string }>();
  if (!existing) {
    return c.json({ error: 'Publicación no encontrada.' }, 404);
  }
  if (!canAccessClient(c.get('user')!, existing.client_id)) {
    return c.json({ error: 'No tienes acceso a esta empresa.' }, 403);
  }

  const mediaUrls = normalizeMediaUrls(existing.media_urls, existing.image_url);
  await c.env.DB.prepare(`DELETE FROM posts WHERE id = ?`).bind(id).run();
  await cleanupOrphanMedia(c.env, mediaUrls);

  return c.json({ ok: true });
});

app.post('/api/posts/:id/status', requireAuth, async (c) => {
  const id = c.req.param('id');
  const body = await readJsonBody(c);
  const status = String(body.status ?? '');
  const comment = body.comment ? String(body.comment).trim() : '';
  const allowed = new Set(['pending', 'approved', 'changes_requested', 'published']);

  if (!status || !allowed.has(status)) {
    return c.json({ error: 'Estado inválido.' }, 400);
  }

  const actor = c.get('user')!;
  if (actor.global_role !== 'admin' && status === 'published') {
    return c.json(
      { error: 'Solo el administrador puede marcar una publicación como publicada.' },
      403
    );
  }

  const existing = await c.env.DB.prepare(`SELECT id, client_id, status FROM posts WHERE id = ?`)
    .bind(id)
    .first<{ id: string; client_id: string; status: string }>();
  if (!existing) {
    return c.json({ error: 'Publicación no encontrada.' }, 404);
  }

  if (actor.global_role !== 'admin' && status === 'pending' && existing.status === 'published') {
    return c.json(
      { error: 'Solo el administrador puede devolver a pendiente una publicación ya publicada.' },
      403
    );
  }

  if (!canAccessClient(actor, existing.client_id)) {
    return c.json({ error: 'No tienes permiso para actualizar esta publicación.' }, 403);
  }

  const now = new Date().toISOString();
  const authorRole = actor.global_role === 'admin' ? 'manager' : 'client';

  await c.env.DB.prepare(
    `UPDATE posts SET status = ?, status_updated_by = ?, status_updated_at = ?, updated_at = ? WHERE id = ?`
  )
    .bind(status, actor.name, now, now, id)
    .run();

  // If Admin moves a published post back to pending/changes_requested/approved, clear old publication logs
  // so it can be re-published cleanly later.
  if (actor.global_role === 'admin' && existing.status === 'published' && status !== 'published') {
    await c.env.DB.prepare(`DELETE FROM post_publications WHERE post_id = ?`).bind(id).run();
  }

  if (comment) {
    await c.env.DB.prepare(
      `INSERT INTO comments (id, post_id, author_user_id, author_name, author_title, author_role, body, resolved, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
      .bind(crypto.randomUUID(), id, actor.id, actor.name, actor.title, authorRole, comment, now)
      .run();
  }

  const updated = await c.env.DB.prepare(`SELECT * FROM posts WHERE id = ?`)
    .bind(id)
    .first<Record<string, unknown>>();
  const [{ results: comments }, publications] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM comments WHERE post_id = ? ORDER BY created_at ASC`)
      .bind(id)
      .all<Record<string, unknown>>(),
    getPostPublications(c.env.DB, String(id)),
  ]);

  if (actor.global_role === 'client') {
    const cli = await c.env.DB.prepare(`SELECT name FROM clients WHERE id = ?`)
      .bind(existing.client_id)
      .first<{ name: string }>();
    const eventType =
      status === 'approved'
        ? 'post_approved'
        : status === 'changes_requested'
          ? 'post_changes_requested'
          : 'post_pending';
    c.executionCtx.waitUntil(
      recordClientActivity(c.env, {
        clientId: existing.client_id,
        clientName: cli?.name || 'Empresa',
        postId: String(id),
        postTitle: String(updated?.title ?? 'Publicación'),
        actorName: actor.name,
        eventType,
        body: comment,
      })
    );
  }

  return c.json(hydratePostRow(updated!, comments ?? [], publications));
});

// Clear a single platform's publication record (e.g. if deleted manually on FB/IG/LinkedIn) (Admin only)
app.delete('/api/posts/:id/publications/:platform', requireAdmin, async (c) => {
  const id = String(c.req.param('id') ?? '');
  const platform = String(c.req.param('platform') ?? '');
  await c.env.DB.prepare(`DELETE FROM post_publications WHERE post_id = ? AND platform = ?`)
    .bind(id, platform)
    .run();

  const updated = await c.env.DB.prepare(`SELECT * FROM posts WHERE id = ?`)
    .bind(id)
    .first<Record<string, unknown>>();
  if (!updated) {
    return c.json({ error: 'Publicación no encontrada.' }, 404);
  }
  const [{ results: comments }, publications] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM comments WHERE post_id = ? ORDER BY created_at ASC`)
      .bind(id)
      .all<Record<string, unknown>>(),
    getPostPublications(c.env.DB, String(id)),
  ]);
  return c.json(hydratePostRow(updated, comments ?? [], publications));
});

app.post('/api/posts/:id/comments', requireAuth, async (c) => {
  const id = c.req.param('id');
  const body = await readJsonBody(c);
  const text = String(body.body ?? '').trim();

  if (!text) {
    return c.json({ error: 'La observación no puede estar vacía.' }, 400);
  }

  const existing = await c.env.DB.prepare(`SELECT id, client_id FROM posts WHERE id = ?`)
    .bind(id)
    .first<{ id: string; client_id: string }>();
  if (!existing) {
    return c.json({ error: 'Publicación no encontrada.' }, 404);
  }

  const actor = c.get('user')!;
  if (!canAccessClient(actor, existing.client_id)) {
    return c.json({ error: 'No tienes permiso para comentar en esta empresa.' }, 403);
  }

  const commentId = crypto.randomUUID();
  const now = new Date().toISOString();
  const role = actor.global_role === 'admin' ? 'manager' : 'client';

  await c.env.DB.prepare(
    `INSERT INTO comments (id, post_id, author_user_id, author_name, author_title, author_role, body, resolved, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
  )
    .bind(commentId, id, actor.id, actor.name, actor.title, role, text, now)
    .run();

  if (actor.global_role === 'client') {
    const [cli, postRow] = await Promise.all([
      c.env.DB.prepare(`SELECT name FROM clients WHERE id = ?`)
        .bind(existing.client_id)
        .first<{ name: string }>(),
      c.env.DB.prepare(`SELECT title FROM posts WHERE id = ?`)
        .bind(id)
        .first<{ title: string }>(),
    ]);
    c.executionCtx.waitUntil(
      recordClientActivity(c.env, {
        clientId: existing.client_id,
        clientName: cli?.name || 'Empresa',
        postId: String(id),
        postTitle: postRow?.title || 'Publicación',
        actorName: actor.name,
        eventType: 'comment_added',
        body: text,
      })
    );
  }

  return c.json(
    {
      id: commentId,
      post_id: id,
      author_user_id: actor.id,
      author_name: actor.name,
      author_title: actor.title,
      author_role: role,
      body: text,
      resolved: false,
      created_at: now,
    },
    201
  );
});

app.patch('/api/comments/:id', requireAuth, async (c) => {
  const id = String(c.req.param('id') ?? '');
  const body = await readJsonBody(c);
  const existing = await c.env.DB.prepare(
    `SELECT c.*, p.client_id FROM comments c
     INNER JOIN posts p ON p.id = c.post_id
     WHERE c.id = ?`
  )
    .bind(id)
    .first<Record<string, unknown>>();
  if (!existing) {
    return c.json({ error: 'Observación no encontrada.' }, 404);
  }

  const actor = c.get('user')!;
  const isAdmin = actor.global_role === 'admin';
  const isOwner = Boolean(existing.author_user_id) && String(existing.author_user_id) === actor.id;

  if (!canAccessClient(actor, String(existing.client_id))) {
    return c.json({ error: 'No tienes permiso para modificar observaciones en esta empresa.' }, 403);
  }

  let nextBody = String(existing.body ?? '');
  let nextResolved = existing.resolved ? 1 : 0;

  if (body.body !== undefined) {
    if (!isAdmin && !isOwner) {
      return c.json({ error: 'Solo puedes editar tus propios comentarios.' }, 403);
    }
    const clean = String(body.body ?? '').trim();
    if (!clean) {
      return c.json({ error: 'El comentario no puede quedar vacío.' }, 400);
    }
    nextBody = clean;
  }

  if (body.resolved !== undefined) {
    if (!isAdmin) {
      return c.json({ error: 'Solo el administrador puede marcar observaciones como resueltas.' }, 403);
    }
    nextResolved = body.resolved ? 1 : 0;
  }

  await c.env.DB.prepare(`UPDATE comments SET body = ?, resolved = ? WHERE id = ?`)
    .bind(nextBody, nextResolved, id)
    .run();

  const { client_id: _cid, ...commentData } = existing;
  return c.json({ ...commentData, body: nextBody, resolved: Boolean(nextResolved) });
});

app.delete('/api/comments/:id', requireAuth, async (c) => {
  const id = String(c.req.param('id') ?? '');
  const existing = await c.env.DB.prepare(
    `SELECT c.id, c.author_user_id, p.client_id FROM comments c
     INNER JOIN posts p ON p.id = c.post_id
     WHERE c.id = ?`
  )
    .bind(id)
    .first<{ id: string; author_user_id: string; client_id: string }>();

  if (!existing) {
    return c.json({ error: 'Observación no encontrada.' }, 404);
  }

  const actor = c.get('user')!;
  const isAdmin = actor.global_role === 'admin';
  const isOwner = Boolean(existing.author_user_id) && existing.author_user_id === actor.id;

  if (!canAccessClient(actor, existing.client_id) || (!isAdmin && !isOwner)) {
    return c.json({ error: 'Solo puedes eliminar tus propios comentarios.' }, 403);
  }

  await c.env.DB.prepare(`DELETE FROM comments WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});

// ==========================================
// R2 MULTIPART UPLOAD (FOR LARGE REELS UP TO 500 MB AT $0/MONTH)
// ==========================================
app.post('/api/upload/multipart/init', requireEditor, async (c) => {
  const body = await readJsonBody(c);
  try {
    const result = await createMultipartR2Upload(c.env, {
      filename: String(body.filename ?? 'video.mp4'),
      contentType: String(body.contentType ?? 'video/mp4'),
      size: Number(body.size ?? 0),
    });
    return c.json(result);
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'No se pudo iniciar la subida multiparte.' },
      400
    );
  }
});

app.put('/api/upload/multipart/part', requireEditor, async (c) => {
  const key = String(c.req.query('key') ?? '').trim();
  const uploadId = String(c.req.query('uploadId') ?? '').trim();
  const partNumber = Number(c.req.query('partNumber') ?? 0);
  if (!key || !uploadId || !Number.isInteger(partNumber) || partNumber < 1) {
    return c.json({ error: 'Parámetros de parte inválidos.' }, 400);
  }
  const bodyStream = c.req.raw.body;
  if (!bodyStream) {
    return c.json({ error: 'Bloque de video vacío.' }, 400);
  }
  try {
    const part = await uploadMultipartR2Part(c.env, {
      key,
      uploadId,
      partNumber,
      body: bodyStream,
    });
    return c.json(part);
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'Error subiendo bloque del video.' },
      400
    );
  }
});

app.post('/api/upload/multipart/complete', requireEditor, async (c) => {
  const body = await readJsonBody(c);
  const key = String(body.key ?? '').trim();
  const uploadId = String(body.uploadId ?? '').trim();
  const size = Number(body.size ?? 0);
  const contentType = String(body.contentType ?? 'video/mp4');
  const parts = Array.isArray(body.parts)
    ? (body.parts as Array<{ partNumber: number; etag: string }>)
    : [];
  if (!key || !uploadId || parts.length === 0) {
    return c.json({ error: 'Faltan partes para completar la subida.' }, 400);
  }
  try {
    const url = await completeMultipartR2Upload(c.env, {
      key,
      uploadId,
      parts,
      size,
      contentType,
    });
    return c.json({ url });
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'No se pudo finalizar la subida del video.' },
      400
    );
  }
});

app.post('/api/upload/multipart/abort', requireEditor, async (c) => {
  const body = await readJsonBody(c);
  await abortMultipartR2Upload(c.env, {
    key: String(body.key ?? '').trim(),
    uploadId: String(body.uploadId ?? '').trim(),
  });
  return c.json({ ok: true });
});

// ==========================================
// AI COPYWRITER CONFIGURATION & GENERATION
// ==========================================
async function getSetting(db: D1Database, key: string): Promise<string> {
  const row = await db
    .prepare(`SELECT value FROM app_settings WHERE key = ?`)
    .bind(key)
    .first<{ value: string }>();
  return row?.value ?? '';
}

async function setSetting(db: D1Database, key: string, value: string): Promise<void> {
  await db
    .prepare(
      `INSERT INTO app_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .bind(key, value)
    .run();
}

async function loadAiConfig(env: Env) {
  const [
    savedProvider,
    dbGeminiKey,
    dbGeminiModel,
    dbGroqKey,
    dbGroqModel,
    dbOrKey,
    dbOrModel,
  ] = await Promise.all([
    getSetting(env.DB, 'ai_provider'),
    getSetting(env.DB, 'gemini_api_key'),
    getSetting(env.DB, 'gemini_model'),
    getSetting(env.DB, 'groq_api_key'),
    getSetting(env.DB, 'groq_model'),
    getSetting(env.DB, 'openrouter_api_key'),
    getSetting(env.DB, 'openrouter_model'),
  ]);

  const geminiKey = (dbGeminiKey || env.GEMINI_API_KEY || '').trim();
  const groqKey = (dbGroqKey || env.GROQ_API_KEY || '').trim();
  const openRouterKey = (dbOrKey || env.OPENROUTER_API_KEY || '').trim();

  const provider: 'gemini' | 'groq' | 'openrouter' | 'local' =
    savedProvider === 'gemini' ||
    savedProvider === 'groq' ||
    savedProvider === 'openrouter' ||
    savedProvider === 'local'
      ? savedProvider
      : geminiKey
        ? 'gemini'
        : groqKey
          ? 'groq'
          : openRouterKey
            ? 'openrouter'
            : 'local';

  const normalizedGeminiModel =
    !dbGeminiModel ||
    dbGeminiModel === 'gemini-2.5-flash' ||
    dbGeminiModel === 'gemini-2.0-flash' ||
    dbGeminiModel === 'gemini-2.5-flash-lite'
      ? env.GEMINI_MODEL || 'gemini-3.8-flash'
      : dbGeminiModel;

  const model =
    provider === 'gemini'
      ? normalizedGeminiModel.trim()
      : provider === 'groq'
        ? (dbGroqModel || env.GROQ_MODEL || 'meta-llama/llama-4-scout-17b-16e-instruct').trim()
        : provider === 'openrouter'
          ? (dbOrModel || env.OPENROUTER_MODEL || 'google/gemma-3-27b-it:free').trim()
          : 'editorial-local';

  const activeKey =
    provider === 'gemini'
      ? geminiKey
      : provider === 'groq'
        ? groqKey
        : provider === 'openrouter'
          ? openRouterKey
          : '';

  const activeEngine = activeKey ? provider : 'local';
  const maskedKey = activeKey ? `${activeKey.slice(0, 6)}••••••${activeKey.slice(-4)}` : '';

  return {
    payload: {
      provider,
      hasGeminiKey: Boolean(geminiKey),
      hasGroqKey: Boolean(groqKey),
      hasOpenRouterKey: Boolean(openRouterKey),
      maskedKey,
      model,
      activeEngine,
    },
    keys: { geminiKey, groqKey, openRouterKey },
  };
}

app.get('/api/ai/config', requireAdmin, async (c) => {
  const { payload } = await loadAiConfig(c.env);
  return c.json(payload);
});

app.put('/api/ai/config', requireAdmin, async (c) => {
  const body = await readJsonBody(c);
  const {
    provider,
    gemini_api_key,
    gemini_model,
    groq_api_key,
    groq_model,
    openrouter_api_key,
    openrouter_model,
  } = body;

  if (
    provider === 'gemini' ||
    provider === 'groq' ||
    provider === 'openrouter' ||
    provider === 'local'
  ) {
    await setSetting(c.env.DB, 'ai_provider', provider);
  }
  if (typeof gemini_api_key === 'string') {
    await setSetting(c.env.DB, 'gemini_api_key', gemini_api_key.trim());
  }
  if (typeof gemini_model === 'string' && gemini_model.trim()) {
    await setSetting(c.env.DB, 'gemini_model', gemini_model.trim());
  }
  if (typeof groq_api_key === 'string') {
    await setSetting(c.env.DB, 'groq_api_key', groq_api_key.trim());
  }
  if (typeof groq_model === 'string' && groq_model.trim()) {
    await setSetting(c.env.DB, 'groq_model', groq_model.trim());
  }
  if (typeof openrouter_api_key === 'string') {
    await setSetting(c.env.DB, 'openrouter_api_key', openrouter_api_key.trim());
  }
  if (typeof openrouter_model === 'string' && openrouter_model.trim()) {
    await setSetting(c.env.DB, 'openrouter_model', openrouter_model.trim());
  }

  const { payload } = await loadAiConfig(c.env);
  return c.json(payload);
});

app.post('/api/ai/test', requireAdmin, async (c) => {
  const { payload: cfg, keys } = await loadAiConfig(c.env);
  if (cfg.activeEngine === 'local') {
    return c.json({
      ok: true,
      engine: 'editorial-local',
      message: 'Motor Editorial local listo (sin API Key).',
    });
  }

  const origin = new URL(c.req.url).origin;
  const sampleInput = {
    client: {
      name: 'Marca Demo',
      handle: '@demo',
      industry: 'Servicios',
      location: 'Santiago',
      brand_voice: 'Cercano y profesional',
      target_audience: 'Clientes locales',
      services: 'atención profesional',
      default_cta: 'Escríbenos por DM',
      brand_rules: '',
    },
    title: 'Prueba rápida de conexión',
    platform: 'instagram',
    format: 'post',
    pillar: 'Marca',
    media_urls: [],
    length: 'short' as const,
  };

  try {
    if (cfg.activeEngine === 'gemini') {
      await generateWithGemini(c.env, origin, keys.geminiKey, cfg.model, sampleInput);
    } else if (cfg.activeEngine === 'groq') {
      await generateWithOpenAICompatible({
        env: c.env,
        origin,
        provider: 'groq',
        endpoint: 'https://api.groq.com/openai/v1/chat/completions',
        apiKey: keys.groqKey,
        model: cfg.model,
        input: sampleInput,
      });
    } else if (cfg.activeEngine === 'openrouter') {
      await generateWithOpenAICompatible({
        env: c.env,
        origin,
        provider: 'openrouter',
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: keys.openRouterKey,
        model: cfg.model,
        input: sampleInput,
      });
    }
    return c.json({
      ok: true,
      engine: cfg.activeEngine,
      message: `Conexión exitosa con ${cfg.activeEngine.toUpperCase()} (${cfg.model}).`,
    });
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'No se pudo conectar con la API.' },
      400
    );
  }
});

app.post('/api/clients/:clientId/generate-copy', requireEditor, async (c) => {
  const clientId = String(c.req.param('clientId') ?? '');
  if (!canAccessClient(c.get('user')!, clientId)) {
    return c.json({ error: 'No tienes acceso a esta empresa.' }, 403);
  }
  const clientRow = await c.env.DB.prepare(`SELECT * FROM clients WHERE id = ?`)
    .bind(clientId)
    .first<Record<string, unknown>>();

  if (!clientRow) {
    return c.json({ error: 'Empresa no encontrada.' }, 404);
  }

  const clientProfile: ClientBrandProfile = {
    name: String(clientRow.name ?? ''),
    handle: String(clientRow.handle ?? ''),
    industry: String(clientRow.industry ?? ''),
    location: String(clientRow.location ?? ''),
    brand_voice: String(clientRow.brand_voice ?? ''),
    target_audience: String(clientRow.target_audience ?? ''),
    services: String(clientRow.services ?? ''),
    default_cta: String(clientRow.default_cta ?? ''),
    brand_rules: String(clientRow.brand_rules ?? ''),
  };

  const body = await readJsonBody(c);
  const lengthRaw = String(body.length ?? 'medium');
  const input = {
    client: clientProfile,
    title: String(body.title ?? ''),
    platform: String(body.platform ?? 'instagram'),
    format: String(body.format ?? 'post'),
    pillar: String(body.pillar ?? 'Contenido'),
    media_urls: Array.isArray(body.media_urls) ? body.media_urls.map(String) : [],
    length: (['short', 'medium', 'long'].includes(lengthRaw) ? lengthRaw : 'medium') as
      | 'short'
      | 'medium'
      | 'long',
    extra_instructions: String(body.extra_instructions ?? ''),
    current_copy: String(body.current_copy ?? ''),
    variation: Number(body.variation) || 0,
  };

  const origin = new URL(c.req.url).origin;
  const { payload: cfg, keys } = await loadAiConfig(c.env);

  if (cfg.activeEngine !== 'local') {
    try {
      if (cfg.activeEngine === 'gemini') {
        return c.json(
          await generateWithGemini(c.env, origin, keys.geminiKey, cfg.model, input)
        );
      }
      if (cfg.activeEngine === 'groq') {
        return c.json(
          await generateWithOpenAICompatible({
            env: c.env,
            origin,
            provider: 'groq',
            endpoint: 'https://api.groq.com/openai/v1/chat/completions',
            apiKey: keys.groqKey,
            model: cfg.model,
            input,
          })
        );
      }
      if (cfg.activeEngine === 'openrouter') {
        return c.json(
          await generateWithOpenAICompatible({
            env: c.env,
            origin,
            provider: 'openrouter',
            endpoint: 'https://openrouter.ai/api/v1/chat/completions',
            apiKey: keys.openRouterKey,
            model: cfg.model,
            input,
          })
        );
      }
    } catch (err) {
      const fallback = generateLocalEditorialCopy(input);
      return c.json({
        ...fallback,
        note: `No se pudo conectar con ${cfg.activeEngine.toUpperCase()} (${
          err instanceof Error ? err.message.slice(0, 100) : 'error de red'
        }). Se usó el Motor Editorial local como respaldo.`,
      });
    }
  }

  return c.json(generateLocalEditorialCopy(input));
});

// ==========================================
// SOCIAL CONNECTIONS & DIRECT / SCHEDULED PUBLISHING (META PHASE 1)
// ==========================================

// Short-lived HMAC-signed R2 media stream so Meta servers can fetch images/videos during publish
app.get('/api/public-media/:key', async (c) => {
  const key = String(c.req.param('key') ?? '');
  if (!key || key.includes('/') || key.includes('..')) {
    return c.json({ error: 'Archivo inválido.' }, 400);
  }
  const exp = c.req.query('exp');
  const sig = c.req.query('sig');
  const valid = await verifyMediaSignature(c.env, key, exp, sig);
  if (!valid) {
    return c.json({ error: 'Enlace temporal expirado o inválido.' }, 403);
  }

  const obj = await c.env.MEDIA.get(key);
  if (!obj) {
    return c.json({ error: 'Archivo no encontrado.' }, 404);
  }

  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  if (!headers.get('content-type')) {
    headers.set('content-type', 'application/octet-stream');
  }
  headers.set('content-length', String(obj.size));
  headers.set('cache-control', 'public, max-age=900');
  return new Response(obj.body, { status: 200, headers });
});

// Meta App credentials for automatic exchange to never-expiring Page Access Tokens (Super Admin only)
app.get('/api/social/meta/config', requireAdmin, async (c) => {
  const [appId, secretEnc] = await Promise.all([
    getSetting(c.env.DB, 'meta_app_id'),
    getSetting(c.env.DB, 'meta_app_secret_enc'),
  ]);
  return c.json({
    app_id: appId,
    has_secret: Boolean(secretEnc),
  });
});

app.put('/api/social/meta/config', requireAdmin, async (c) => {
  const body = await readJsonBody(c);
  const appId = String(body.app_id ?? '').trim();
  const appSecret = String(body.app_secret ?? '').trim();

  if (appId) {
    await setSetting(c.env.DB, 'meta_app_id', appId);
  }
  if (appSecret) {
    const encrypted = await encryptSecret(c.env, appSecret);
    await setSetting(c.env.DB, 'meta_app_secret_enc', encrypted);
  }

  const [savedAppId, savedSecretEnc] = await Promise.all([
    getSetting(c.env.DB, 'meta_app_id'),
    getSetting(c.env.DB, 'meta_app_secret_enc'),
  ]);
  return c.json({
    app_id: savedAppId,
    has_secret: Boolean(savedSecretEnc),
  });
});

// Discover Facebook Pages + linked Instagram Business accounts from a Meta token (Admin only)
// If Meta App ID + Secret are configured, automatically exchanges short-lived User Token -> Long-Lived -> NEVER-EXPIRING Page Tokens.
app.post('/api/social/meta/discover', requireAdmin, async (c) => {
  const body = await readJsonBody(c);
  const accessToken = String(body.access_token ?? '').trim();
  if (!accessToken) {
    return c.json({ error: 'Pega primero un token de Meta.' }, 400);
  }
  try {
    let effectiveToken = accessToken;
    let exchangedToPermanent = false;
    let exchangeError: string | undefined;

    const [appId, secretEnc] = await Promise.all([
      getSetting(c.env.DB, 'meta_app_id'),
      getSetting(c.env.DB, 'meta_app_secret_enc'),
    ]);

    if (appId && secretEnc) {
      try {
        const appSecret = await decryptSecret(c.env, secretEnc);
        effectiveToken = await exchangeMetaLongLivedToken(accessToken, appId, appSecret);
        exchangedToPermanent = true;
      } catch (exErr) {
        exchangeError =
          exErr instanceof Error ? exErr.message : 'No se pudo canjear a token permanente.';
      }
    }

    const pages = await discoverMetaAccounts(effectiveToken);
    return c.json({
      pages,
      exchanged_to_permanent: exchangedToPermanent,
      exchange_error: exchangeError,
    });
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'No se pudieron detectar cuentas en Meta.' },
      400
    );
  }
});

// Discover LinkedIn Personal Profile + administered Company Pages from a LinkedIn token (Admin only)
app.post('/api/social/linkedin/discover', requireAdmin, async (c) => {
  const body = await readJsonBody(c);
  const accessToken = String(body.access_token ?? '').trim();
  if (!accessToken) {
    return c.json({ error: 'Pega primero un token de LinkedIn.' }, 400);
  }
  try {
    const res = await discoverLinkedInAccounts(accessToken);
    return c.json(res);
  } catch (err) {
    return c.json(
      {
        error:
          err instanceof Error ? err.message : 'No se pudieron detectar cuentas en LinkedIn.',
      },
      400
    );
  }
});

// Google OAuth credentials (reused for YouTube & Google Business Profile) — AES-256 encrypted (Super Admin only)
app.get('/api/social/youtube/config', requireAdmin, async (c) => {
  const [clientId, secretEnc] = await Promise.all([
    getSetting(c.env.DB, 'google_client_id'),
    getSetting(c.env.DB, 'google_client_secret_enc'),
  ]);
  return c.json({ client_id: clientId, has_secret: Boolean(secretEnc) });
});

app.put('/api/social/youtube/config', requireAdmin, async (c) => {
  const body = await readJsonBody(c);
  const clientId = String(body.client_id ?? '').trim();
  const clientSecret = String(body.client_secret ?? '').trim();
  if (clientId) await setSetting(c.env.DB, 'google_client_id', clientId);
  if (clientSecret) {
    await setSetting(c.env.DB, 'google_client_secret_enc', await encryptSecret(c.env, clientSecret));
  }
  const [savedId, savedSec] = await Promise.all([
    getSetting(c.env.DB, 'google_client_id'),
    getSetting(c.env.DB, 'google_client_secret_enc'),
  ]);
  return c.json({ client_id: savedId, has_secret: Boolean(savedSec) });
});

// Discover YouTube channels from a Google Refresh Token (1//...) or Access Token (ya29...) (Super Admin only)
app.post('/api/social/youtube/discover', requireAdmin, async (c) => {
  const body = await readJsonBody(c);
  const token = String(body.access_token ?? '').trim();
  if (!token) {
    return c.json({ error: 'Pega primero tu Refresh Token o Access Token de YouTube.' }, 400);
  }
  try {
    return c.json(await discoverYouTubeChannels(c.env, token));
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'No se pudieron detectar canales de YouTube.' },
      400
    );
  }
});

// Generate 1-click Google OAuth URL for a specific client (valid 72h — works for Admin popup or sending to client via WhatsApp)
app.post('/api/clients/:clientId/social/youtube/oauth-url', requireAdmin, async (c) => {
  const clientId = String(c.req.param('clientId') ?? '');
  const client = await c.env.DB.prepare(`SELECT id, name FROM clients WHERE id = ?`)
    .bind(clientId)
    .first<{ id: string; name: string }>();
  if (!client) {
    return c.json({ error: 'Empresa no encontrada.' }, 404);
  }

  const creds = await getGoogleOAuthCredentials(c.env);
  if (!creds) {
    return c.json(
      { error: 'Configura primero tu Google Client ID y Client Secret en Configurar Google OAuth.' },
      400
    );
  }

  const baseUrl = (c.env.PUBLIC_BASE_URL || new URL(c.req.url).origin).replace(/\/$/, '');
  const redirectUri = `${baseUrl}/api/social/youtube/oauth/callback`;
  const statePayload = JSON.stringify({
    clientId: client.id,
    exp: Date.now() + 72 * 3600 * 1000,
  });
  const state = await encryptSecret(c.env, statePayload);
  const url = buildYouTubeOAuthUrl({
    clientId: creds.clientId,
    redirectUri,
    state,
  });

  return c.json({ url, redirect_uri: redirectUri });
});

function renderOAuthResultHtml(opts: {
  ok: boolean;
  title: string;
  subtitle: string;
  channelTitle?: string;
}): Response {
  const esc = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const script = opts.ok
    ? `<script>
      try {
        if (window.opener) {
          window.opener.postMessage({ type: 'ph-studio-oauth-success', platform: 'youtube', channel: ${JSON.stringify(
            opts.channelTitle || ''
          )} }, '*');
          setTimeout(() => window.close(), 1200);
        }
      } catch {}
    </script>`
    : '';
  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(opts.title)} — PH Studio</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#fafafa;color:#18181b;font-family:-apple-system,BlinkMacSystemFont,'Inter',sans-serif;padding:24px;}
    .card{max-width:420px;width:100%;background:#fff;border:1px solid #e4e4e7;border-radius:18px;padding:28px;box-shadow:0 12px 32px -12px rgba(0,0,0,.08);}
    .badge{display:inline-block;font-size:11px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;padding:4px 10px;border-radius:999px;background:${
      opts.ok ? '#ecfdf5;color:#047857' : '#fef2f2;color:#b91c1c'
    };margin-bottom:14px;}
    h1{margin:0 0 8px;font-size:18px;line-height:1.3;}
    p{margin:0;font-size:13.5px;line-height:1.55;color:#52525b;}
    .foot{margin-top:20px;padding-top:14px;border-top:1px solid #f4f4f5;font-size:11.5px;color:#a1a1aa;}
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${opts.ok ? 'Conectado' : 'Error de conexión'}</div>
    <h1>${esc(opts.title)}</h1>
    <p>${esc(opts.subtitle)}</p>
    <div class="foot">PH Studio · Ya puedes cerrar esta pestaña.</div>
  </div>
  ${script}
</body>
</html>`;
  return new Response(html, {
    status: opts.ok ? 200 : 400,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

// Public Google OAuth callback (authenticated via AES-256-GCM encrypted & time-limited state)
app.get('/api/social/youtube/oauth/callback', async (c) => {
  const errParam = c.req.query('error');
  if (errParam) {
    return renderOAuthResultHtml({
      ok: false,
      title: 'Autorización cancelada',
      subtitle: 'No se otorgaron permisos para conectar el canal de YouTube.',
    });
  }

  const code = (c.req.query('code') || '').trim();
  const state = (c.req.query('state') || '').trim();
  if (!code || !state) {
    return renderOAuthResultHtml({
      ok: false,
      title: 'Enlace incompleto',
      subtitle: 'Faltan parámetros de autorización de Google. Solicita un nuevo enlace.',
    });
  }

  let parsedState: { clientId?: string; exp?: number };
  try {
    const raw = await decryptSecret(c.env, state);
    parsedState = JSON.parse(raw) as { clientId?: string; exp?: number };
  } catch {
    return renderOAuthResultHtml({
      ok: false,
      title: 'Enlace inválido',
      subtitle: 'La firma de seguridad del enlace no es válida. Genera un nuevo enlace en PH Studio.',
    });
  }

  if (!parsedState.clientId || !parsedState.exp || Date.now() > parsedState.exp) {
    return renderOAuthResultHtml({
      ok: false,
      title: 'Enlace expirado',
      subtitle: 'Este enlace de conexión venció. Pide un nuevo enlace en PH Studio.',
    });
  }

  const client = await c.env.DB.prepare(`SELECT id, name FROM clients WHERE id = ?`)
    .bind(parsedState.clientId)
    .first<{ id: string; name: string }>();
  if (!client) {
    return renderOAuthResultHtml({
      ok: false,
      title: 'Empresa no encontrada',
      subtitle: 'La empresa asociada a este enlace ya no existe.',
    });
  }

  try {
    const baseUrl = (c.env.PUBLIC_BASE_URL || new URL(c.req.url).origin).replace(/\/$/, '');
    const redirectUri = `${baseUrl}/api/social/youtube/oauth/callback`;
    const result = await exchangeYouTubeOAuthCode({
      env: c.env,
      code,
      redirectUri,
    });

    const encrypted = await encryptSecret(c.env, result.tokenToStore);
    const now = new Date().toISOString();
    const id = `soc_${randomHex(5)}`;

    await c.env.DB.prepare(
      `INSERT INTO client_social_accounts (
        id, client_id, platform, account_name, account_handle, external_account_id,
        access_token_enc, token_expires_at, status, last_error, created_at, updated_at
      ) VALUES (?, ?, 'youtube', ?, ?, ?, ?, '', 'connected', '', ?, ?)
      ON CONFLICT(client_id, platform) DO UPDATE SET
        account_name = excluded.account_name,
        account_handle = excluded.account_handle,
        external_account_id = excluded.external_account_id,
        access_token_enc = excluded.access_token_enc,
        token_expires_at = excluded.token_expires_at,
        status = 'connected',
        last_error = '',
        updated_at = excluded.updated_at`
    )
      .bind(
        id,
        client.id,
        result.channel.title,
        result.channel.handle || result.channel.title,
        result.channel.channel_id,
        encrypted,
        now,
        now
      )
      .run();

    await c.env.DB.prepare(`DELETE FROM social_analytics_cache WHERE client_id = ?`)
      .bind(client.id)
      .run();

    return renderOAuthResultHtml({
      ok: true,
      title: `YouTube conectado (${result.channel.title})`,
      subtitle: `El canal quedó vinculado correctamente con ${client.name} en PH Studio.`,
      channelTitle: result.channel.title,
    });
  } catch (err) {
    return renderOAuthResultHtml({
      ok: false,
      title: 'No se pudo conectar YouTube',
      subtitle: err instanceof Error ? err.message : 'Error al intercambiar credenciales con Google.',
    });
  }
});

// List social accounts connected to a client (Admin only — never exposes encrypted tokens)
app.get('/api/clients/:clientId/social-accounts', requireAdmin, async (c) => {
  const clientId = String(c.req.param('clientId') ?? '');
  const { results } = await c.env.DB.prepare(
    `SELECT id, client_id, platform, account_name, account_handle, external_account_id,
            token_expires_at, status, last_error, created_at, updated_at
     FROM client_social_accounts
     WHERE client_id = ?
     ORDER BY platform ASC`
  )
    .bind(clientId)
    .all<Record<string, unknown>>();
  return c.json(results ?? []);
});

// Connect or update a client's social account with AES-256-GCM encrypted token (Admin only)
app.post('/api/clients/:clientId/social-accounts', requireAdmin, async (c) => {
  const clientId = String(c.req.param('clientId') ?? '');
  const client = await c.env.DB.prepare(`SELECT id FROM clients WHERE id = ?`)
    .bind(clientId)
    .first();
  if (!client) {
    return c.json({ error: 'Empresa no encontrada.' }, 404);
  }

  const body = await readJsonBody(c);
  const platform = String(body.platform ?? '').trim();
  const externalAccountId = String(body.external_account_id ?? '').trim();
  const accessToken = String(body.access_token ?? '').trim();
  const accountName = String(body.account_name ?? '').trim();
  const accountHandle = String(body.account_handle ?? '').trim();
  const tokenExpiresAt = String(body.token_expires_at ?? '').trim();

  if (!ALLOWED_PLATFORMS.has(platform)) {
    return c.json({ error: 'Red social inválida.' }, 400);
  }
  if (!externalAccountId || !accessToken) {
    return c.json({ error: 'ID de cuenta y Access Token son obligatorios.' }, 400);
  }

  const encrypted = await encryptSecret(c.env, accessToken);
  const now = new Date().toISOString();
  const id = `soc_${randomHex(5)}`;

  await c.env.DB.prepare(
    `INSERT INTO client_social_accounts (
      id, client_id, platform, account_name, account_handle, external_account_id,
      access_token_enc, token_expires_at, status, last_error, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'connected', '', ?, ?)
    ON CONFLICT(client_id, platform) DO UPDATE SET
      account_name = excluded.account_name,
      account_handle = excluded.account_handle,
      external_account_id = excluded.external_account_id,
      access_token_enc = excluded.access_token_enc,
      token_expires_at = excluded.token_expires_at,
      status = 'connected',
      last_error = '',
      updated_at = excluded.updated_at`
  )
    .bind(
      id,
      clientId,
      platform,
      accountName,
      accountHandle,
      externalAccountId,
      encrypted,
      tokenExpiresAt,
      now,
      now
    )
    .run();

  const saved = await c.env.DB.prepare(
    `SELECT id, client_id, platform, account_name, account_handle, external_account_id,
            token_expires_at, status, last_error, created_at, updated_at
     FROM client_social_accounts WHERE client_id = ? AND platform = ?`
  )
    .bind(clientId, platform)
    .first<Record<string, unknown>>();

  // Invalidate analytics cache so the new token is used immediately
  await c.env.DB.prepare(`DELETE FROM social_analytics_cache WHERE client_id = ?`)
    .bind(clientId)
    .run()
    .catch(() => {});

  return c.json(saved, 201);
});

// Test stored social connection live against Meta / LinkedIn API (Admin only)
app.post('/api/clients/:clientId/social-accounts/:platform/test', requireAdmin, async (c) => {
  const clientId = String(c.req.param('clientId') ?? '');
  const platform = String(c.req.param('platform') ?? '');

  const row = await c.env.DB.prepare(
    `SELECT * FROM client_social_accounts WHERE client_id = ? AND platform = ?`
  )
    .bind(clientId, platform)
    .first<Record<string, unknown>>();

  if (!row) {
    return c.json({ error: 'Cuenta no encontrada.' }, 404);
  }

  try {
    const token = await decryptSecret(c.env, String(row.access_token_enc));
    const result = await testSocialConnection(
      platform,
      String(row.external_account_id),
      token,
      c.env
    );
    const now = new Date().toISOString();
    await c.env.DB.prepare(
      `UPDATE client_social_accounts SET status = 'connected', last_error = '', updated_at = ? WHERE id = ?`
    )
      .bind(now, String(row.id))
      .run();
    return c.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 300) : 'Error de conexión.';
    await c.env.DB.prepare(
      `UPDATE client_social_accounts SET status = 'error', last_error = ?, updated_at = ? WHERE id = ?`
    )
      .bind(msg, new Date().toISOString(), String(row.id))
      .run();
    return c.json({ error: msg }, 400);
  }
});

// Disconnect a client's social account (Admin only)
app.delete('/api/clients/:clientId/social-accounts/:platform', requireAdmin, async (c) => {
  const clientId = String(c.req.param('clientId') ?? '');
  const platform = String(c.req.param('platform') ?? '');
  await c.env.DB.prepare(
    `DELETE FROM client_social_accounts WHERE client_id = ? AND platform = ?`
  )
    .bind(clientId, platform)
    .run();
  return c.json({ ok: true });
});

// Publish a post immediately (or retry specific platforms) (Super Admin or assigned Gestor de Marca)
app.post('/api/posts/:id/publish', requireEditor, async (c) => {
  const id = String(c.req.param('id') ?? '');
  const postRow = await c.env.DB.prepare(`SELECT client_id FROM posts WHERE id = ?`)
    .bind(id)
    .first<{ client_id: string }>();
  if (!postRow) {
    return c.json({ error: 'Publicación no encontrada.' }, 404);
  }
  if (!canAccessClient(c.get('user')!, postRow.client_id)) {
    return c.json({ error: 'No tienes acceso a esta empresa.' }, 403);
  }
  const body = await readJsonBody(c);
  const targetPlatforms = Array.isArray(body.platforms)
    ? body.platforms.map(String)
    : undefined;
  const origin = (c.env.PUBLIC_BASE_URL || new URL(c.req.url).origin).replace(/\/$/, '');

  try {
    const { outcomes, allConnectedPublished } = await publishPostNow(c.env, origin, id, {
      targetPlatforms,
      actorName: c.get('user')!.name,
    });

    const updated = await c.env.DB.prepare(`SELECT * FROM posts WHERE id = ?`)
      .bind(id)
      .first<Record<string, unknown>>();
    const [{ results: comments }, publications] = await Promise.all([
      c.env.DB.prepare(`SELECT * FROM comments WHERE post_id = ? ORDER BY created_at ASC`)
        .bind(id)
        .all<Record<string, unknown>>(),
      getPostPublications(c.env.DB, String(id)),
    ]);

    return c.json({
      post: hydratePostRow(updated!, comments ?? [], publications),
      outcomes,
      allConnectedPublished,
    });
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'No se pudo publicar en redes sociales.' },
      400
    );
  }
});

// Live + 15-min cached Social Analytics (Super Admin, Gestor de Marca & Clients for their own companies)
app.get('/api/clients/:clientId/analytics', requireAuth, async (c) => {
  const clientId = String(c.req.param('clientId') ?? '');
  if (!canAccessClient(c.get('user')!, clientId)) {
    return c.json({ error: 'No tienes acceso a esta empresa.' }, 403);
  }
  const daysParam = Number(c.req.query('days') || '30');
  const rangeDays = daysParam === 7 || daysParam === 90 ? daysParam : 30;
  const forceRefresh = c.req.query('refresh') === '1';

  try {
    const data = await fetchClientAnalytics(c.env, clientId, { rangeDays, forceRefresh });
    return c.json(data);
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'No se pudieron cargar las estadísticas.' },
      400
    );
  }
});

// Unified Social Inbox (Facebook + Instagram comments, reply & AI Brand Voice suggestion)
app.get('/api/clients/:clientId/inbox', requireEditor, async (c) => {
  const clientId = String(c.req.param('clientId') ?? '');
  if (!canAccessClient(c.get('user')!, clientId)) {
    return c.json({ error: 'No tienes acceso a esta empresa.' }, 403);
  }
  try {
    return c.json(await fetchSocialInbox(c.env, clientId));
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'No se pudieron cargar los comentarios.' },
      400
    );
  }
});

app.post('/api/clients/:clientId/inbox/reply', requireEditor, async (c) => {
  const clientId = String(c.req.param('clientId') ?? '');
  if (!canAccessClient(c.get('user')!, clientId)) {
    return c.json({ error: 'No tienes acceso a esta empresa.' }, 403);
  }
  const body = await readJsonBody(c);
  const platform = body.platform === 'instagram' ? 'instagram' : 'facebook';
  const commentId = String(body.comment_id ?? '').trim();
  const message = String(body.message ?? '').trim();
  if (!commentId || !message) {
    return c.json({ error: 'Falta el comentario o la respuesta.' }, 400);
  }
  try {
    const res = await replyToSocialComment(c.env, clientId, { platform, commentId, message });
    return c.json(res, 201);
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : 'No se pudo enviar la respuesta.' },
      400
    );
  }
});

app.post('/api/clients/:clientId/inbox/suggest', requireEditor, async (c) => {
  const clientId = String(c.req.param('clientId') ?? '');
  if (!canAccessClient(c.get('user')!, clientId)) {
    return c.json({ error: 'No tienes acceso a esta empresa.' }, 403);
  }
  const clientRow = await c.env.DB.prepare(`SELECT * FROM clients WHERE id = ?`)
    .bind(clientId)
    .first<Record<string, unknown>>();
  if (!clientRow) {
    return c.json({ error: 'Empresa no encontrada.' }, 404);
  }

  const body = await readJsonBody(c);
  const { payload: cfg, keys } = await loadAiConfig(c.env);

  const reply = await suggestReplyWithBrandVoice({
    geminiKey: keys.geminiKey || undefined,
    geminiModel: cfg.model || undefined,
    brandName: String(clientRow.name ?? ''),
    brandVoice: String(clientRow.brand_voice ?? ''),
    services: String(clientRow.services ?? ''),
    defaultCta: String(clientRow.default_cta ?? ''),
    brandRules: String(clientRow.brand_rules ?? ''),
    platform: body.platform === 'instagram' ? 'instagram' : 'facebook',
    postCaption: String(body.post_caption ?? ''),
    authorName: String(body.author_name ?? ''),
    commentMessage: String(body.comment_message ?? ''),
  });

  return c.json({ reply });
});

// ==========================================
// CLIENT ACTIVITY NOTIFICATIONS & WEBHOOK ALERTS
// ==========================================
app.get('/api/notifications', requireEditor, async (c) => {
  const actor = c.get('user')!;
  let rows: Record<string, unknown>[] = [];
  if (actor.global_role === 'admin') {
    const res = await c.env.DB.prepare(
      `SELECT n.*, c.name AS client_name
       FROM notifications n
       LEFT JOIN clients c ON c.id = n.client_id
       ORDER BY n.created_at DESC
       LIMIT 30`
    ).all<Record<string, unknown>>();
    rows = res.results ?? [];
  } else if (actor.client_ids.length > 0) {
    const placeholders = actor.client_ids.map(() => '?').join(',');
    const res = await c.env.DB.prepare(
      `SELECT n.*, c.name AS client_name
       FROM notifications n
       LEFT JOIN clients c ON c.id = n.client_id
       WHERE n.client_id IN (${placeholders})
       ORDER BY n.created_at DESC
       LIMIT 30`
    )
      .bind(...actor.client_ids)
      .all<Record<string, unknown>>();
    rows = res.results ?? [];
  }
  return c.json(
    rows.map((r) => ({
      ...r,
      is_read: Boolean(r.is_read),
    }))
  );
});

app.post('/api/notifications/read', requireEditor, async (c) => {
  const actor = c.get('user')!;
  if (actor.global_role === 'admin') {
    await c.env.DB.prepare(`UPDATE notifications SET is_read = 1 WHERE is_read = 0`).run();
  } else if (actor.client_ids.length > 0) {
    const placeholders = actor.client_ids.map(() => '?').join(',');
    await c.env.DB.prepare(
      `UPDATE notifications SET is_read = 1 WHERE is_read = 0 AND client_id IN (${placeholders})`
    )
      .bind(...actor.client_ids)
      .run();
  }
  return c.json({ ok: true });
});

app.get('/api/notifications/config', requireAdmin, async (c) => {
  const webhookUrl = await getSetting(c.env.DB, 'alert_webhook_url');
  return c.json({ webhook_url: webhookUrl });
});

app.put('/api/notifications/config', requireAdmin, async (c) => {
  const body = await readJsonBody(c);
  const webhookUrl = String(body.webhook_url ?? '').trim();
  if (webhookUrl && !/^https?:\/\//i.test(webhookUrl)) {
    return c.json({ error: 'La URL del webhook debe comenzar con https://.' }, 400);
  }
  await setSetting(c.env.DB, 'alert_webhook_url', webhookUrl);
  return c.json({ webhook_url: webhookUrl });
});

app.post('/api/notifications/test', requireAdmin, async (c) => {
  const webhookUrl = (await getSetting(c.env.DB, 'alert_webhook_url')).trim();
  if (!webhookUrl) {
    return c.json({ error: 'Guarda primero una URL de Webhook.' }, 400);
  }
  const text = '🔔 **PH Studio** — Alerta de prueba conectada correctamente en https://ph-studio.cl';
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content: text, text, event: 'test' }),
  });
  if (!res.ok) {
    return c.json({ error: `El webhook respondió HTTP ${res.status}.` }, 400);
  }
  return c.json({ ok: true });
});

// Public brand logo stream for WhatsApp / Open Graph link previews (only serves client logo/icon)
app.get('/api/public-brand-logo/:shareToken', async (c) => {
  const shareToken = String(c.req.param('shareToken') ?? '');
  const row = await c.env.DB.prepare(`SELECT logo_url, icon_url FROM clients WHERE share_token = ?`)
    .bind(shareToken)
    .first<{ logo_url?: string; icon_url?: string }>();
  const rawUrl = (row?.icon_url || row?.logo_url || '').trim();
  if (!rawUrl.startsWith('/uploads/')) {
    return c.notFound();
  }
  const key = decodeURIComponent(rawUrl.replace(/^\/uploads\//, '').split('?')[0]);
  const obj = await c.env.MEDIA.get(key);
  if (!obj) return c.notFound();
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  if (!headers.get('content-type')) headers.set('content-type', 'image/png');
  headers.set('cache-control', 'public, max-age=3600');
  return new Response(obj.body, { status: 200, headers });
});

// Dynamic Open Graph HTML for WhatsApp / Slack / LinkedIn previews on /c/:shareToken
app.get('/c/:shareToken', async (c) => {
  const shareToken = String(c.req.param('shareToken') ?? '');
  const assetRes = await c.env.ASSETS.fetch(new Request(new URL('/index.html', c.req.url)));
  if (!assetRes.ok) return assetRes;

  const client = await c.env.DB.prepare(
    `SELECT name, industry, logo_url, icon_url, brand_color, og_title, og_description FROM clients WHERE share_token = ?`
  )
    .bind(shareToken)
    .first<{
      name: string;
      industry?: string;
      logo_url?: string;
      icon_url?: string;
      brand_color?: string;
      og_title?: string;
      og_description?: string;
    }>();

  if (!client) return assetRes;

  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const origin = (c.env.PUBLIC_BASE_URL || new URL(c.req.url).origin).replace(/\/$/, '');
  const title = client.og_title?.trim() || `Calendario Editorial · ${client.name} — PH Studio`;
  const desc =
    client.og_description?.trim() ||
    `Revisa la programación de contenidos de ${client.name}, aprueba publicaciones en 1 clic y consulta estadísticas en vivo.`;
  const hasLogo = Boolean((client.icon_url || client.logo_url || '').trim());
  const ogImage = hasLogo
    ? `${origin}/api/public-brand-logo/${encodeURIComponent(shareToken)}`
    : '';

  const metaTags = [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="PH Studio · Publishing Hub" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(desc)}" />`,
    `<meta property="og:url" content="${esc(`${origin}/c/${shareToken}`)}" />`,
    ogImage ? `<meta property="og:image" content="${esc(ogImage)}" />` : '',
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(desc)}" />`,
    client.brand_color ? `<meta name="theme-color" content="${esc(client.brand_color)}" />` : '',
  ]
    .filter(Boolean)
    .join('\n    ');

  const html = (await assetRes.text())
    .replace(/<title>.*?<\/title>/i, `<title>${esc(title)}</title>`)
    .replace('</head>', `    ${metaTags}\n  </head>`);

  const headers = new Headers(assetRes.headers);
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.delete('content-length');
  return new Response(html, { status: 200, headers });
});

// Fallback for all non-API/uploads routes -> Static SPA assets
app.all('*', async (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runScheduledPublisher(env));
  },
};
