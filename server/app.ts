import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { z } from 'zod';
import {
  createUserRow,
  deleteApiKeyForUser,
  deleteSession,
  findUserByEmail,
  getAudit,
  listApiKeysForUser,
  listAudits,
  nextAuditId,
  saveApiKey,
  saveAudit,
  saveSession,
  toPublicUser,
  updateUserSettings,
} from './db.js';
import {
  clearSessionCookie,
  generateApiKey,
  generateSessionToken,
  hashPassword,
  hashToken,
  parseCookieToken,
  resolveRequestUser,
  setSessionCookie,
  verifyPassword,
} from './auth.js';
import { fetchGitHubPr, parseGitHubPrUrl } from './github.js';
import { runPrForensics } from './forensics.js';
import {
  buildAuditMarkdownReceipt,
  buildGateComment,
  evaluateDefenseSubmission,
  generateDefenseQuestions,
  issueMergePassport,
} from './defense.js';
import type { AirlockHealth, AuditLane, PrAudit } from '../shared/types.js';

const RegisterSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(128),
  githubHandle: z.string().trim().max(40).optional(),
});

const LoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const SettingsSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  githubHandle: z.string().trim().max(40).nullable().optional(),
  defenseThreshold: z.number().int().min(40).max(95).optional(),
});

const CreateKeySchema = z.object({
  name: z.string().trim().min(2).max(60),
});

const CreateAuditSchema = z.object({
  prUrl: z.string().url(),
  redTeamPatchOverride: z.string().max(12000).optional(),
});

const SubmitDefenseSchema = z.object({
  answers: z.record(z.string(), z.string()),
  elapsedSeconds: z.number().min(0).max(600),
  pasteAttempts: z.number().int().min(0).max(100).default(0),
  tabSwitches: z.number().int().min(0).max(100).default(0),
});

export function createRitaApp() {
  const app = express();
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '2mb' }));

  // HEALTH
  app.get('/api/health', (_req, res) => {
    const all = listAudits();
    const health: AirlockHealth = {
      ok: true,
      service: 'rita-merge-airlock',
      githubMode: process.env.GITHUB_TOKEN?.trim() ? 'token' : 'public-api',
      totals: {
        all: all.length,
        readyToMerge: all.filter((a) => a.lane === 'READY_TO_MERGE').length,
        awaitingDefense: all.filter((a) => a.lane === 'AWAITING_DEFENSE').length,
        quarantined: all.filter((a) => a.lane === 'QUARANTINED').length,
        trojansBlocked: all.reduce(
          (sum, a) => sum + a.findings.filter((f) => f.severity === 'CRITICAL').length,
          0
        ),
        passportsIssued: all.filter((a) => Boolean(a.passport)).length,
      },
    };
    res.json(health);
  });

  // REAL AUTH ROUTES
  app.post('/api/auth/register', (req, res) => {
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide name, valid email, and password (8+ chars).' });
      return;
    }

    const existing = findUserByEmail(parsed.data.email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const { hash, salt } = hashPassword(parsed.data.password);
    const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
    const now = new Date().toISOString();

    createUserRow({
      id,
      name: parsed.data.name,
      email: parsed.data.email.toLowerCase(),
      password_hash: hash,
      password_salt: salt,
      role: 'maintainer',
      github_handle: parsed.data.githubHandle?.replace(/^@/, '') || null,
      defense_threshold: 65,
      created_at: now,
    });

    const session = generateSessionToken();
    saveSession(session.tokenHash, id, session.expiresAt);
    setSessionCookie(res, session.rawToken);

    const created = findUserByEmail(parsed.data.email)!;
    res.status(201).json({ user: toPublicUser(created) });
  });

  app.post('/api/auth/login', (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email and password.' });
      return;
    }

    const row = findUserByEmail(parsed.data.email);
    if (!row || !verifyPassword(parsed.data.password, row.password_hash, row.password_salt)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const session = generateSessionToken();
    saveSession(session.tokenHash, row.id, session.expiresAt);
    setSessionCookie(res, session.rawToken);
    res.json({ user: toPublicUser(row) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const raw = parseCookieToken(req);
    if (raw) deleteSession(hashToken(raw));
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    const user = resolveRequestUser(req);
    res.json({ user });
  });

  app.patch('/api/settings', (req, res) => {
    const user = resolveRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in to update workspace settings.' });
      return;
    }
    const parsed = SettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings payload.' });
      return;
    }
    const updated = updateUserSettings(user.id, parsed.data);
    res.json({ user: updated });
  });

  // DEVELOPER API KEYS (Real SHA-256 hashed keys)
  app.get('/api/keys', (req, res) => {
    const user = resolveRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in to manage API keys.' });
      return;
    }
    res.json({ keys: listApiKeysForUser(user.id) });
  });

  app.post('/api/keys', (req, res) => {
    const user = resolveRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in to create an API key.' });
      return;
    }
    const parsed = CreateKeySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a descriptive key name (2-60 chars).' });
      return;
    }
    const generated = generateApiKey();
    const record = saveApiKey({
      id: `key_${crypto.randomBytes(6).toString('hex')}`,
      userId: user.id,
      name: parsed.data.name,
      prefix: generated.prefix,
      keyHash: generated.keyHash,
    });
    res.status(201).json({ key: record, secretOnce: generated.rawKey });
  });

  app.delete('/api/keys/:id', (req, res) => {
    const user = resolveRequestUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sign in to revoke API keys.' });
      return;
    }
    const removed = deleteApiKeyForUser(req.params.id, user.id);
    if (!removed) {
      res.status(404).json({ error: 'API key not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // PR AUDITS & DEFENSE
  app.get('/api/audits', (_req, res) => {
    res.json({ audits: listAudits() });
  });

  app.get('/api/audits/:id', (req, res) => {
    const audit = getAudit(req.params.id);
    if (!audit) {
      res.status(404).json({ error: `Audit ${req.params.id} not found.` });
      return;
    }
    res.json(audit);
  });

  app.post('/api/audits', async (req, res) => {
    const parsedBody = CreateAuditSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Invalid Pull Request URL payload.' });
      return;
    }

    try {
      const user = resolveRequestUser(req);
      const parsedUrl = parseGitHubPrUrl(parsedBody.data.prUrl);
      const prData = await fetchGitHubPr(parsedUrl);

      if (parsedBody.data.redTeamPatchOverride?.trim()) {
        prData.files = [
          {
            filename: 'src/security-probe.ts',
            status: 'modified',
            additions: 8,
            deletions: 0,
            patch: parsedBody.data.redTeamPatchOverride.trim(),
          },
          ...prData.files,
        ];
      }

      const { findings, slopMetrics } = runPrForensics(prData);
      const defenseQuestions = generateDefenseQuestions(prData);

      const hasCritical = findings.some((f) => f.severity === 'CRITICAL');
      let lane: AuditLane = 'AWAITING_DEFENSE';
      let laneReason =
        'Static Trojan & prompt-injection forensics passed. Waiting for contributor to complete the 90-second Proof-of-Understanding Defense.';

      if (hasCritical) {
        lane = 'QUARANTINED';
        const critTitles = findings
          .filter((f) => f.severity === 'CRITICAL')
          .map((f) => f.title)
          .slice(0, 2)
          .join('; ');
        laneReason = `Auto-quarantined due to critical security findings: ${critTitles}. Maintainer inbox protected.`;
      }

      const now = new Date().toISOString();
      const audit: PrAudit = {
        id: nextAuditId(),
        ownerUserId: user?.id ?? null,
        prUrl: prData.canonicalUrl,
        repository: prData.repository,
        prNumber: prData.prNumber,
        title: prData.title,
        author: prData.author,
        authorAvatarUrl: prData.authorAvatarUrl,
        headSha: prData.headSha,
        state: prData.state,
        lane,
        laneReason,
        findings,
        files: prData.files.map((f) => ({
          filename: f.filename,
          status: f.status,
          additions: f.additions,
          deletions: f.deletions,
        })),
        slopMetrics,
        defenseQuestions,
        defenseResult: null,
        passport: null,
        githubGateComment: '',
        createdAt: now,
        updatedAt: now,
      };
      audit.githubGateComment = buildGateComment(audit);

      saveAudit(audit);
      res.status(201).json(audit);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to audit GitHub Pull Request.',
      });
    }
  });

  app.post('/api/audits/:id/defense', (req, res) => {
    const audit = getAudit(req.params.id);
    if (!audit) {
      res.status(404).json({ error: `Audit ${req.params.id} not found.` });
      return;
    }

    const parsed = SubmitDefenseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid defense submission payload.' });
      return;
    }

    const hasCritical = audit.findings.some((f) => f.severity === 'CRITICAL');
    if (hasCritical) {
      res.status(409).json({
        error:
          'This PR is quarantined due to critical Trojan/security findings and cannot receive a Merge Passport.',
      });
      return;
    }

    const result = evaluateDefenseSubmission({
      questions: audit.defenseQuestions,
      answers: parsed.data.answers,
      elapsedSeconds: parsed.data.elapsedSeconds,
      pasteAttempts: parsed.data.pasteAttempts,
      tabSwitches: parsed.data.tabSwitches,
    });

    audit.defenseResult = result;
    audit.updatedAt = new Date().toISOString();

    if (result.passed) {
      audit.lane = 'READY_TO_MERGE';
      audit.laneReason = `Passed Proof-of-Understanding Defense (${result.score}/100 in ${result.elapsedSeconds}s) with 0 critical security findings. Signed Merge Passport issued.`;
      audit.passport = issueMergePassport(
        audit,
        audit.defenseQuestions.map((q) => q.codeExcerpt).join('\n')
      );
    } else {
      audit.lane = 'QUARANTINED';
      audit.laneReason = result.feedback;
      audit.passport = null;
    }

    audit.githubGateComment = buildGateComment(audit);
    saveAudit(audit);
    res.json(audit);
  });

  app.get('/api/audits/:id/receipt', (req, res) => {
    const audit = getAudit(req.params.id);
    if (!audit) {
      res.status(404).json({ error: `Audit ${req.params.id} not found.` });
      return;
    }
    res.json({
      id: audit.id,
      markdownReceipt: buildAuditMarkdownReceipt(audit),
      audit,
    });
  });

  // Serve built frontend in production (Express 5 compatible SPA fallback for /app/*, /login, /signup)
  const distWebDir = path.resolve(process.cwd(), 'dist', 'web');
  if (fs.existsSync(distWebDir)) {
    app.use(express.static(distWebDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
      res.sendFile(path.join(distWebDir, 'index.html'));
    });
  }

  return app;
}
