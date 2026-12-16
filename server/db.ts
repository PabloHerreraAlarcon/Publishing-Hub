import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataDir = path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });

export const uploadsDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

const dbPath = path.join(dataDir, 'grilla.db');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

db.exec(`
  CREATE TABLE IF NOT EXISTS clients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    handle TEXT NOT NULL DEFAULT '',
    industry TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    brand_color TEXT NOT NULL DEFAULT '#1D4ED8',
    logo_initials TEXT NOT NULL DEFAULT 'EM',
    logo_url TEXT NOT NULL DEFAULT '',
    icon_url TEXT NOT NULL DEFAULT '',
    contact_name TEXT NOT NULL DEFAULT '',
    share_token TEXT NOT NULL UNIQUE,
    agency_note TEXT NOT NULL DEFAULT '',
    brand_voice TEXT NOT NULL DEFAULT '',
    target_audience TEXT NOT NULL DEFAULT '',
    services TEXT NOT NULL DEFAULT '',
    default_cta TEXT NOT NULL DEFAULT '',
    brand_rules TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL DEFAULT '',
    global_role TEXT NOT NULL DEFAULT 'client',
    password_hash TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_client_access (
    user_id TEXT NOT NULL,
    client_id TEXT NOT NULL,
    PRIMARY KEY (user_id, client_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL,
    title TEXT NOT NULL,
    scheduled_date TEXT NOT NULL,
    scheduled_time TEXT NOT NULL DEFAULT '18:00',
    platform TEXT NOT NULL DEFAULT 'instagram',
    platforms TEXT NOT NULL DEFAULT '["instagram"]',
    format TEXT NOT NULL DEFAULT 'post',
    pillar TEXT NOT NULL DEFAULT 'Contenido',
    copy TEXT NOT NULL DEFAULT '',
    hashtags TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    media_urls TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending',
    status_updated_by TEXT NOT NULL DEFAULT '',
    status_updated_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL,
    author_user_id TEXT NOT NULL DEFAULT '',
    author_name TEXT NOT NULL,
    author_title TEXT NOT NULL DEFAULT '',
    author_role TEXT NOT NULL DEFAULT 'client',
    body TEXT NOT NULL,
    resolved INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_posts_client ON posts(client_id);
  CREATE INDEX IF NOT EXISTS idx_posts_date ON posts(scheduled_date);
  CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
`);

// Safe migration for existing SQLite databases created before carousel & brand DNA support
const postColumns = db.prepare(`PRAGMA table_info(posts)`).all() as { name: string }[];
if (!postColumns.some((col) => col.name === 'media_urls')) {
  db.exec(`ALTER TABLE posts ADD COLUMN media_urls TEXT NOT NULL DEFAULT '[]';`);
  const existingPosts = db.prepare(`SELECT id, image_url FROM posts`).all() as {
    id: string;
    image_url: string;
  }[];
  const backfill = db.prepare(`UPDATE posts SET media_urls = ? WHERE id = ?`);
  for (const row of existingPosts) {
    const list = row.image_url ? [row.image_url] : [];
    backfill.run(JSON.stringify(list), row.id);
  }
}

if (!postColumns.some((col) => col.name === 'platforms')) {
  db.exec(`ALTER TABLE posts ADD COLUMN platforms TEXT NOT NULL DEFAULT '["instagram"]';`);
  const existingPosts = db.prepare(`SELECT id, platform FROM posts`).all() as {
    id: string;
    platform: string;
  }[];
  const backfillPlatforms = db.prepare(`UPDATE posts SET platforms = ? WHERE id = ?`);
  for (const row of existingPosts) {
    const list = [row.platform || 'instagram'];
    backfillPlatforms.run(JSON.stringify(list), row.id);
  }
}

const clientColumns = db.prepare(`PRAGMA table_info(clients)`).all() as { name: string }[];
const brandCols = ['icon_url', 'brand_voice', 'target_audience', 'services', 'default_cta', 'brand_rules'];
for (const col of brandCols) {
  if (!clientColumns.some((c) => c.name === col)) {
    db.exec(`ALTER TABLE clients ADD COLUMN ${col} TEXT NOT NULL DEFAULT '';`);
  }
}

const postAuditCols = ['status_updated_by', 'status_updated_at'];
for (const col of postAuditCols) {
  if (!postColumns.some((c) => c.name === col)) {
    db.exec(`ALTER TABLE posts ADD COLUMN ${col} TEXT NOT NULL DEFAULT '';`);
  }
}

const commentColumns = db.prepare(`PRAGMA table_info(comments)`).all() as { name: string }[];
for (const col of ['author_user_id', 'author_title']) {
  if (!commentColumns.some((c) => c.name === col)) {
    db.exec(`ALTER TABLE comments ADD COLUMN ${col} TEXT NOT NULL DEFAULT '';`);
  }
}
