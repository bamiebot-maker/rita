import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { PrAudit } from '../shared/types.js';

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
