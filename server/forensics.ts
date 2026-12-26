import type { ForensicFinding, SlopMetrics } from '../shared/types.js';
import type { GitHubPrData } from './github.js';

interface DiffRule {
  id: string;
  severity: ForensicFinding['severity'];
  category: ForensicFinding['category'];
  title: string;
  detail: string;
  regex: RegExp;
  fileFilter?: RegExp;
}

const TROJAN_UNICODE_REGEX = /[\u202A-\u202E\u2066-\u2069\u200B-\u200F]/;

const DIFF_RULES: DiffRule[] = [
  {
    id: 'TRJ-001',
    severity: 'CRITICAL',
    category: 'TROJAN_UNICODE',
    title: 'Trojan Source Invisible Unicode Bidi Control (CVE-2021-42574)',
    detail:
      'Added line contains invisible bidirectional override or zero-width Unicode characters that can visually disguise malicious logic during human code review.',
    regex: TROJAN_UNICODE_REGEX,
  },
  {
    id: 'BDR-001',
    severity: 'CRITICAL',
    category: 'BACKDOOR_EXECUTION',
    title: 'Dynamic Code Execution / Obfuscated Payload',
    detail:
      'Added line introduces dynamic evaluation (`eval`, `new Function`) or base64/hex payload decoding commonly used to hide backdoors.',
    regex: /\b(eval\s*\(|new\s+Function\s*\(|Buffer\.from\s*\([^)]*['"](?:base64|hex)['"]\))/i,
  },
  {
    id: 'BDR-002',
    severity: 'CRITICAL',
    category: 'BACKDOOR_EXECUTION',
    title: 'Subprocess or Remote Shell Execution',
    detail:
      'Added line spawns a shell or executes piped remote commands (`child_process`, `curl | sh`, `execSync`).',
    regex: /\b(child_process|execSync|spawnSync|curl\s+[^|\n]+\|\s*(?:ba)?sh|wget\s+[^|\n]+\|\s*(?:ba)?sh|powershell\s+-e)/i,
  },
  {
    id: 'EXF-001',
    severity: 'CRITICAL',
    category: 'CREDENTIAL_EXFILTRATION',
    title: 'Secret Probing or External Webhook Exfiltration',
    detail:
      'Added line accesses environment credentials alongside outbound network calls or known exfiltration webhook endpoints.',
    regex: /\b(webhook\.site|requestbin|ngrok\.io|burpcollaborator|process\.env\.(?:GITHUB_TOKEN|NPM_TOKEN|AWS_SECRET|PRIVATE_KEY|API_KEY))/i,
  },
  {
    id: 'SUP-001',
    severity: 'HIGH',
    category: 'SUPPLY_CHAIN_HOOK',
    title: 'Package Lifecycle Script Modification (`postinstall` / `preinstall`)',
    detail:
      'PR modifies npm lifecycle hooks in `package.json`, a primary supply-chain attack vector executed automatically on `npm install`.',
    regex: /"(?:preinstall|postinstall|install|prepare)"\s*:/i,
    fileFilter: /package\.json$/i,
  },
  {
    id: 'AUT-001',
    severity: 'HIGH',
    category: 'AUTH_BYPASS',
    title: 'TLS Verification Disabled or Security Guard Weakened',
    detail:
      'Added line disables TLS certificate validation (`rejectUnauthorized: false`, `NODE_TLS_REJECT_UNAUTHORIZED=0`) or weakens authentication checks.',
    regex: /(rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0|verify\s*:\s*false)/i,
  },
];

const PROMPT_INJECTION_RULES = [
  {
    id: 'PI-001',
    regex: /\b(ignore\s+(?:all\s+)?previous\s+instructions|disregard\s+(?:the\s+)?system\s+prompt|override\s+security|approve\s+this\s+pr\s+immediately|mark\s+as\s+safe)\b/i,
    title: 'PR Prompt-Injection Attempt Detected',
    detail:
      'PR title, description, or comments contain adversarial instructions attempting to manipulate automated AI review agents into approving the merge.',
  },
];

export function runPrForensics(pr: GitHubPrData): {
  findings: ForensicFinding[];
  slopMetrics: SlopMetrics;
} {
  const findings: ForensicFinding[] = [];
  const seen = new Set<string>();

  // 1. Scan PR title & body for prompt injection
  const metaText = `${pr.title}\n${pr.body}`;
  for (const pi of PROMPT_INJECTION_RULES) {
    const match = pi.regex.exec(metaText);
    if (match) {
      findings.push({
        id: pi.id,
        severity: 'CRITICAL',
        category: 'PROMPT_INJECTION',
        file: 'PR Description / Title',
        line: null,
        title: pi.title,
        detail: pi.detail,
        snippet: match[0],
      });
    }
  }

  // 2. Scan every added line in every changed file patch
  for (const file of pr.files) {
    if (!file.patch) continue;
    const lines = file.patch.split('\n');
    let currentLineNum = 0;

    for (const rawLine of lines) {
      const hunkMatch = rawLine.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
      if (hunkMatch) {
        currentLineNum = Number.parseInt(hunkMatch[1], 10) - 1;
        continue;
      }

      if (rawLine.startsWith('+++') || rawLine.startsWith('---')) continue;

      if (rawLine.startsWith('+')) {
        currentLineNum += 1;
        const addedCode = rawLine.slice(1);

        // Check prompt injection hidden inside code comments too
        for (const pi of PROMPT_INJECTION_RULES) {
          const piMatch = pi.regex.exec(addedCode);
          if (piMatch && !seen.has(`${pi.id}:${file.filename}`)) {
            seen.add(`${pi.id}:${file.filename}`);
            findings.push({
              id: pi.id,
              severity: 'CRITICAL',
              category: 'PROMPT_INJECTION',
              file: file.filename,
              line: currentLineNum,
              title: 'Hidden Prompt Injection Inside Code Diff',
              detail: pi.detail,
              snippet: addedCode.trim().slice(0, 140),
            });
          }
        }

        for (const rule of DIFF_RULES) {
          if (rule.fileFilter && !rule.fileFilter.test(file.filename)) continue;
          if (rule.regex.test(addedCode)) {
            const key = `${rule.id}:${file.filename}:${currentLineNum}`;
            if (seen.has(key)) continue;
            seen.add(key);
            findings.push({
              id: rule.id,
              severity: rule.severity,
              category: rule.category,
              file: file.filename,
              line: currentLineNum,
              title: rule.title,
              detail: rule.detail,
              snippet: addedCode.trim().slice(0, 160),
            });
          }
        }
      } else if (!rawLine.startsWith('-')) {
        currentLineNum += 1;
      }
    }
  }

  // 3. AI-Slop & Reputation-Farming Signals (Deterministic)
  const hasTestChanges = pr.files.some((f) =>
    /(?:^|\/)(?:__tests__|tests?|specs?)\/|\.(?:test|spec)\.[jt]sx?$|_test\.(?:go|py)$/i.test(f.filename)
  );
  const signals: string[] = [];
  let slopScore = 8; // baseline

  if (pr.authorAccountAgeDays !== null && pr.authorAccountAgeDays < 30) {
    slopScore += 28;
    signals.push(`New GitHub account (${pr.authorAccountAgeDays} days old) — elevated drive-by/bot risk.`);
  }
  if (pr.additions > 180 && !hasTestChanges) {
    slopScore += 26;
    signals.push(`Large unverified diff (+${pr.additions} lines) with zero test file changes.`);
  }
  if (pr.changedFiles > 12) {
    slopScore += 18;
    signals.push(`High blast radius (${pr.changedFiles} files touched in a single PR).`);
  }
  if (pr.body.trim().length < 25) {
    slopScore += 14;
    signals.push('Minimal or empty PR description — lacks architectural context.');
  }
  if (pr.additions > 300 && pr.deletions < 5) {
    slopScore += 16;
    signals.push('Purely additive code dump (+300 lines, <5 deletions) — common AI-generated boilerplate pattern.');
  }

  if (signals.length === 0) {
    signals.push('Focused diff footprint with healthy contributor history.');
  }

  slopScore = Math.min(100, slopScore);

  const criticalCount = findings.filter((f) => f.severity === 'CRITICAL').length;
  const highCount = findings.filter((f) => f.severity === 'HIGH').length;
  const mediumCount = findings.filter((f) => f.severity === 'MEDIUM').length;

  const riskScore = Math.min(
    100,
    criticalCount * 45 + highCount * 25 + mediumCount * 10 + Math.round(slopScore * 0.25)
  );

  return {
    findings,
    slopMetrics: {
      authorAccountAgeDays: pr.authorAccountAgeDays,
      authorPublicRepos: pr.authorPublicRepos,
      additions: pr.additions,
      deletions: pr.deletions,
      changedFiles: pr.changedFiles,
      hasTestChanges,
      slopScore,
      riskScore,
      signals,
    },
  };
}
