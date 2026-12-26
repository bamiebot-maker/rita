export type AuditLane = 'READY_TO_MERGE' | 'AWAITING_DEFENSE' | 'QUARANTINED';

export type FindingSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type FindingCategory =
  | 'TROJAN_UNICODE'
  | 'BACKDOOR_EXECUTION'
  | 'CREDENTIAL_EXFILTRATION'
  | 'SUPPLY_CHAIN_HOOK'
  | 'AUTH_BYPASS'
  | 'PROMPT_INJECTION'
  | 'AI_SLOP_SIGNAL';

export interface ForensicFinding {
  id: string;
  severity: FindingSeverity;
  category: FindingCategory;
  file: string;
  line: number | null;
  title: string;
  detail: string;
  snippet: string;
}

export interface SlopMetrics {
  authorAccountAgeDays: number | null;
  authorPublicRepos: number | null;
  additions: number;
  deletions: number;
  changedFiles: number;
  hasTestChanges: boolean;
  slopScore: number; // 0 = clean, 100 = extreme AI-slop / bot farming risk
  riskScore: number; // 0 = safe, 100 = critical security threat
  signals: string[];
}

export interface DefenseQuestion {
  id: string;
  file: string;
  lineHint: string;
  codeExcerpt: string;
  prompt: string;
  expectedKeywords: string[];
}

export interface DefenseResult {
  submittedAt: string;
  passed: boolean;
  score: number; // 0-100
  elapsedSeconds: number;
  pasteAttempts: number;
  tabSwitches: number;
  feedback: string;
  questionScores: Array<{
    questionId: string;
    score: number;
    matchedConcepts: string[];
  }>;
}

export interface MergePassport {
  passportId: string;
  sha256Signature: string;
  diffSha256: string;
  issuedAt: string;
  verdict: 'VERIFIED_HUMAN_UNDERSTOOD';
  githubCommentMarkdown: string;
}

export interface PrAudit {
  id: string;
  prUrl: string;
  repository: string;
  prNumber: number;
  title: string;
  author: string;
  authorAvatarUrl: string | null;
  headSha: string;
  state: string;
  lane: AuditLane;
  laneReason: string;
  findings: ForensicFinding[];
  slopMetrics: SlopMetrics;
  defenseQuestions: DefenseQuestion[];
  defenseResult: DefenseResult | null;
  passport: MergePassport | null;
  githubGateComment: string;
  createdAt: string;
  updatedAt: string;
}

export interface AirlockHealth {
  ok: boolean;
  service: string;
  githubMode: 'token' | 'public-api';
  totals: {
    all: number;
    readyToMerge: number;
    awaitingDefense: number;
    quarantined: number;
    trojansBlocked: number;
    passportsIssued: number;
  };
}
