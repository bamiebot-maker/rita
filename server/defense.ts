import crypto from 'node:crypto';
import type {
  DefenseQuestion,
  DefenseResult,
  MergePassport,
  PrAudit,
} from '../shared/types.js';
import type { GitHubPrData, PrChangedFile } from './github.js';

function extractIdentifiers(code: string): string[] {
  const matches = code.match(/\b[A-Za-z_][A-Za-z0-9_]{2,}\b/g) || [];
  const stop = new Set([
    'const', 'let', 'var', 'function', 'return', 'import', 'from', 'export', 'default',
    'async', 'await', 'true', 'false', 'null', 'undefined', 'class', 'interface', 'type',
    'string', 'number', 'boolean', 'void', 'this', 'else', 'catch', 'throw', 'break',
  ]);
  const uniq = new Set<string>();
  for (const m of matches) {
    if (!stop.has(m)) uniq.add(m.toLowerCase());
  }
  return Array.from(uniq).slice(0, 10);
}

function extractAddedExcerpt(file: PrChangedFile): { lineHint: string; excerpt: string; addedText: string } {
  const lines = (file.patch || '').split('\n');
  let lineHint = 'L1';
  const added: string[] = [];

  for (const l of lines) {
    const hunk = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
    if (hunk && lineHint === 'L1') {
      lineHint = `L${hunk[1]}`;
      continue;
    }
    if (l.startsWith('+') && !l.startsWith('+++')) {
      const content = l.slice(1).trim();
      if (content.length > 0) added.push(content);
    }
  }

  return {
    lineHint,
    excerpt: added.slice(0, 6).join('\n') || `Modified ${file.filename} (+${file.additions}/-${file.deletions})`,
    addedText: added.join(' '),
  };
}

/**
 * Generates 3 surgical, PR-specific Proof-of-Understanding defense questions
 * anchored directly to the actual files, line hunks, and symbols in the PR diff.
 */
export function generateDefenseQuestions(pr: GitHubPrData): DefenseQuestion[] {
  const codeFiles = pr.files
    .filter((f) => f.patch && f.additions > 0)
    .sort((a, b) => b.additions - a.additions);

  const primary = codeFiles[0] || pr.files[0];
  const secondary = codeFiles[1] || primary;

  const questions: DefenseQuestion[] = [];

  if (primary) {
    const info = extractAddedExcerpt(primary);
    const idents = extractIdentifiers(info.addedText);
    const fileBase = primary.filename.split('/').pop()?.replace(/\.[^.]+$/, '') || primary.filename;
    questions.push({
      id: 'Q1',
      file: primary.filename,
      lineHint: info.lineHint,
      codeExcerpt: info.excerpt,
      prompt: `In \`${primary.filename}\` around ${info.lineHint}, explain why this specific change (+${primary.additions}/-${primary.deletions}) was necessary and what fails if it is reverted.`,
      expectedKeywords: Array.from(new Set([fileBase.toLowerCase(), ...idents.slice(0, 5), 'fix', 'bug', 'edge', 'error', 'handle', 'prevent', 'state', 'return'])),
    });
  }

  if (secondary) {
    const info = extractAddedExcerpt(secondary);
    const idents = extractIdentifiers(info.addedText);
    questions.push({
      id: 'Q2',
      file: secondary.filename,
      lineHint: info.lineHint,
      codeExcerpt: info.excerpt,
      prompt: `What edge case, null/invalid input, or failure mode did you verify for \`${secondary.filename}\` (${info.lineHint}), and how does your diff behave under it?`,
      expectedKeywords: Array.from(new Set([...idents.slice(0, 5), 'null', 'empty', 'invalid', 'input', 'throw', 'guard', 'check', 'fallback', 'safe', 'test'])),
    });
  }

  questions.push({
    id: 'Q3',
    file: pr.repository,
    lineHint: `PR #${pr.prNumber}`,
    codeExcerpt: `Title: ${pr.title}\nFiles: ${pr.files.slice(0, 4).map((f) => f.filename).join(', ')}`,
    prompt: `Summarize the security & regression blast radius of PR #${pr.prNumber} in your own words: which downstream callers or modules are affected, and why is this safe to merge?`,
    expectedKeywords: Array.from(
      new Set([
        ...extractIdentifiers(pr.title).slice(0, 4),
        'safe', 'backward', 'compatible', 'test', 'module', 'caller', 'scope', 'isolated', 'regression', 'security',
      ])
    ),
  });

  return questions.slice(0, 3);
}

export function evaluateDefenseSubmission(params: {
  questions: DefenseQuestion[];
  answers: Record<string, string>;
  elapsedSeconds: number;
  pasteAttempts: number;
  tabSwitches: number;
}): DefenseResult {
  const { questions, answers, elapsedSeconds, pasteAttempts, tabSwitches } = params;

  const questionScores = questions.map((q) => {
    const raw = (answers[q.id] || '').trim();
    const words = raw.split(/\s+/).filter(Boolean);
    const lower = raw.toLowerCase();

    const matchedConcepts = q.expectedKeywords.filter((kw) => kw.length >= 3 && lower.includes(kw));

    // Substantive explanation length (minimum ~10 words for thoughtful reasoning)
    const lengthScore = Math.min(45, Math.round((words.length / 18) * 45));
    // Technical grounding against actual diff symbols & concepts
    const conceptScore = Math.min(55, matchedConcepts.length * 18);
    const total = words.length < 5 ? 10 : Math.min(100, lengthScore + conceptScore);

    return {
      questionId: q.id,
      score: total,
      matchedConcepts: matchedConcepts.slice(0, 5),
    };
  });

  const avgScore =
    questionScores.length > 0
      ? Math.round(questionScores.reduce((s, q) => s + q.score, 0) / questionScores.length)
      : 0;

  // Anti-cheat penalty for copy-pasting or switching tabs to ask an LLM
  const cheatPenalty = pasteAttempts * 18 + Math.max(0, tabSwitches - 1) * 12;
  const speedPenalty = elapsedSeconds < 6 ? 25 : 0; // inhumanly fast bot submission
  const finalScore = Math.max(0, Math.min(100, avgScore - cheatPenalty - speedPenalty));

  const passed = finalScore >= 65 && pasteAttempts <= 1 && elapsedSeconds <= 95;

  let feedback: string;
  if (passed) {
    feedback = `Contributor demonstrated clear ownership of the diff (${finalScore}/100 in ${elapsedSeconds}s, ${pasteAttempts} paste attempts). Eligible for Merge Passport.`;
  } else if (pasteAttempts > 1) {
    feedback = `Defense rejected: ${pasteAttempts} copy-paste attempts detected during timed Proof-of-Understanding gate.`;
  } else if (elapsedSeconds > 95) {
    feedback = `Defense rejected: exceeded the 90-second Proof-of-Understanding time limit (${elapsedSeconds}s).`;
  } else {
    feedback = `Defense score (${finalScore}/100) was below the 65/100 merge threshold. Answers lacked specific grounding in the changed files and edge cases.`;
  }

  return {
    submittedAt: new Date().toISOString(),
    passed,
    score: finalScore,
    elapsedSeconds,
    pasteAttempts,
    tabSwitches,
    feedback,
    questionScores,
  };
}

export function issueMergePassport(audit: PrAudit, diffContent: string): MergePassport {
  const issuedAt = new Date().toISOString();
  const diffSha256 = crypto.createHash('sha256').update(diffContent || audit.headSha).digest('hex');
  const passportId = `RITA-PASS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const payload = `${passportId}|${audit.repository}#${audit.prNumber}|${audit.headSha}|${diffSha256}|${audit.defenseResult?.score ?? 0}|${issuedAt}`;
  const sha256Signature = crypto.createHash('sha256').update(payload).digest('hex');

  const githubCommentMarkdown = [
    `### ✅ Rita Merge Passport — \`VERIFIED HUMAN-UNDERSTOOD\``,
    '',
    `| Check | Result |`,
    `| :--- | :--- |`,
    `| **Passport ID** | \`${passportId}\` |`,
    `| **Trojan & Bidi Forensics** | \`0 Critical Findings\` (Risk Score: \`${audit.slopMetrics.riskScore}/100\`) |`,
    `| **Proof-of-Understanding Defense** | **PASSED** (\`${audit.defenseResult?.score ?? 0}/100\` in \`${audit.defenseResult?.elapsedSeconds ?? 0}s\`, \`${audit.defenseResult?.pasteAttempts ?? 0}\` pastes) |`,
    `| **Diff SHA-256** | \`${diffSha256.slice(0, 16)}…\` |`,
    `| **Signature** | \`${sha256Signature.slice(0, 24)}…\` |`,
    '',
    `> Verified by **Rita Merge Airlock** — this contributor proved human understanding of the exact diff and passed deterministic security forensics.`,
  ].join('\n');

  return {
    passportId,
    sha256Signature,
    diffSha256,
    issuedAt,
    verdict: 'VERIFIED_HUMAN_UNDERSTOOD',
    githubCommentMarkdown,
  };
}

export function buildGateComment(audit: PrAudit): string {
  if (audit.passport) return audit.passport.githubCommentMarkdown;

  if (audit.lane === 'QUARANTINED') {
    return [
      `### 🛡️ Rita Merge Airlock — \`QUARANTINED\``,
      '',
      `This Pull Request was held in Rita's Airlock before pinging maintainers:`,
      `- **Reason:** ${audit.laneReason}`,
      `- **Risk Score:** \`${audit.slopMetrics.riskScore}/100\` · **Slop Score:** \`${audit.slopMetrics.slopScore}/100\``,
      ...audit.findings.slice(0, 5).map((f) => `- **[${f.severity}] ${f.title}** (\`${f.file}${f.line ? `:L${f.line}` : ''}\`)`),
    ].join('\n');
  }

  return [
    `### ⏱️ Rita Merge Airlock — \`AWAITING PROOF-OF-UNDERSTANDING\``,
    '',
    `Hi @${audit.author}, static Trojan & prompt-injection forensics passed (\`${audit.slopMetrics.riskScore}/100\` risk).`,
    '',
    `To keep maintainer review fast and spam-free, please complete Rita's **90-second Proof-of-Understanding Defense** (3 short questions about your exact diff) to unlock a signed Merge Passport.`,
  ].join('\n');
}

export function buildAuditMarkdownReceipt(audit: PrAudit): string {
  return [
    `# Rita Security & Proof-of-Understanding Receipt (${audit.id})`,
    '',
    `- **PR:** ${audit.repository}#${audit.prNumber} — ${audit.title}`,
    `- **Author:** @${audit.author}`,
    `- **Head SHA:** \`${audit.headSha}\``,
    `- **Airlock Lane:** \`${audit.lane}\``,
    `- **Risk Score:** \`${audit.slopMetrics.riskScore}/100\` | **AI-Slop Score:** \`${audit.slopMetrics.slopScore}/100\``,
    '',
    `## Lane Decision`,
    audit.laneReason,
    '',
    `## Forensic Findings (${audit.findings.length})`,
    audit.findings.length === 0
      ? 'Zero Trojan, Unicode Bidi, Backdoor, or Prompt-Injection findings.'
      : audit.findings
          .map((f) => `- **[${f.severity}] ${f.category}** in \`${f.file}${f.line ? `:L${f.line}` : ''}\` — ${f.title}: \`${f.snippet}\``)
          .join('\n'),
    '',
    `## GitHub PR Comment`,
    audit.githubGateComment,
  ].join('\n');
}
