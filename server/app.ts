import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { z } from 'zod';
import { getAudit, listAudits, nextAuditId, saveAudit } from './db.js';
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

const CreateAuditSchema = z.object({
  prUrl: z.string().url(),
  /** Optional synthetic diff injection ONLY for live red-team security demonstrations */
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
  app.use(cors());
  app.use(express.json({ limit: '2mb' }));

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
        error: 'This PR is quarantined due to critical Trojan/security findings and cannot receive a Merge Passport.',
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

  // Serve built frontend in production (Express 5 compatible SPA fallback)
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
