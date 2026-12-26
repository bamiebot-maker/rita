import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { ApiKeyRecord, AuthUser, PrAudit } from '../shared/types.js';

const DEFAULT_DB_PATH = process.env.VERCEL
  ? path.join(os.tmpdir(), 'rita.sqlite')
  : path.resolve(process.cwd(), './data/rita.sqlite');
const DB_PATH = process.env.RITA_DB_PATH
  ? path.resolve(process.cwd(), process.env.RITA_DB_PATH)
  : DEFAULT_DB_PATH;

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'maintainer',
    github_handle TEXT,
    defense_threshold INTEGER NOT NULL DEFAULT 65,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS api_keys (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    prefix TEXT NOT NULL,
    key_hash TEXT UNIQUE NOT NULL,
    created_at TEXT NOT NULL,
    last_used_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS pr_audits (
    id TEXT PRIMARY KEY,
    pr_url TEXT NOT NULL,
    repository TEXT NOT NULL,
    pr_number INTEGER NOT NULL,
    lane TEXT NOT NULL,
    data_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

export interface StoredUserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  password_salt: string;
  role: 'maintainer' | 'admin';
  github_handle: string | null;
  defense_threshold: number;
  created_at: string;
}

export function toPublicUser(row: StoredUserRow): AuthUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    githubHandle: row.github_handle,
    defenseThreshold: row.defense_threshold,
    createdAt: row.created_at,
  };
}

export function createUserRow(user: StoredUserRow): void {
  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, password_salt, role, github_handle, defense_threshold, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    user.id,
    user.name,
    user.email.toLowerCase(),
    user.password_hash,
    user.password_salt,
    user.role,
    user.github_handle,
    user.defense_threshold,
    user.created_at
  );
}

export function findUserByEmail(email: string): StoredUserRow | null {
  const row = db
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(email.toLowerCase()) as StoredUserRow | undefined;
  return row ?? null;
}

export function findUserById(id: string): StoredUserRow | null {
  const row = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(id) as StoredUserRow | undefined;
  return row ?? null;
}

export function updateUserSettings(
  userId: string,
  updates: { name?: string; githubHandle?: string | null; defenseThreshold?: number }
): AuthUser | null {
  const existing = findUserById(userId);
  if (!existing) return null;
  const name = updates.name?.trim() || existing.name;
  const githubHandle =
    updates.githubHandle !== undefined ? updates.githubHandle : existing.github_handle;
  const defenseThreshold =
    typeof updates.defenseThreshold === 'number'
      ? Math.max(40, Math.min(95, Math.round(updates.defenseThreshold)))
      : existing.defense_threshold;

  db.prepare(
    'UPDATE users SET name = ?, github_handle = ?, defense_threshold = ? WHERE id = ?'
  ).run(name, githubHandle, defenseThreshold, userId);

  const updated = findUserById(userId);
  return updated ? toPublicUser(updated) : null;
}

export function saveSession(tokenHash: string, userId: string, expiresAt: string): void {
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(tokenHash, userId, expiresAt, new Date().toISOString());
}

export function findSessionUser(tokenHash: string): AuthUser | null {
  const row = db
    .prepare(
      `SELECT u.* FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(tokenHash, new Date().toISOString()) as StoredUserRow | undefined;
  return row ? toPublicUser(row) : null;
}

export function deleteSession(tokenHash: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function saveApiKey(params: {
  id: string;
  userId: string;
  name: string;
  prefix: string;
  keyHash: string;
}): ApiKeyRecord {
  const createdAt = new Date().toISOString();
  db.prepare(
    'INSERT INTO api_keys (id, user_id, name, prefix, key_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(params.id, params.userId, params.name, params.prefix, params.keyHash, createdAt);
  return {
    id: params.id,
    name: params.name,
    prefix: params.prefix,
    createdAt,
    lastUsedAt: null,
  };
}

export function listApiKeysForUser(userId: string): ApiKeyRecord[] {
  const rows = db
    .prepare(
      'SELECT id, name, prefix, created_at, last_used_at FROM api_keys WHERE user_id = ? ORDER BY created_at DESC'
    )
    .all(userId) as Array<{
    id: string;
    name: string;
    prefix: string;
    created_at: string;
    last_used_at: string | null;
  }>;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    prefix: r.prefix,
    createdAt: r.created_at,
    lastUsedAt: r.last_used_at,
  }));
}

export function deleteApiKeyForUser(id: string, userId: string): boolean {
  const info = db
    .prepare('DELETE FROM api_keys WHERE id = ? AND user_id = ?')
    .run(id, userId);
  return Number(info.changes) > 0;
}

export function findUserByApiKeyHash(keyHash: string): AuthUser | null {
  const row = db
    .prepare(
      `SELECT u.* FROM api_keys k
       JOIN users u ON u.id = k.user_id
       WHERE k.key_hash = ?`
    )
    .get(keyHash) as StoredUserRow | undefined;
  if (!row) return null;
  db.prepare('UPDATE api_keys SET last_used_at = ? WHERE key_hash = ?').run(
    new Date().toISOString(),
    keyHash
  );
  return toPublicUser(row);
}

export function nextAuditId(): string {
  const row = db.prepare('SELECT COUNT(*) as cnt FROM pr_audits').get() as { cnt: number };
  return `RITA-${String((row?.cnt ?? 0) + 1).padStart(3, '0')}`;
}

export function saveAudit(audit: PrAudit): void {
  db.prepare(`
    INSERT INTO pr_audits (id, pr_url, repository, pr_number, lane, data_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      lane = excluded.lane,
      data_json = excluded.data_json,
      updated_at = excluded.updated_at
  `).run(
    audit.id,
    audit.prUrl,
    audit.repository,
    audit.prNumber,
    audit.lane,
    JSON.stringify(audit),
    audit.createdAt,
    audit.updatedAt
  );
}

export function getAudit(id: string): PrAudit | null {
  const row = db
    .prepare('SELECT data_json FROM pr_audits WHERE id = ?')
    .get(id) as { data_json: string } | undefined;
  return row ? (JSON.parse(row.data_json) as PrAudit) : null;
}

export function listAudits(): PrAudit[] {
  const rows = db
    .prepare('SELECT data_json FROM pr_audits ORDER BY created_at DESC LIMIT 100')
    .all() as Array<{ data_json: string }>;
  return rows.map((r) => JSON.parse(r.data_json) as PrAudit);
}
