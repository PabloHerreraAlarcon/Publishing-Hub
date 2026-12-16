import express from 'express';
import cors from 'cors';
import multer from 'multer';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db, uploadsDir } from './db.ts';
import { seedDatabaseIfEmpty, seedUsersIfEmpty } from './seed.ts';
import {
  canAccessClient,
  clearSessionCookie,
  createSession,
  deleteSession,
  hashPassword,
  hydrateUser,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  verifyPassword,
} from './auth.ts';
import {
  generateLocalEditorialCopy,
  generateWithGemini,
  generateWithOpenAICompatible,
  type ClientBrandProfile,
} from './copyGenerator.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

seedDatabaseIfEmpty();
seedUsersIfEmpty();

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '5mb' }));
app.use('/uploads', requireAuth, express.static(uploadsDir));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    const safeBase = path
      .basename(file.originalname, ext)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32);
    cb(null, `${Date.now()}-${safeBase || 'pieza'}-${crypto.randomBytes(3).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/')) {
      cb(null, true);
    } else {
      cb(new Error('Solo se permiten imágenes o videos (PNG, JPG, WebP, MP4, MOV, WebM).'));
    }
  },
});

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

const ALLOWED_PLATFORMS = new Set([
  'instagram',
  'facebook',
  'linkedin',
  'google_business',
  'tiktok',
]);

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

function hydratePostRow(row: Record<string, unknown>, comments: Record<string, unknown>[]) {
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
    comments: comments.map((c) => ({
      ...c,
      resolved: Boolean(c.resolved),
    })),
  };
}

function getPostsWithComments(clientId: string) {
  const posts = db
    .prepare(
      `SELECT * FROM posts WHERE client_id = ? ORDER BY scheduled_date ASC, scheduled_time ASC, created_at ASC`
    )
    .all(clientId) as Record<string, unknown>[];

  const commentsStmt = db.prepare(
    `SELECT * FROM comments WHERE post_id = ? ORDER BY created_at ASC`
  );

  return posts.map((p) => {
    const comments = commentsStmt.all(String(p.id)) as Record<string, unknown>[];
    return hydratePostRow(p, comments);
  });
}

function getClientStats(clientId: string) {
  const rows = db
    .prepare(`SELECT status, COUNT(*) as cnt FROM posts WHERE client_id = ? GROUP BY status`)
    .all(clientId) as { status: string; cnt: number }[];

  const stats = {
    total: 0,
    pending: 0,
    approved: 0,
    changes_requested: 0,
    published: 0,
    unresolved_comments: 0,
  };

  for (const row of rows) {
    const count = Number(row.cnt);
    stats.total += count;
    if (row.status === 'pending') stats.pending = count;
    if (row.status === 'approved') stats.approved = count;
    if (row.status === 'changes_requested') stats.changes_requested = count;
    if (row.status === 'published') stats.published = count;
  }

  const unresolvedRow = db
    .prepare(
      `SELECT COUNT(*) as cnt FROM comments c
       INNER JOIN posts p ON p.id = c.post_id
       WHERE p.client_id = ? AND c.resolved = 0 AND c.author_role = 'client'`
    )
    .get(clientId) as { cnt: number };

  stats.unresolved_comments = Number(unresolvedRow?.cnt || 0);
  return stats;
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'grilla-studio' });
});

function getAccessibleClientsForUser(user: Express.Request['user']) {
  if (!user) return [];
  if (user.global_role === 'admin') {
    const clients = db.prepare(`SELECT * FROM clients ORDER BY created_at ASC`).all() as Record<
      string,
      unknown
    >[];
    return clients.map((c) => ({ ...c, stats: getClientStats(String(c.id)) }));
  }
  if (user.client_ids.length === 0) return [];
  const placeholders = user.client_ids.map(() => '?').join(',');
  const clients = db
    .prepare(`SELECT * FROM clients WHERE id IN (${placeholders}) ORDER BY created_at ASC`)
    .all(...user.client_ids) as Record<string, unknown>[];
  return clients.map((c) => ({ ...c, stats: getClientStats(String(c.id)) }));
}

// ==========================================
// AUTHENTICATION & SESSION ENDPOINTS
// ==========================================
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body ?? {};
  const cleanEmail = String(email ?? '').trim().toLowerCase();
  const cleanPassword = String(password ?? '');

  if (!cleanEmail || !cleanPassword) {
    res.status(400).json({ error: 'Ingresa tu correo y contraseña.' });
    return;
  }

  const row = db
    .prepare(`SELECT * FROM users WHERE lower(email) = ?`)
    .get(cleanEmail) as Record<string, unknown> | undefined;

  if (!row || !verifyPassword(cleanPassword, String(row.password_hash ?? ''))) {
    res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    return;
  }

  if (!row.active) {
    res.status(403).json({ error: 'Tu acceso se encuentra desactivado. Contacta al administrador.' });
    return;
  }

  const user = hydrateUser(row);
  const token = createSession(user.id);
  setSessionCookie(res, token);

  res.json({
    user,
    clients: getAccessibleClientsForUser(user),
  });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  if (req.sessionToken) deleteSession(req.sessionToken);
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({
    user: req.user,
    clients: getAccessibleClientsForUser(req.user),
  });
});

app.patch('/api/auth/password', requireAuth, (req, res) => {
  const { current_password, new_password } = req.body ?? {};
  const cur = String(current_password ?? '');
  const next = String(new_password ?? '');

  if (next.length < 6) {
    res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
    return;
  }

  const row = db
    .prepare(`SELECT * FROM users WHERE id = ?`)
    .get(req.user!.id) as Record<string, unknown> | undefined;
  if (!row || !verifyPassword(cur, String(row.password_hash ?? ''))) {
    res.status(400).json({ error: 'La contraseña actual no es correcta.' });
    return;
  }

  db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(
    hashPassword(next),
    req.user!.id
  );
  res.json({ ok: true });
});

// ==========================================
// ADMIN USER & MULTI-COMPANY ACCESS MANAGEMENT
// ==========================================
app.get('/api/users', requireAdmin, (_req, res) => {
  const rows = db.prepare(`SELECT * FROM users ORDER BY created_at ASC`).all() as Record<
    string,
    unknown
  >[];
  res.json(rows.map(hydrateUser));
});

app.post('/api/users', requireAdmin, (req, res) => {
  const {
    name,
    email,
    title = '',
    password,
    global_role = 'client',
    client_ids = [],
  } = req.body ?? {};

  const cleanName = String(name ?? '').trim();
  const cleanEmail = String(email ?? '').trim().toLowerCase();
  const cleanPass = String(password ?? '');
  const role = global_role === 'admin' ? 'admin' : 'client';

  if (!cleanName || !cleanEmail || !cleanEmail.includes('@')) {
    res.status(400).json({ error: 'Nombre y correo electrónico válido son obligatorios.' });
    return;
  }
  if (cleanPass.length < 6) {
    res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres.' });
    return;
  }

  const exists = db.prepare(`SELECT id FROM users WHERE lower(email) = ?`).get(cleanEmail);
  if (exists) {
    res.status(409).json({ error: 'Ya existe un usuario registrado con ese correo.' });
    return;
  }

  const id = `usr_${crypto.randomBytes(5).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO users (id, name, email, title, global_role, password_hash, active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(id, cleanName, cleanEmail, String(title).trim(), role, hashPassword(cleanPass), now);

  if (role === 'client' && Array.isArray(client_ids)) {
    const grant = db.prepare(
      `INSERT OR IGNORE INTO user_client_access (user_id, client_id) VALUES (?, ?)`
    );
    for (const cid of client_ids) {
      if (typeof cid === 'string' && cid.trim()) {
        grant.run(id, cid.trim());
      }
    }
  }

  const created = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as Record<string, unknown>;
  res.status(201).json(hydrateUser(created));
});

app.patch('/api/users/:id', requireAdmin, (req, res) => {
  const id = String(req.params.id);
  const existing = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }

  const nextName =
    req.body?.name !== undefined ? String(req.body.name).trim() : String(existing.name);
  const nextEmail =
    req.body?.email !== undefined
      ? String(req.body.email).trim().toLowerCase()
      : String(existing.email);
  const nextTitle =
    req.body?.title !== undefined ? String(req.body.title).trim() : String(existing.title);
  const nextRole =
    req.body?.global_role !== undefined
      ? req.body.global_role === 'admin'
        ? 'admin'
        : 'client'
      : String(existing.global_role);
  const nextActive =
    req.body?.active !== undefined ? (req.body.active ? 1 : 0) : Number(existing.active);

  if (id === req.user!.id && (!nextActive || nextRole !== 'admin')) {
    res.status(400).json({ error: 'No puedes desactivar ni quitar permisos a tu propia cuenta.' });
    return;
  }

  if (nextEmail !== String(existing.email).toLowerCase()) {
    const clash = db
      .prepare(`SELECT id FROM users WHERE lower(email) = ? AND id != ?`)
      .get(nextEmail, id);
    if (clash) {
      res.status(409).json({ error: 'Ese correo ya pertenece a otro usuario.' });
      return;
    }
  }

  let nextHash = String(existing.password_hash);
  if (typeof req.body?.password === 'string' && req.body.password.trim()) {
    if (req.body.password.trim().length < 6) {
      res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
      return;
    }
    nextHash = hashPassword(req.body.password.trim());
  }

  db.prepare(
    `UPDATE users SET name = ?, email = ?, title = ?, global_role = ?, password_hash = ?, active = ?
     WHERE id = ?`
  ).run(nextName, nextEmail, nextTitle, nextRole, nextHash, nextActive, id);

  if (Array.isArray(req.body?.client_ids)) {
    db.prepare(`DELETE FROM user_client_access WHERE user_id = ?`).run(id);
    if (nextRole === 'client') {
      const grant = db.prepare(
        `INSERT OR IGNORE INTO user_client_access (user_id, client_id) VALUES (?, ?)`
      );
      for (const cid of req.body.client_ids) {
        if (typeof cid === 'string' && cid.trim()) {
          grant.run(id, cid.trim());
        }
      }
    }
  }

  if (!nextActive) {
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(id);
  }

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as Record<string, unknown>;
  res.json(hydrateUser(updated));
});

app.delete('/api/users/:id', requireAdmin, (req, res) => {
  const id = String(req.params.id);
  if (id === req.user!.id) {
    res.status(400).json({ error: 'No puedes eliminar tu propia cuenta de administrador.' });
    return;
  }
  const result = db.prepare(`DELETE FROM users WHERE id = ?`).run(id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Usuario no encontrado.' });
    return;
  }
  res.json({ ok: true });
});

// Upload image/media (Admin only)
app.post('/api/upload', requireAdmin, upload.single('file'), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: 'No se recibió ningún archivo.' });
    return;
  }
  res.json({ url: `/uploads/${req.file.filename}` });
});

// Upload multiple images/videos for carousel (Admin only)
app.post('/api/upload/multiple', requireAdmin, upload.array('files', 10), (req, res) => {
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (files.length === 0) {
    res.status(400).json({ error: 'No se recibieron archivos.' });
    return;
  }
  res.json({ urls: files.map((f) => `/uploads/${f.filename}`) });
});

// List clients accessible to the current user (Admin: all, Client: assigned only)
app.get('/api/clients', requireAuth, (req, res) => {
  res.json(getAccessibleClientsForUser(req.user));
});

// Create client (Admin only) — supports linking existing users & creating new team users in one step
app.post('/api/clients', requireAdmin, (req, res) => {
  const {
    name,
    handle = '',
    industry = '',
    location = '',
    brand_color = '#1D4ED8',
    logo_initials,
    logo_url = '',
    icon_url = '',
    contact_name = '',
    share_token,
    agency_note = '',
    brand_voice = '',
    target_audience = '',
    services = '',
    default_cta = '',
    brand_rules = '',
    assigned_user_ids = [],
    new_users = [],
  } = req.body ?? {};

  if (!name || typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ error: 'El nombre de la empresa es obligatorio.' });
    return;
  }

  // Validate new_users up front before inserting anything
  const validNewUsers: Array<{
    name: string;
    email: string;
    title: string;
    password: string;
  }> = [];

  if (Array.isArray(new_users)) {
    const seenEmails = new Set<string>();
    for (const raw of new_users) {
      const uName = String(raw?.name ?? '').trim();
      const uEmail = String(raw?.email ?? '').trim().toLowerCase();
      const uTitle = String(raw?.title ?? '').trim();
      const uPass = String(raw?.password ?? '').trim();

      if (!uName || !uEmail || !uEmail.includes('@')) {
        res.status(400).json({
          error: 'Cada integrante nuevo debe tener nombre y correo electrónico válido.',
        });
        return;
      }
      if (uPass.length < 6) {
        res.status(400).json({
          error: `La contraseña de ${uName} debe tener al menos 6 caracteres.`,
        });
        return;
      }
      if (seenEmails.has(uEmail)) {
        res.status(400).json({ error: `El correo ${uEmail} está duplicado en el formulario.` });
        return;
      }
      seenEmails.add(uEmail);

      const exists = db.prepare(`SELECT id FROM users WHERE lower(email) = ?`).get(uEmail);
      if (exists) {
        res.status(409).json({
          error: `El correo ${uEmail} ya existe. Selecciónalo en "Usuarios existentes" en lugar de crearlo nuevamente.`,
        });
        return;
      }

      validNewUsers.push({ name: uName, email: uEmail, title: uTitle, password: uPass });
    }
  }

  const id = `cli_${crypto.randomBytes(5).toString('hex')}`;
  const cleanName = name.trim();
  const initials =
    (logo_initials && String(logo_initials).trim().slice(0, 2).toUpperCase()) ||
    cleanName
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') ||
    'EM';

  let token = share_token ? slugify(String(share_token)) : slugify(cleanName);
  const existing = db.prepare(`SELECT id FROM clients WHERE share_token = ?`).get(token);
  if (existing) {
    token = `${token}-${crypto.randomBytes(2).toString('hex')}`;
  }

  // Derive contact_name automatically from first assigned/new user if left blank
  let resolvedContact = String(contact_name).trim();
  if (!resolvedContact && validNewUsers.length > 0) {
    resolvedContact = validNewUsers[0].name;
  }
  if (!resolvedContact && Array.isArray(assigned_user_ids) && assigned_user_ids.length > 0) {
    const firstUser = db
      .prepare(`SELECT name FROM users WHERE id = ?`)
      .get(String(assigned_user_ids[0])) as { name: string } | undefined;
    if (firstUser?.name) resolvedContact = firstUser.name;
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO clients (
      id, name, handle, industry, location, brand_color, logo_initials,
      logo_url, icon_url, contact_name, share_token, agency_note,
      brand_voice, target_audience, services, default_cta, brand_rules, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    cleanName,
    String(handle).trim() || `@${slugify(cleanName).replace(/-/g, '')}`,
    String(industry).trim(),
    String(location).trim(),
    String(brand_color).trim() || '#1D4ED8',
    initials,
    String(logo_url).trim(),
    String(icon_url).trim(),
    resolvedContact || `Equipo ${cleanName}`,
    token,
    String(agency_note).trim() ||
      `¡Hola equipo ${cleanName}! Aquí pueden revisar la programación de contenidos del mes, aprobar publicaciones y dejarnos sus observaciones.`,
    String(brand_voice).trim(),
    String(target_audience).trim(),
    String(services).trim(),
    String(default_cta).trim(),
    String(brand_rules).trim(),
    now
  );

  // Grant access to existing selected users
  const grantAccess = db.prepare(
    `INSERT OR IGNORE INTO user_client_access (user_id, client_id) VALUES (?, ?)`
  );
  if (Array.isArray(assigned_user_ids)) {
    for (const uid of assigned_user_ids) {
      if (typeof uid === 'string' && uid.trim()) {
        grantAccess.run(uid.trim(), id);
      }
    }
  }

  // Create new team users & grant access
  const insertUserStmt = db.prepare(
    `INSERT INTO users (id, name, email, title, global_role, password_hash, active, created_at)
     VALUES (?, ?, ?, ?, 'client', ?, 1, ?)`
  );
  const createdUsers: Array<{ id: string; name: string; email: string; title: string }> = [];
  for (const nu of validNewUsers) {
    const uid = `usr_${crypto.randomBytes(5).toString('hex')}`;
    insertUserStmt.run(uid, nu.name, nu.email, nu.title, hashPassword(nu.password), now);
    grantAccess.run(uid, id);
    createdUsers.push({ id: uid, name: nu.name, email: nu.email, title: nu.title });
  }

  const created = db.prepare(`SELECT * FROM clients WHERE id = ?`).get(id) as Record<
    string,
    unknown
  >;
  res.status(201).json({ ...created, stats: getClientStats(id), created_users: createdUsers });
});

// Update client (Admin only) — also allows updating assigned users & adding new team members
app.patch('/api/clients/:id', requireAdmin, (req, res) => {
  const id = String(req.params.id);
  const existing = db.prepare(`SELECT * FROM clients WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Empresa no encontrada.' });
    return;
  }

  const validNewUsers: Array<{
    name: string;
    email: string;
    title: string;
    password: string;
  }> = [];

  if (Array.isArray(req.body?.new_users)) {
    const seenEmails = new Set<string>();
    for (const raw of req.body.new_users) {
      const uName = String(raw?.name ?? '').trim();
      const uEmail = String(raw?.email ?? '').trim().toLowerCase();
      const uTitle = String(raw?.title ?? '').trim();
      const uPass = String(raw?.password ?? '').trim();

      if (!uName || !uEmail || !uEmail.includes('@')) {
        res.status(400).json({
          error: 'Cada integrante nuevo debe tener nombre y correo electrónico válido.',
        });
        return;
      }
      if (uPass.length < 6) {
        res.status(400).json({
          error: `La contraseña de ${uName} debe tener al menos 6 caracteres.`,
        });
        return;
      }
      if (seenEmails.has(uEmail)) {
        res.status(400).json({ error: `El correo ${uEmail} está duplicado en el formulario.` });
        return;
      }
      seenEmails.add(uEmail);

      const exists = db.prepare(`SELECT id FROM users WHERE lower(email) = ?`).get(uEmail);
      if (exists) {
        res.status(409).json({
          error: `El correo ${uEmail} ya existe. Selecciónalo en "Usuarios existentes".`,
        });
        return;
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
  ] as const;

  const nextValues: Record<string, string> = {};
  for (const field of fields) {
    if (req.body?.[field] !== undefined) {
      nextValues[field] =
        field === 'share_token'
          ? slugify(String(req.body[field]))
          : String(req.body[field]).trim();
    } else {
      nextValues[field] = String(existing[field] ?? '');
    }
  }

  if (nextValues.share_token !== existing.share_token) {
    const clash = db
      .prepare(`SELECT id FROM clients WHERE share_token = ? AND id != ?`)
      .get(nextValues.share_token, id);
    if (clash) {
      res.status(409).json({ error: 'Ese enlace privado ya está en uso por otra empresa.' });
      return;
    }
  }

  db.prepare(
    `UPDATE clients SET
      name = ?, handle = ?, industry = ?, location = ?, brand_color = ?,
      logo_initials = ?, logo_url = ?, icon_url = ?, contact_name = ?, share_token = ?, agency_note = ?,
      brand_voice = ?, target_audience = ?, services = ?, default_cta = ?, brand_rules = ?
     WHERE id = ?`
  ).run(
    nextValues.name,
    nextValues.handle,
    nextValues.industry,
    nextValues.location,
    nextValues.brand_color,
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
    id
  );

  const grantAccess = db.prepare(
    `INSERT OR IGNORE INTO user_client_access (user_id, client_id) VALUES (?, ?)`
  );

  if (Array.isArray(req.body?.assigned_user_ids)) {
    db.prepare(`DELETE FROM user_client_access WHERE client_id = ?`).run(id);
    for (const uid of req.body.assigned_user_ids) {
      if (typeof uid === 'string' && uid.trim()) {
        grantAccess.run(uid.trim(), id);
      }
    }
  }

  const now = new Date().toISOString();
  const insertUserStmt = db.prepare(
    `INSERT INTO users (id, name, email, title, global_role, password_hash, active, created_at)
     VALUES (?, ?, ?, ?, 'client', ?, 1, ?)`
  );
  const createdUsers: Array<{ id: string; name: string; email: string; title: string }> = [];
  for (const nu of validNewUsers) {
    const uid = `usr_${crypto.randomBytes(5).toString('hex')}`;
    insertUserStmt.run(uid, nu.name, nu.email, nu.title, hashPassword(nu.password), now);
    grantAccess.run(uid, id);
    createdUsers.push({ id: uid, name: nu.name, email: nu.email, title: nu.title });
  }

  const updated = db.prepare(`SELECT * FROM clients WHERE id = ?`).get(id) as Record<
    string,
    unknown
  >;
  res.json({ ...updated, stats: getClientStats(id), created_users: createdUsers });
});

// Delete client (Admin only)
app.delete('/api/clients/:id', requireAdmin, (req, res) => {
  const result = db.prepare(`DELETE FROM clients WHERE id = ?`).run(String(req.params.id));
  if (result.changes === 0) {
    res.status(404).json({ error: 'Empresa no encontrada.' });
    return;
  }
  res.json({ ok: true });
});

// Authenticated Client Portal by share_token (strictly verifies user has access to this company)
app.get('/api/portal/:shareToken', requireAuth, (req, res) => {
  const client = db
    .prepare(`SELECT * FROM clients WHERE share_token = ?`)
    .get(String(req.params.shareToken)) as Record<string, unknown> | undefined;

  if (!client) {
    res.status(404).json({ error: 'Empresa no encontrada.' });
    return;
  }

  const clientId = String(client.id);
  if (!canAccessClient(req.user!, clientId)) {
    res.status(403).json({ error: 'No tienes permiso para ver el calendario de esta empresa.' });
    return;
  }

  const posts = getPostsWithComments(clientId);
  res.json({
    client: { ...client, stats: getClientStats(clientId) },
    posts,
  });
});

// List posts for a client (Auth + company access check)
app.get('/api/clients/:clientId/posts', requireAuth, (req, res) => {
  const clientId = String(req.params.clientId);
  if (!canAccessClient(req.user!, clientId)) {
    res.status(403).json({ error: 'No tienes acceso a esta empresa.' });
    return;
  }
  const client = db.prepare(`SELECT id FROM clients WHERE id = ?`).get(clientId);
  if (!client) {
    res.status(404).json({ error: 'Empresa no encontrada.' });
    return;
  }
  res.json(getPostsWithComments(clientId));
});

// Create post (Admin only)
app.post('/api/clients/:clientId/posts', requireAdmin, (req, res) => {
  const clientId = String(req.params.clientId);
  const client = db.prepare(`SELECT id FROM clients WHERE id = ?`).get(clientId);
  if (!client) {
    res.status(404).json({ error: 'Empresa no encontrada.' });
    return;
  }

  const {
    title,
    scheduled_date,
    scheduled_time = '18:00',
    platform = 'instagram',
    platforms,
    format = 'post',
    pillar = 'Contenido',
    copy = '',
    hashtags = '',
    image_url = '',
    media_urls,
    status = 'pending',
  } = req.body ?? {};

  if (!title || !scheduled_date) {
    res.status(400).json({ error: 'Título y fecha de publicación son obligatorios.' });
    return;
  }

  const normalizedMedia = normalizeMediaUrls(media_urls, String(image_url ?? ''));
  const coverUrl = normalizedMedia[0] ?? '';
  const normalizedPlatforms = normalizePlatforms(platforms, String(platform ?? 'instagram'));
  const primaryPlatform = normalizedPlatforms[0];

  const id = `post_${crypto.randomBytes(5).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO posts (
      id, client_id, title, scheduled_date, scheduled_time, platform, platforms, format,
      pillar, copy, hashtags, image_url, media_urls, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    clientId,
    String(title).trim(),
    String(scheduled_date).trim(),
    String(scheduled_time).trim(),
    primaryPlatform,
    JSON.stringify(normalizedPlatforms),
    String(format).trim(),
    String(pillar).trim() || 'Contenido',
    String(copy),
    String(hashtags).trim(),
    coverUrl,
    JSON.stringify(normalizedMedia),
    String(status).trim(),
    now,
    now
  );

  const created = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(id) as Record<string, unknown>;
  res.status(201).json(hydratePostRow(created, []));
});

// Update post (Admin only)
app.patch('/api/posts/:id', requireAdmin, (req, res) => {
  const id = String(req.params.id);
  const existing = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(id) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Publicación no encontrada.' });
    return;
  }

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
    nextValues[f] = req.body?.[f] !== undefined ? String(req.body[f]) : String(existing[f] ?? '');
  }

  const nextMedia =
    req.body?.media_urls !== undefined
      ? normalizeMediaUrls(req.body.media_urls)
      : req.body?.image_url !== undefined
        ? normalizeMediaUrls(undefined, nextValues.image_url)
        : normalizeMediaUrls(existing.media_urls, String(existing.image_url ?? ''));

  const coverUrl = nextMedia[0] ?? '';

  const nextPlatforms =
    req.body?.platforms !== undefined
      ? normalizePlatforms(req.body.platforms, nextValues.platform)
      : req.body?.platform !== undefined
        ? normalizePlatforms(undefined, nextValues.platform)
        : normalizePlatforms(existing.platforms, String(existing.platform ?? 'instagram'));
  const primaryPlatform = nextPlatforms[0];

  const now = new Date().toISOString();
  const statusChanged = nextValues.status.trim() !== String(existing.status ?? '');
  const actor = req.user!;
  const nextUpdatedBy = statusChanged ? actor.name : String(existing.status_updated_by ?? '');
  const nextUpdatedAt = statusChanged ? now : String(existing.status_updated_at ?? '');

  db.prepare(
    `UPDATE posts SET
      title = ?, scheduled_date = ?, scheduled_time = ?, platform = ?, platforms = ?, format = ?,
      pillar = ?, copy = ?, hashtags = ?, image_url = ?, media_urls = ?, status = ?,
      status_updated_by = ?, status_updated_at = ?, updated_at = ?
     WHERE id = ?`
  ).run(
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
    nextUpdatedBy,
    nextUpdatedAt,
    now,
    id
  );

  const updated = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(id) as Record<string, unknown>;
  const comments = db
    .prepare(`SELECT * FROM comments WHERE post_id = ? ORDER BY created_at ASC`)
    .all(id) as Record<string, unknown>[];

  res.json(hydratePostRow(updated, comments));
});

// Duplicate post (Admin only)
app.post('/api/posts/:id/duplicate', requireAdmin, (req, res) => {
  const existing = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(String(req.params.id)) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Publicación no encontrada.' });
    return;
  }

  const id = `post_${crypto.randomBytes(5).toString('hex')}`;
  const now = new Date().toISOString();
  const baseDate = new Date(`${String(existing.scheduled_date)}T12:00:00Z`);
  baseDate.setUTCDate(baseDate.getUTCDate() + 2);
  const nextDate = baseDate.toISOString().slice(0, 10);
  const existingMedia = normalizeMediaUrls(existing.media_urls, String(existing.image_url ?? ''));
  const existingPlatforms = normalizePlatforms(
    existing.platforms,
    String(existing.platform ?? 'instagram')
  );

  db.prepare(
    `INSERT INTO posts (
      id, client_id, title, scheduled_date, scheduled_time, platform, platforms, format,
      pillar, copy, hashtags, image_url, media_urls, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
  ).run(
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
  );

  const created = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(id) as Record<string, unknown>;
  res.status(201).json(hydratePostRow(created, []));
});

// Delete post (Admin only)
app.delete('/api/posts/:id', requireAdmin, (req, res) => {
  const result = db.prepare(`DELETE FROM posts WHERE id = ?`).run(String(req.params.id));
  if (result.changes === 0) {
    res.status(404).json({ error: 'Publicación no encontrada.' });
    return;
  }
  res.json({ ok: true });
});

// Fast approval / status transition (Auth + company access + server-signed identity)
app.post('/api/posts/:id/status', requireAuth, (req, res) => {
  const id = String(req.params.id);
  const { status, comment } = req.body ?? {};
  const allowed = new Set(['pending', 'approved', 'changes_requested', 'published']);

  if (!status || !allowed.has(String(status))) {
    res.status(400).json({ error: 'Estado inválido.' });
    return;
  }

  if (req.user!.global_role !== 'admin' && String(status) === 'published') {
    res.status(403).json({
      error: 'Solo el administrador puede marcar una publicación como publicada.',
    });
    return;
  }

  const existing = db.prepare(`SELECT id, client_id, status FROM posts WHERE id = ?`).get(id) as
    | { id: string; client_id: string; status: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Publicación no encontrada.' });
    return;
  }

  if (
    req.user!.global_role !== 'admin' &&
    String(status) === 'pending' &&
    existing.status === 'published'
  ) {
    res.status(403).json({
      error: 'Solo el administrador puede devolver a pendiente una publicación ya publicada.',
    });
    return;
  }

  if (!canAccessClient(req.user!, existing.client_id)) {
    res.status(403).json({ error: 'No tienes permiso para actualizar esta publicación.' });
    return;
  }

  const now = new Date().toISOString();
  const actor = req.user!;
  const authorRole = actor.global_role === 'admin' ? 'manager' : 'client';

  db.prepare(
    `UPDATE posts SET status = ?, status_updated_by = ?, status_updated_at = ?, updated_at = ? WHERE id = ?`
  ).run(String(status), actor.name, now, now, id);

  if (comment && String(comment).trim()) {
    db.prepare(
      `INSERT INTO comments (id, post_id, author_user_id, author_name, author_title, author_role, body, resolved, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      crypto.randomUUID(),
      id,
      actor.id,
      actor.name,
      actor.title,
      authorRole,
      String(comment).trim(),
      now
    );
  }

  const updated = db.prepare(`SELECT * FROM posts WHERE id = ?`).get(id) as Record<string, unknown>;
  const comments = db
    .prepare(`SELECT * FROM comments WHERE post_id = ? ORDER BY created_at ASC`)
    .all(id) as Record<string, unknown>[];

  res.json(hydratePostRow(updated, comments));
});

// Add comment / observation (Auth + company access + server-signed identity)
app.post('/api/posts/:id/comments', requireAuth, (req, res) => {
  const id = String(req.params.id);
  const { body } = req.body ?? {};

  if (!body || !String(body).trim()) {
    res.status(400).json({ error: 'La observación no puede estar vacía.' });
    return;
  }

  const existing = db.prepare(`SELECT id, client_id FROM posts WHERE id = ?`).get(id) as
    | { id: string; client_id: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Publicación no encontrada.' });
    return;
  }

  if (!canAccessClient(req.user!, existing.client_id)) {
    res.status(403).json({ error: 'No tienes permiso para comentar en esta empresa.' });
    return;
  }

  const commentId = crypto.randomUUID();
  const now = new Date().toISOString();
  const actor = req.user!;
  const role = actor.global_role === 'admin' ? 'manager' : 'client';

  db.prepare(
    `INSERT INTO comments (id, post_id, author_user_id, author_name, author_title, author_role, body, resolved, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(commentId, id, actor.id, actor.name, actor.title, role, String(body).trim(), now);

  res.status(201).json({
    id: commentId,
    post_id: id,
    author_user_id: actor.id,
    author_name: actor.name,
    author_title: actor.title,
    author_role: role,
    body: String(body).trim(),
    resolved: false,
    created_at: now,
  });
});

// Edit comment body (Author or Admin) or toggle resolved (Admin only)
app.patch('/api/comments/:id', requireAuth, (req, res) => {
  const id = String(req.params.id);
  const existing = db
    .prepare(
      `SELECT c.*, p.client_id FROM comments c
       INNER JOIN posts p ON p.id = c.post_id
       WHERE c.id = ?`
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Observación no encontrada.' });
    return;
  }

  const actor = req.user!;
  const isAdmin = actor.global_role === 'admin';
  const isOwner = Boolean(existing.author_user_id) && String(existing.author_user_id) === actor.id;

  if (!canAccessClient(actor, String(existing.client_id))) {
    res.status(403).json({ error: 'No tienes permiso para modificar observaciones en esta empresa.' });
    return;
  }

  let nextBody = String(existing.body ?? '');
  let nextResolved = existing.resolved ? 1 : 0;

  if (req.body?.body !== undefined) {
    if (!isAdmin && !isOwner) {
      res.status(403).json({ error: 'Solo puedes editar tus propios comentarios.' });
      return;
    }
    const clean = String(req.body.body ?? '').trim();
    if (!clean) {
      res.status(400).json({ error: 'El comentario no puede quedar vacío.' });
      return;
    }
    nextBody = clean;
  }

  if (req.body?.resolved !== undefined) {
    if (!isAdmin) {
      res.status(403).json({ error: 'Solo el administrador puede marcar observaciones como resueltas.' });
      return;
    }
    nextResolved = req.body.resolved ? 1 : 0;
  }

  db.prepare(`UPDATE comments SET body = ?, resolved = ? WHERE id = ?`).run(nextBody, nextResolved, id);
  const { client_id: _cid, ...commentData } = existing;
  res.json({ ...commentData, body: nextBody, resolved: Boolean(nextResolved) });
});

// Delete comment (Author or Admin)
app.delete('/api/comments/:id', requireAuth, (req, res) => {
  const id = String(req.params.id);
  const existing = db
    .prepare(
      `SELECT c.id, c.author_user_id, p.client_id FROM comments c
       INNER JOIN posts p ON p.id = c.post_id
       WHERE c.id = ?`
    )
    .get(id) as { id: string; author_user_id: string; client_id: string } | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Observación no encontrada.' });
    return;
  }

  const actor = req.user!;
  const isAdmin = actor.global_role === 'admin';
  const isOwner = Boolean(existing.author_user_id) && existing.author_user_id === actor.id;

  if (!canAccessClient(actor, existing.client_id) || (!isAdmin && !isOwner)) {
    res.status(403).json({ error: 'Solo puedes eliminar tus propios comentarios.' });
    return;
  }

  db.prepare(`DELETE FROM comments WHERE id = ?`).run(id);
  res.json({ ok: true });
});

function getSetting(key: string): string {
  const row = db.prepare(`SELECT value FROM app_settings WHERE key = ?`).get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? '';
}

function setSetting(key: string, value: string) {
  db.prepare(
    `INSERT INTO app_settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(key, value);
}

function getEffectiveGeminiKey(): string {
  return (getSetting('gemini_api_key') || process.env.GEMINI_API_KEY || '').trim();
}

function getEffectiveGroqKey(): string {
  return (getSetting('groq_api_key') || process.env.GROQ_API_KEY || '').trim();
}

function getEffectiveOpenRouterKey(): string {
  return (getSetting('openrouter_api_key') || process.env.OPENROUTER_API_KEY || '').trim();
}

function getEffectiveProvider(): 'gemini' | 'groq' | 'openrouter' | 'local' {
  const saved = getSetting('ai_provider');
  if (saved === 'gemini' || saved === 'groq' || saved === 'openrouter' || saved === 'local') {
    return saved;
  }
  if (getEffectiveGeminiKey()) return 'gemini';
  if (getEffectiveGroqKey()) return 'groq';
  if (getEffectiveOpenRouterKey()) return 'openrouter';
  return 'local';
}

function getEffectiveModelFor(provider: 'gemini' | 'groq' | 'openrouter' | 'local'): string {
  if (provider === 'gemini') {
    const saved = getSetting('gemini_model').trim();
    if (
      !saved ||
      saved === 'gemini-2.5-flash' ||
      saved === 'gemini-2.0-flash' ||
      saved === 'gemini-2.5-flash-lite'
    ) {
      return (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim();
    }
    return saved;
  }
  if (provider === 'groq') {
    return (
      getSetting('groq_model') ||
      process.env.GROQ_MODEL ||
      'meta-llama/llama-4-scout-17b-16e-instruct'
    ).trim();
  }
  if (provider === 'openrouter') {
    return (
      getSetting('openrouter_model') ||
      process.env.OPENROUTER_MODEL ||
      'google/gemma-3-27b-it:free'
    ).trim();
  }
  return 'editorial-local';
}

function buildAiConfigPayload() {
  const provider = getEffectiveProvider();
  const geminiKey = getEffectiveGeminiKey();
  const groqKey = getEffectiveGroqKey();
  const openRouterKey = getEffectiveOpenRouterKey();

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
    provider,
    hasGeminiKey: Boolean(geminiKey),
    hasGroqKey: Boolean(groqKey),
    hasOpenRouterKey: Boolean(openRouterKey),
    maskedKey,
    model: getEffectiveModelFor(provider),
    activeEngine,
  };
}

// AI configuration endpoints (Admin only)
app.get('/api/ai/config', requireAdmin, (_req, res) => {
  res.json(buildAiConfigPayload());
});

app.put('/api/ai/config', requireAdmin, (req, res) => {
  const {
    provider,
    gemini_api_key,
    gemini_model,
    groq_api_key,
    groq_model,
    openrouter_api_key,
    openrouter_model,
  } = req.body ?? {};

  if (
    provider === 'gemini' ||
    provider === 'groq' ||
    provider === 'openrouter' ||
    provider === 'local'
  ) {
    setSetting('ai_provider', provider);
  }
  if (typeof gemini_api_key === 'string') setSetting('gemini_api_key', gemini_api_key.trim());
  if (typeof gemini_model === 'string' && gemini_model.trim()) {
    setSetting('gemini_model', gemini_model.trim());
  }
  if (typeof groq_api_key === 'string') setSetting('groq_api_key', groq_api_key.trim());
  if (typeof groq_model === 'string' && groq_model.trim()) {
    setSetting('groq_model', groq_model.trim());
  }
  if (typeof openrouter_api_key === 'string') {
    setSetting('openrouter_api_key', openrouter_api_key.trim());
  }
  if (typeof openrouter_model === 'string' && openrouter_model.trim()) {
    setSetting('openrouter_model', openrouter_model.trim());
  }

  res.json(buildAiConfigPayload());
});

// Test active free AI provider connection (Admin only)
app.post('/api/ai/test', requireAdmin, async (_req, res) => {
  const cfg = buildAiConfigPayload();
  if (cfg.activeEngine === 'local') {
    res.json({ ok: true, engine: 'editorial-local', message: 'Motor Editorial local listo (sin API Key).' });
    return;
  }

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
      await generateWithGemini(getEffectiveGeminiKey(), cfg.model, sampleInput);
    } else if (cfg.activeEngine === 'groq') {
      await generateWithOpenAICompatible({
        provider: 'groq',
        endpoint: 'https://api.groq.com/openai/v1/chat/completions',
        apiKey: getEffectiveGroqKey(),
        model: cfg.model,
        input: sampleInput,
      });
    } else if (cfg.activeEngine === 'openrouter') {
      await generateWithOpenAICompatible({
        provider: 'openrouter',
        endpoint: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: getEffectiveOpenRouterKey(),
        model: cfg.model,
        input: sampleInput,
      });
    }
    res.json({
      ok: true,
      engine: cfg.activeEngine,
      message: `Conexión exitosa con ${cfg.activeEngine.toUpperCase()} (${cfg.model}).`,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'No se pudo conectar con la API.',
    });
  }
});

// Generate social media copy from company Brand DNA + Vision + Draft text (Admin only)
app.post('/api/clients/:clientId/generate-copy', requireAdmin, async (req, res) => {
  const clientRow = db
    .prepare(`SELECT * FROM clients WHERE id = ?`)
    .get(String(req.params.clientId)) as Record<string, unknown> | undefined;

  if (!clientRow) {
    res.status(404).json({ error: 'Empresa no encontrada.' });
    return;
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

  const {
    title = '',
    platform = 'instagram',
    format = 'post',
    pillar = 'Contenido',
    media_urls = [],
    length = 'medium',
    extra_instructions = '',
    current_copy = '',
    variation = 0,
  } = req.body ?? {};

  const input = {
    client: clientProfile,
    title: String(title),
    platform: String(platform),
    format: String(format),
    pillar: String(pillar),
    media_urls: Array.isArray(media_urls) ? media_urls.map(String) : [],
    length: (['short', 'medium', 'long'].includes(length) ? length : 'medium') as
      | 'short'
      | 'medium'
      | 'long',
    extra_instructions: String(extra_instructions || ''),
    current_copy: String(current_copy || ''),
    variation: Number(variation) || 0,
  };

  const cfg = buildAiConfigPayload();
  if (cfg.activeEngine !== 'local') {
    try {
      if (cfg.activeEngine === 'gemini') {
        res.json(await generateWithGemini(getEffectiveGeminiKey(), cfg.model, input));
        return;
      }
      if (cfg.activeEngine === 'groq') {
        res.json(
          await generateWithOpenAICompatible({
            provider: 'groq',
            endpoint: 'https://api.groq.com/openai/v1/chat/completions',
            apiKey: getEffectiveGroqKey(),
            model: cfg.model,
            input,
          })
        );
        return;
      }
      if (cfg.activeEngine === 'openrouter') {
        res.json(
          await generateWithOpenAICompatible({
            provider: 'openrouter',
            endpoint: 'https://openrouter.ai/api/v1/chat/completions',
            apiKey: getEffectiveOpenRouterKey(),
            model: cfg.model,
            input,
          })
        );
        return;
      }
    } catch (err) {
      const fallback = generateLocalEditorialCopy(input);
      res.json({
        ...fallback,
        note: `No se pudo conectar con ${cfg.activeEngine.toUpperCase()} (${
          err instanceof Error ? err.message.slice(0, 100) : 'error de red'
        }). Se usó el Motor Editorial local como respaldo.`,
      });
      return;
    }
  }

  res.json(generateLocalEditorialCopy(input));
});

// Error handler for Multer / API
app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    res.status(400).json({ error: err.message || 'Error procesando la solicitud.' });
  }
);

// Serve built frontend in production
const distDir = path.resolve(__dirname, '..', 'dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`Grilla Studio API running on http://localhost:${PORT}`);
});
