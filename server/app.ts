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
  getDatabaseMode,
  listApiKeysForUser,
  listAudits,
  nextAuditId,
  saveApiKey,
  saveAudit,
  saveSession,
  toPublicUser,
  updateUserSettings,
  upsertGithubUser,
} from './db.js';
import {
  clearOAuthStateCookie,
  clearSessionCookie,
  generateApiKey,
  generateSessionToken,
  hashPassword,
  hashToken,
  OAUTH_STATE_COOKIE,
  parseCookie,
  parseCookieToken,
  resolveRequestAuth,
  setOAuthStateCookie,
  setSessionCookie,
  verifyPassword,
} from './auth.js';
import {
  fetchGitHubPr,
  fetchRepoPullRequests,
  fetchUserGitHubRepos,
  parseGitHubPrUrl,
} from './github.js';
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

  const githubOAuthEnabled = Boolean(
    process.env.GITHUB_CLIENT_ID?.trim() && process.env.GITHUB_CLIENT_SECRET?.trim()
  );

  // PUBLIC HEALTH
  app.get('/api/health', async (_req, res) => {
    try {
      const all = await listAudits();
      const health: AirlockHealth = {
        ok: true,
        service: 'rita-merge-airlock',
        databaseMode: getDatabaseMode(),
        githubMode: githubOAuthEnabled
          ? 'oauth-enabled'
          : process.env.GITHUB_TOKEN?.trim()
            ? 'token'
            : 'public-api',
        githubOAuthEnabled,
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
    } catch (err) {
      res.status(500).json({ ok: false, error: err instanceof Error ? err.message : 'Health error' });
    }
  });

  // GITHUB OAUTH ROUTES
  app.get('/api/auth/github', (req, res) => {
    const clientId = process.env.GITHUB_CLIENT_ID?.trim();
    if (!clientId || !process.env.GITHUB_CLIENT_SECRET?.trim()) {
      res.redirect('/login?error=github_oauth_not_configured');
      return;
    }
    const state = crypto.randomBytes(16).toString('hex');
    setOAuthStateCookie(res, state);

    const proto = req.header('x-forwarded-proto') || (process.env.VERCEL ? 'https' : 'http');
    const host = req.header('host') || 'rita-mocha.vercel.app';
    const callbackUrl = `${proto}://${host}/api/auth/github/callback`;

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: callbackUrl,
      scope: 'read:user user:email',
      state,
    });
    res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
  });

  app.get('/api/auth/github/callback', async (req, res) => {
    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const savedState = parseCookie(req, OAUTH_STATE_COOKIE);
    clearOAuthStateCookie(res);

    if (!code || !state || !savedState || state !== savedState) {
      res.redirect('/login?error=invalid_oauth_state');
      return;
    }

    const clientId = process.env.GITHUB_CLIENT_ID?.trim();
    const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      res.redirect('/login?error=github_oauth_not_configured');
      return;
    }

    try {
      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          code,
        }),
      });
      const tokenData = (await tokenRes.json()) as { access_token?: string; error?: string };
      if (!tokenData.access_token) {
        res.redirect('/login?error=github_token_exchange_failed');
        return;
      }

      const ghHeaders = {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Rita-Merge-Airlock/1.0',
      };

      const userRes = await fetch('https://api.github.com/user', { headers: ghHeaders });
      const ghUser = (await userRes.json()) as {
        id: number;
        login: string;
        name?: string | null;
        email?: string | null;
        avatar_url?: string | null;
      };

      let email = ghUser.email || '';
      if (!email) {
        const emailsRes = await fetch('https://api.github.com/user/emails', { headers: ghHeaders });
        if (emailsRes.ok) {
          const emails = (await emailsRes.json()) as Array<{
            email: string;
            primary: boolean;
            verified: boolean;
          }>;
          const primary = emails.find((e) => e.primary && e.verified) || emails.find((e) => e.verified);
          email = primary?.email || `${ghUser.login}@users.noreply.github.com`;
        } else {
          email = `${ghUser.login}@users.noreply.github.com`;
        }
      }

      const dbUser = await upsertGithubUser({
        githubId: String(ghUser.id),
        handle: ghUser.login,
        name: ghUser.name || ghUser.login,
        email,
        avatarUrl: ghUser.avatar_url || null,
        accessToken: tokenData.access_token,
      });

      const session = generateSessionToken();
      await saveSession(session.tokenHash, dbUser.id, session.expiresAt);
      setSessionCookie(res, session.rawToken);
      res.redirect('/app');
    } catch {
      res.redirect('/login?error=github_oauth_failed');
    }
  });

  // EMAIL / PASSWORD AUTH ROUTES
  app.post('/api/auth/register', async (req, res) => {
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please provide name, valid email, and password (8+ chars).' });
      return;
    }

    const existing = await findUserByEmail(parsed.data.email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const { hash, salt } = hashPassword(parsed.data.password);
    const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
    const now = new Date().toISOString();

    await createUserRow({
      id,
      name: parsed.data.name,
      email: parsed.data.email.toLowerCase(),
      password_hash: hash,
      password_salt: salt,
      role: 'maintainer',
      github_id: null,
      github_handle: parsed.data.githubHandle?.replace(/^@/, '') || null,
      github_avatar_url: null,
      github_access_token: null,
      defense_threshold: 65,
      created_at: now,
    });

    const session = generateSessionToken();
    await saveSession(session.tokenHash, id, session.expiresAt);
    setSessionCookie(res, session.rawToken);

    const created = (await findUserByEmail(parsed.data.email))!;
    res.status(201).json({ user: toPublicUser(created) });
  });

  app.post('/api/auth/login', async (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email and password.' });
      return;
    }

    const row = await findUserByEmail(parsed.data.email);
    if (!row || !verifyPassword(parsed.data.password, row.password_hash, row.password_salt)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const session = generateSessionToken();
    await saveSession(session.tokenHash, row.id, session.expiresAt);
    setSessionCookie(res, session.rawToken);
    res.json({ user: toPublicUser(row) });
  });

  app.post('/api/auth/logout', async (req, res) => {
    const raw = parseCookieToken(req);
    if (raw) await deleteSession(hashToken(raw));
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', async (req, res) => {
    const auth = await resolveRequestAuth(req);
    res.json({ user: auth?.user ?? null });
  });

  // PROTECTED WORKSPACE ROUTES (Strict Auth Required!)
  app.patch('/api/settings', async (req, res) => {
    const auth = await resolveRequestAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const parsed = SettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings payload.' });
      return;
    }
    const updated = await updateUserSettings(auth.user.id, parsed.data);
    res.json({ user: updated });
  });

  app.get('/api/keys', async (req, res) => {
    const auth = await resolveRequestAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    res.json({ keys: await listApiKeysForUser(auth.user.id) });
  });

  app.post('/api/keys', async (req, res) => {
    const auth = await resolveRequestAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const parsed = CreateKeySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide a descriptive key name (2-60 chars).' });
      return;
    }
    const generated = generateApiKey();
    const record = await saveApiKey({
      id: `key_${crypto.randomBytes(6).toString('hex')}`,
      userId: auth.user.id,
      name: parsed.data.name,
      prefix: generated.prefix,
      keyHash: generated.keyHash,
    });
    res.status(201).json({ key: record, secretOnce: generated.rawKey });
  });

  app.delete('/api/keys/:id', async (req, res) => {
    const auth = await resolveRequestAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const removed = await deleteApiKeyForUser(req.params.id, auth.user.id);
    if (!removed) {
      res.status(404).json({ error: 'API key not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // LINKED GITHUB ACCOUNT REPOS & PULL REQUESTS
  app.get('/api/github/repos', async (req, res) => {
    const auth = await resolveRequestAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const repos = await fetchUserGitHubRepos(auth.githubAccessToken, auth.user.githubHandle);
      res.json({ repos });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to load GitHub repositories.',
      });
    }
  });

  app.get('/api/github/repos/:owner/:repo/pulls', async (req, res) => {
    const auth = await resolveRequestAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    try {
      const pulls = await fetchRepoPullRequests(
        req.params.owner,
        req.params.repo,
        auth.githubAccessToken
      );
      res.json({ pulls });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to load Pull Requests.',
      });
    }
  });

  app.get('/api/audits', async (req, res) => {
    const auth = await resolveRequestAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Sign in to access your Merge Airlock audits.' });
      return;
    }
    res.json({ audits: await listAudits(auth.user.id) });
  });

  app.get('/api/audits/:id', async (req, res) => {
    const auth = await resolveRequestAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const audit = await getAudit(req.params.id);
    if (!audit) {
      res.status(404).json({ error: `Audit ${req.params.id} not found.` });
      return;
    }
    res.json(audit);
  });

  app.post('/api/audits', async (req, res) => {
    const auth = await resolveRequestAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Sign in with GitHub or Email to audit Pull Requests.' });
      return;
    }

    const parsedBody = CreateAuditSchema.safeParse(req.body);
    if (!parsedBody.success) {
      res.status(400).json({ error: 'Invalid Pull Request URL payload.' });
      return;
    }

    try {
      const parsedUrl = parseGitHubPrUrl(parsedBody.data.prUrl);
      // Uses the user's real GitHub OAuth token automatically when signed in via GitHub!
      const prData = await fetchGitHubPr(parsedUrl, auth.githubAccessToken);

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
        id: await nextAuditId(),
        ownerUserId: auth.user.id,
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

      await saveAudit(audit);
      res.status(201).json(audit);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to audit GitHub Pull Request.',
      });
    }
  });

  app.post('/api/audits/:id/defense', async (req, res) => {
    const auth = await resolveRequestAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const audit = await getAudit(req.params.id);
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
    await saveAudit(audit);
    res.json(audit);
  });

  app.get('/api/audits/:id/receipt', async (req, res) => {
    const auth = await resolveRequestAuth(req);
    if (!auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const audit = await getAudit(req.params.id);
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

  // SPA fallback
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
