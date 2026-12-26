import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { neon } from '@neondatabase/serverless';
import type { ApiKeyRecord, AuthUser, PrAudit } from '../shared/types.js';

const DATABASE_URL = process.env.DATABASE_URL?.trim() || '';
const pgSql = DATABASE_URL ? neon(DATABASE_URL) : null;

export function getDatabaseMode(): 'neon-postgres' | 'sqlite' {
  return pgSql ? 'neon-postgres' : 'sqlite';
}

// Local SQLite fallback only when DATABASE_URL is not configured (e.g., offline tests)
let sqliteDb: DatabaseSync | null = null;
function getSqlite(): DatabaseSync {
  if (sqliteDb) return sqliteDb;
  const DEFAULT_DB_PATH = process.env.VERCEL
    ? path.join(os.tmpdir(), 'rita.sqlite')
    : path.resolve(process.cwd(), './data/rita.sqlite');
  const DB_PATH = process.env.RITA_DB_PATH
    ? path.resolve(process.cwd(), process.env.RITA_DB_PATH)
    : DEFAULT_DB_PATH;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  sqliteDb = new DatabaseSync(DB_PATH);
  sqliteDb.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'maintainer',
      github_id TEXT UNIQUE,
      github_handle TEXT,
      github_avatar_url TEXT,
      github_access_token TEXT,
      defense_threshold INTEGER NOT NULL DEFAULT 65,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      prefix TEXT NOT NULL,
      key_hash TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL,
      last_used_at TEXT
    );
    CREATE TABLE IF NOT EXISTS pr_audits (
      id TEXT PRIMARY KEY,
      owner_user_id TEXT,
      pr_url TEXT NOT NULL,
      repository TEXT NOT NULL,
      pr_number INTEGER NOT NULL,
      lane TEXT NOT NULL,
      data_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  return sqliteDb;
}

export interface StoredUserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  password_salt: string;
  role: 'maintainer' | 'admin';
  github_id: string | null;
  github_handle: string | null;
  github_avatar_url: string | null;
  github_access_token: string | null;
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
    avatarUrl: row.github_avatar_url,
    hasGithubOAuth: Boolean(row.github_id || row.github_access_token),
    defenseThreshold: Number(row.defense_threshold || 65),
    createdAt: typeof row.created_at === 'string' ? row.created_at : new Date(row.created_at).toISOString(),
  };
}

export async function createUserRow(user: StoredUserRow): Promise<void> {
  if (pgSql) {
    await pgSql`
      INSERT INTO users (
        id, name, email, password_hash, password_salt, role,
        github_id, github_handle, github_avatar_url, github_access_token,
        defense_threshold, created_at
      ) VALUES (
        ${user.id}, ${user.name}, ${user.email.toLowerCase()}, ${user.password_hash},
        ${user.password_salt}, ${user.role}, ${user.github_id}, ${user.github_handle},
        ${user.github_avatar_url}, ${user.github_access_token},
        ${user.defense_threshold}, ${user.created_at}
      )
    `;
    return;
  }
  getSqlite()
    .prepare(`
      INSERT INTO users (
        id, name, email, password_hash, password_salt, role,
        github_id, github_handle, github_avatar_url, github_access_token,
        defense_threshold, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      user.id,
      user.name,
      user.email.toLowerCase(),
      user.password_hash,
      user.password_salt,
      user.role,
      user.github_id,
      user.github_handle,
      user.github_avatar_url,
      user.github_access_token,
      user.defense_threshold,
      user.created_at
    );
}

export async function findUserByEmail(email: string): Promise<StoredUserRow | null> {
  const clean = email.toLowerCase();
  if (pgSql) {
    const rows = (await pgSql`SELECT * FROM users WHERE email = ${clean} LIMIT 1`) as StoredUserRow[];
    return rows[0] ?? null;
  }
  const row = getSqlite().prepare('SELECT * FROM users WHERE email = ?').get(clean) as
    | StoredUserRow
    | undefined;
  return row ?? null;
}

export async function findUserById(id: string): Promise<StoredUserRow | null> {
  if (pgSql) {
    const rows = (await pgSql`SELECT * FROM users WHERE id = ${id} LIMIT 1`) as StoredUserRow[];
    return rows[0] ?? null;
  }
  const row = getSqlite().prepare('SELECT * FROM users WHERE id = ?').get(id) as
    | StoredUserRow
    | undefined;
  return row ?? null;
}

export async function upsertGithubUser(params: {
  githubId: string;
  handle: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  accessToken: string;
}): Promise<StoredUserRow> {
  const emailLower = params.email.toLowerCase();

  if (pgSql) {
    const existing = (await pgSql`
      SELECT * FROM users WHERE github_id = ${params.githubId} OR email = ${emailLower} LIMIT 1
    `) as StoredUserRow[];

    if (existing[0]) {
      const updated = (await pgSql`
        UPDATE users SET
          github_id = ${params.githubId},
          github_handle = ${params.handle},
          github_avatar_url = ${params.avatarUrl},
          github_access_token = ${params.accessToken},
          name = COALESCE(NULLIF(name, ''), ${params.name})
        WHERE id = ${existing[0].id}
        RETURNING *
      `) as StoredUserRow[];
      return updated[0];
    }

    const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
    const createdAt = new Date().toISOString();
    const inserted = (await pgSql`
      INSERT INTO users (
        id, name, email, password_hash, password_salt, role,
        github_id, github_handle, github_avatar_url, github_access_token,
        defense_threshold, created_at
      ) VALUES (
        ${id}, ${params.name || params.handle}, ${emailLower}, 'oauth_only', 'oauth_only',
        'maintainer', ${params.githubId}, ${params.handle}, ${params.avatarUrl},
        ${params.accessToken}, 65, ${createdAt}
      )
      RETURNING *
    `) as StoredUserRow[];
    return inserted[0];
  }

  const sdb = getSqlite();
  const existing = sdb
    .prepare('SELECT * FROM users WHERE github_id = ? OR email = ? LIMIT 1')
    .get(params.githubId, emailLower) as StoredUserRow | undefined;

  if (existing) {
    sdb
      .prepare(
        'UPDATE users SET github_id = ?, github_handle = ?, github_avatar_url = ?, github_access_token = ? WHERE id = ?'
      )
      .run(params.githubId, params.handle, params.avatarUrl, params.accessToken, existing.id);
    return (await findUserById(existing.id))!;
  }

  const row: StoredUserRow = {
    id: `usr_${crypto.randomBytes(8).toString('hex')}`,
    name: params.name || params.handle,
    email: emailLower,
    password_hash: 'oauth_only',
    password_salt: 'oauth_only',
    role: 'maintainer',
    github_id: params.githubId,
    github_handle: params.handle,
    github_avatar_url: params.avatarUrl,
    github_access_token: params.accessToken,
    defense_threshold: 65,
    created_at: new Date().toISOString(),
  };
  await createUserRow(row);
  return row;
}

export async function updateUserSettings(
  userId: string,
  updates: { name?: string; githubHandle?: string | null; defenseThreshold?: number }
): Promise<AuthUser | null> {
  const existing = await findUserById(userId);
  if (!existing) return null;

  const name = updates.name?.trim() || existing.name;
  const githubHandle =
    updates.githubHandle !== undefined ? updates.githubHandle : existing.github_handle;
  const defenseThreshold =
    typeof updates.defenseThreshold === 'number'
      ? Math.max(40, Math.min(95, Math.round(updates.defenseThreshold)))
      : existing.defense_threshold;

  if (pgSql) {
    const rows = (await pgSql`
      UPDATE users SET name = ${name}, github_handle = ${githubHandle}, defense_threshold = ${defenseThreshold}
      WHERE id = ${userId}
      RETURNING *
    `) as StoredUserRow[];
    return rows[0] ? toPublicUser(rows[0]) : null;
  }

  getSqlite()
    .prepare('UPDATE users SET name = ?, github_handle = ?, defense_threshold = ? WHERE id = ?')
    .run(name, githubHandle, defenseThreshold, userId);
  const updated = await findUserById(userId);
  return updated ? toPublicUser(updated) : null;
}

export async function saveSession(tokenHash: string, userId: string, expiresAt: string): Promise<void> {
  if (pgSql) {
    await pgSql`
      INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
      VALUES (${tokenHash}, ${userId}, ${expiresAt}, NOW())
    `;
    return;
  }
  getSqlite()
    .prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)')
    .run(tokenHash, userId, expiresAt, new Date().toISOString());
}

export async function findSessionUserRow(tokenHash: string): Promise<StoredUserRow | null> {
  const nowIso = new Date().toISOString();
  if (pgSql) {
    const rows = (await pgSql`
      SELECT u.* FROM sessions s
      JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ${tokenHash} AND s.expires_at > NOW()
      LIMIT 1
    `) as StoredUserRow[];
    return rows[0] ?? null;
  }
  const row = getSqlite()
    .prepare(
      `SELECT u.* FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(tokenHash, nowIso) as StoredUserRow | undefined;
  return row ?? null;
}

export async function deleteSession(tokenHash: string): Promise<void> {
  if (pgSql) {
    await pgSql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`;
    return;
  }
  getSqlite().prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export async function saveApiKey(params: {
  id: string;
  userId: string;
  name: string;
  prefix: string;
  keyHash: string;
}): Promise<ApiKeyRecord> {
  const createdAt = new Date().toISOString();
  if (pgSql) {
    await pgSql`
      INSERT INTO api_keys (id, user_id, name, prefix, key_hash, created_at)
      VALUES (${params.id}, ${params.userId}, ${params.name}, ${params.prefix}, ${params.keyHash}, ${createdAt})
    `;
  } else {
    getSqlite()
      .prepare(
        'INSERT INTO api_keys (id, user_id, name, prefix, key_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(params.id, params.userId, params.name, params.prefix, params.keyHash, createdAt);
  }
  return {
    id: params.id,
    name: params.name,
    prefix: params.prefix,
    createdAt,
    lastUsedAt: null,
  };
}

export async function listApiKeysForUser(userId: string): Promise<ApiKeyRecord[]> {
  if (pgSql) {
    const rows = (await pgSql`
      SELECT id, name, prefix, created_at, last_used_at FROM api_keys
      WHERE user_id = ${userId} ORDER BY created_at DESC
    `) as Array<{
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
      createdAt: typeof r.created_at === 'string' ? r.created_at : new Date(r.created_at).toISOString(),
      lastUsedAt: r.last_used_at
        ? typeof r.last_used_at === 'string'
          ? r.last_used_at
          : new Date(r.last_used_at).toISOString()
        : null,
    }));
  }
  const rows = getSqlite()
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

export async function deleteApiKeyForUser(id: string, userId: string): Promise<boolean> {
  if (pgSql) {
    const rows = (await pgSql`
      DELETE FROM api_keys WHERE id = ${id} AND user_id = ${userId} RETURNING id
    `) as Array<{ id: string }>;
    return rows.length > 0;
  }
  const info = getSqlite()
    .prepare('DELETE FROM api_keys WHERE id = ? AND user_id = ?')
    .run(id, userId);
  return Number(info.changes) > 0;
}

export async function findUserRowByApiKeyHash(keyHash: string): Promise<StoredUserRow | null> {
  if (pgSql) {
    const rows = (await pgSql`
      SELECT u.* FROM api_keys k
      JOIN users u ON u.id = k.user_id
      WHERE k.key_hash = ${keyHash}
      LIMIT 1
    `) as StoredUserRow[];
    if (!rows[0]) return null;
    await pgSql`UPDATE api_keys SET last_used_at = NOW() WHERE key_hash = ${keyHash}`;
    return rows[0];
  }
  const sdb = getSqlite();
  const row = sdb
    .prepare(
      `SELECT u.* FROM api_keys k JOIN users u ON u.id = k.user_id WHERE k.key_hash = ?`
    )
    .get(keyHash) as StoredUserRow | undefined;
  if (!row) return null;
  sdb
    .prepare('UPDATE api_keys SET last_used_at = ? WHERE key_hash = ?')
    .run(new Date().toISOString(), keyHash);
  return row;
}

export async function nextAuditId(): Promise<string> {
  if (pgSql) {
    const rows = (await pgSql`SELECT COUNT(*)::int AS cnt FROM pr_audits`) as Array<{ cnt: number }>;
    return `RITA-${String((rows[0]?.cnt ?? 0) + 1).padStart(3, '0')}`;
  }
  const row = getSqlite().prepare('SELECT COUNT(*) as cnt FROM pr_audits').get() as { cnt: number };
  return `RITA-${String((row?.cnt ?? 0) + 1).padStart(3, '0')}`;
}

export async function saveAudit(audit: PrAudit): Promise<void> {
  if (pgSql) {
    await pgSql`
      INSERT INTO pr_audits (id, owner_user_id, pr_url, repository, pr_number, lane, data_json, created_at, updated_at)
      VALUES (
        ${audit.id}, ${audit.ownerUserId}, ${audit.prUrl}, ${audit.repository},
        ${audit.prNumber}, ${audit.lane}, ${JSON.stringify(audit)}::jsonb,
        ${audit.createdAt}, ${audit.updatedAt}
      )
      ON CONFLICT (id) DO UPDATE SET
        lane = EXCLUDED.lane,
        data_json = EXCLUDED.data_json,
        updated_at = EXCLUDED.updated_at
    `;
    return;
  }
  getSqlite()
    .prepare(`
      INSERT INTO pr_audits (id, owner_user_id, pr_url, repository, pr_number, lane, data_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        lane = excluded.lane,
        data_json = excluded.data_json,
        updated_at = excluded.updated_at
    `)
    .run(
      audit.id,
      audit.ownerUserId,
      audit.prUrl,
      audit.repository,
      audit.prNumber,
      audit.lane,
      JSON.stringify(audit),
      audit.createdAt,
      audit.updatedAt
    );
}

export async function getAudit(id: string): Promise<PrAudit | null> {
  if (pgSql) {
    const rows = (await pgSql`SELECT data_json FROM pr_audits WHERE id = ${id} LIMIT 1`) as Array<{
      data_json: PrAudit | string;
    }>;
    if (!rows[0]) return null;
    return typeof rows[0].data_json === 'string'
      ? (JSON.parse(rows[0].data_json) as PrAudit)
      : rows[0].data_json;
  }
  const row = getSqlite()
    .prepare('SELECT data_json FROM pr_audits WHERE id = ?')
    .get(id) as { data_json: string } | undefined;
  return row ? (JSON.parse(row.data_json) as PrAudit) : null;
}

export async function listAudits(ownerUserId?: string): Promise<PrAudit[]> {
  if (pgSql) {
    const rows = (ownerUserId
      ? await pgSql`SELECT data_json FROM pr_audits WHERE owner_user_id = ${ownerUserId} OR owner_user_id IS NULL ORDER BY created_at DESC LIMIT 100`
      : await pgSql`SELECT data_json FROM pr_audits ORDER BY created_at DESC LIMIT 100`) as Array<{
      data_json: PrAudit | string;
    }>;
    return rows.map((r) =>
      typeof r.data_json === 'string' ? (JSON.parse(r.data_json) as PrAudit) : r.data_json
    );
  }
  const rows = (ownerUserId
    ? getSqlite()
        .prepare(
          'SELECT data_json FROM pr_audits WHERE owner_user_id = ? OR owner_user_id IS NULL ORDER BY created_at DESC LIMIT 100'
        )
        .all(ownerUserId)
    : getSqlite()
        .prepare('SELECT data_json FROM pr_audits ORDER BY created_at DESC LIMIT 100')
        .all()) as Array<{ data_json: string }>;
  return rows.map((r) => JSON.parse(r.data_json) as PrAudit);
}
