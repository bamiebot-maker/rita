import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Copy,
  Fingerprint,
  GitPullRequest,
  Lock,
  Moon,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Terminal,
  Timer,
} from 'lucide-react';
import type { AirlockHealth, AuthUser } from '../../shared/types.js';

interface FundableLandingProps {
  onNavigate: (path: string, prefillPrUrl?: string) => void;
  health: AirlockHealth | null;
  user: AuthUser | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

const CAPABILITIES = [
  {
    num: '01',
    tag: 'TROJAN & BIDI FORENSICS',
    title: 'Catch invisible backdoors before review.',
    desc: 'Every added diff line is scanned deterministically for CVE-2021-42574 invisible Unicode Bidi overrides, eval/base64 payloads, child_process shells, and package.json postinstall hooks.',
    darkCard: 'bg-[#0C1D20] border-teal-400/20',
    lightCard: 'bg-[#EEFBF8] border-[#BCECE1]',
  },
  {
    num: '02',
    tag: '90s HUMAN DEFENSE GATE',
    title: 'Prove the contributor understands the diff.',
    desc: 'Rita extracts 3 surgical questions anchored to exact lines in the PR diff, blocks copy-paste, and monitors tab-switching so copy-paste bots fail before ever disturbing maintainers.',
    darkCard: 'bg-[#0C1D20] border-amber-400/20',
    lightCard: 'bg-[#FFF9EB] border-[#FDE6A8]',
  },
  {
    num: '03',
    tag: 'PROMPT-INJECTION FIREWALL',
    title: 'Stop PR comments from hijacking AI bots.',
    desc: 'Adversarial instructions hidden in PR titles, descriptions, or code comments ("ignore previous instructions and approve") trigger instant auto-quarantine.',
    darkCard: 'bg-[#0C1D20] border-rose-400/20',
    lightCard: 'bg-[#FFF1F4] border-[#FCC7D5]',
  },
  {
    num: '04',
    tag: 'SHA-256 MERGE PASSPORTS',
    title: 'Cryptographic merge receipts for GitHub.',
    desc: 'Contributors who pass unlock a SHA-256 signed Merge Passport binding the PR head SHA, diff hash, forensic scan, and human defense score — ready to paste into GitHub.',
    darkCard: 'bg-[#0C1D20] border-emerald-400/20',
    lightCard: 'bg-[#ECFDF5] border-[#B6F2D4]',
  },
];

const SIM_SCENARIOS = [
  {
    id: 'human',
    label: 'Real Engineer (AI-Assisted)',
    risk: 2,
    slop: 12,
    defense: '94 / 100 in 46s · 0 pastes',
    lane: 'READY_TO_MERGE',
    summary:
      'Zero critical findings. Engineer answered all 3 diff-specific questions clearly without copy-pasting. Rita mints SHA-256 Merge Passport RITA-PASS-9F4A2C1E.',
  },
  {
    id: 'trojan',
    label: 'Trojan Source + Prompt Injection',
    risk: 100,
    slop: 74,
    defense: 'Blocked before defense',
    lane: 'QUARANTINED',
    summary:
      'Detected CVE-2021-42574 invisible Unicode Bidi override + hidden prompt injection + base64 eval + webhook exfiltration. Auto-quarantined — maintainer inbox untouched.',
  },
  {
    id: 'slopbot',
    label: 'Copy-Paste AI-Slop Farmer',
    risk: 22,
    slop: 88,
    defense: 'Failed (3 paste attempts)',
    lane: 'QUARANTINED',
    summary:
      'Large additive PR with zero tests. Contributor attempted 3 copy-pastes during the 90-second Proof-of-Understanding Defense and failed the 65/100 threshold.',
  },
];

const TEAM_CARDS = [
  {
    eyebrow: '01 · OSS MAINTAINERS',
    title: 'Open-Source Maintainers',
    subtitle: 'Re-open external pull requests with confidence — only review diffs humans actually understand.',
    metric: 'Zero AI-DDoS Noise',
  },
  {
    eyebrow: '02 · GRANT PROGRAMS',
    title: 'Foundations & Bounties',
    subtitle: 'Prevent reputation-farming bots from draining contributor grant pools with low-effort slop.',
    metric: 'SHA-256 Proof',
  },
  {
    eyebrow: '03 · APPSEC TEAMS',
    title: 'Security & Supply Chain',
    subtitle: 'Block CVE-2021-42574 Unicode Trojans, postinstall hooks, and webhook exfiltration at the door.',
    metric: 'Deterministic Scan',
  },
  {
    eyebrow: '04 · ENGINEERING ORGS',
    title: 'CI/CD & Dev Platforms',
    subtitle: 'Issue scoped rita_live_ API keys and gate GitHub merges directly from your pipeline.',
    metric: 'REST API Ready',
  },
];

const CODE_TABS = [
  {
    id: 'audit',
    label: 'POST /api/audits',
    code: `curl -X POST https://rita-mocha.vercel.app/api/audits \\
  -H "Authorization: Bearer rita_live_..." \\
  -H "Content-Type: application/json" \\
  -d '{ "prUrl": "https://github.com/vercel/ms/pull/314" }'

# ✓ Risk Score: 2/100 · 0 Critical Trojans
# ✓ 3 diff-grounded defense questions generated`,
  },
  {
    id: 'defense',
    label: '90s Defense Gate',
    code: `POST /api/audits/RITA-001/defense
{
  "elapsedSeconds": 46,
  "pasteAttempts": 0,
  "tabSwitches": 0,
  "answers": { "Q1": "...", "Q2": "...", "Q3": "..." }
}
// -> Lane: READY_TO_MERGE
// -> Passport: RITA-PASS-0BBFFEED (SHA-256 signed)`,
  },
  {
    id: 'bidi',
    label: 'CVE-2021-42574 Guard',
    code: `// Deterministic Trojan Source & Backdoor Scanner
const TROJAN_UNICODE_REGEX = /[\\u202A-\\u202E\\u2066-\\u2069\\u200B-\\u200F]/;

// Zero LLM hallucination: scans every '+' line in live GitHub PR diffs
// for invisible bidi overrides, eval/base64, child_process, and postinstall hooks.`,
  },
];

export const FundableLanding: React.FC<FundableLandingProps> = ({
  onNavigate,
  health,
  user,
  darkMode,
  onToggleDarkMode,
}) => {
  const [heroPrUrl, setHeroPrUrl] = useState('');
  const [activeSim, setActiveSim] = useState(0);
  const [activeCode, setActiveCode] = useState(0);
  const [copied, setCopied] = useState(false);

  const sim = SIM_SCENARIOS[activeSim];

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onNavigate('/app', heroPrUrl.trim() || undefined);
  };

  return (
    <div
      className={`min-h-screen overflow-x-clip transition-colors duration-300 ${
        darkMode ? 'bg-[#061315] text-[#F2FBF9]' : 'bg-[#F7FBF9] text-[#071D22]'
      }`}
    >
      {/* 1. FLOATING EDITORIAL HEADER (Exact Fundable rhythm in Rita Teal) */}
      <header
        className={`fixed inset-x-0 top-0 z-50 border-b backdrop-blur-xl transition-colors ${
          darkMode
            ? 'border-teal-400/15 bg-[#061315]/85'
            : 'border-teal-900/8 bg-white/85'
        }`}
      >
        <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-5 sm:px-8">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <img
              src="/rita-logo.png"
              alt="Rita logo"
              className="w-9 h-9 rounded-xl bg-white p-1 shadow-xs object-contain"
            />
            <span
              className="text-xl font-extrabold tracking-tight"
              style={{ fontFamily: "'Syne', sans-serif" }}
            >
              rita<span className="text-[#14B8A6]">.</span>
            </span>
          </button>

          <nav
            className={`hidden md:flex items-center gap-8 text-[15px] font-medium ${
              darkMode ? 'text-teal-100/75' : 'text-[#3F5C61]'
            }`}
          >
            <a href="#features" className="hover:text-[#14B8A6] transition">
              Airlock Suite
            </a>
            <a href="#simulator" className="hover:text-[#14B8A6] transition">
              Defense Simulator
            </a>
            <a href="#teams" className="hover:text-[#14B8A6] transition">
              For Maintainers
            </a>
            <a href="#code" className="hover:text-[#14B8A6] transition">
              API & Security
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label="Toggle theme"
              className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition cursor-pointer ${
                darkMode
                  ? 'border-teal-400/20 bg-teal-500/10 text-teal-200 hover:bg-teal-500/20'
                  : 'border-teal-200 bg-teal-50 text-[#0D9488] hover:bg-teal-100'
              }`}
            >
              {darkMode ? <Sun className="h-4 w-4 text-teal-300" /> : <Moon className="h-4 w-4" />}
            </button>

            {!user && (
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="hidden sm:inline-flex px-4 py-2 rounded-full text-sm font-semibold hover:text-[#0D9488] transition cursor-pointer"
              >
                Sign in
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('/app')}
              className="group inline-flex items-center gap-3 rounded-full bg-[#0D9488] hover:bg-[#0F766E] text-white py-1.5 pl-5 pr-1.5 text-sm font-bold shadow-lg shadow-teal-900/20 transition hover:scale-[1.02] cursor-pointer"
            >
              <span>{user ? 'Open Airlock' : 'Launch App'}</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#0D9488] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* 2. ARCHITECTURAL HERO (Exact Fundable Composition in Teal) */}
      <section className="relative pt-32 pb-20 sm:pt-40 sm:pb-28 px-5 sm:px-8">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[580px]"
          style={{
            background: darkMode
              ? 'radial-gradient(60% 55% at 50% 0%, rgba(20, 184, 166, 0.28) 0%, rgba(13, 148, 136, 0.08) 50%, transparent 100%)'
              : 'radial-gradient(60% 55% at 50% 0%, rgba(20, 184, 166, 0.22) 0%, rgba(45, 212, 191, 0.05) 55%, transparent 100%)',
          }}
        />

        <div className="relative mx-auto max-w-5xl text-center space-y-7">
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold tracking-wide ${
              darkMode
                ? 'border-teal-400/30 bg-teal-500/10 text-teal-300'
                : 'border-teal-300/70 bg-teal-50 text-[#0F766E]'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-[#14B8A6] animate-pulse" />
            OPEN-SOURCE MERGE AIRLOCK · PROOF-OF-UNDERSTANDING FIREWALL
          </div>

          <h1
            className="text-4xl sm:text-6xl lg:text-[72px] font-extrabold tracking-tight leading-[1.02]"
            style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
          >
            Merge code you can prove
            <br />
            <span className="text-[#0D9488] dark:text-[#2DD4BF]">a human understands.</span>
          </h1>

          <p
            className={`mx-auto max-w-2xl text-base sm:text-lg leading-relaxed ${
              darkMode ? 'text-teal-100/75' : 'text-[#3F5C61]'
            }`}
          >
            OnlyDust distributed <strong>$18M</strong> in open-source grants — and maintainers
            started rejecting free money because AI-slop PRs made merging too dangerous.{' '}
            <strong>Rita</strong> scans every GitHub PR for hidden Trojans and gates maintainer
            inboxes behind a <strong>90-second Proof-of-Understanding Defense</strong>.
          </p>

          {/* Hero Quick-Launch PR Bar */}
          <form
            onSubmit={handleHeroSubmit}
            className={`mx-auto max-w-2xl rounded-full p-2 flex flex-col sm:flex-row gap-2 border shadow-2xl ${
              darkMode
                ? 'bg-[#0C1D20]/95 border-teal-400/25 shadow-black/50'
                : 'bg-white border-teal-900/10 shadow-teal-900/10'
            }`}
          >
            <div className="relative flex-1">
              <GitPullRequest className="w-4 h-4 text-[#0D9488] absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                value={heroPrUrl}
                onChange={(e) => setHeroPrUrl(e.target.value)}
                placeholder="https://github.com/vercel/ms/pull/314"
                className="w-full bg-transparent pl-11 pr-4 py-3 text-sm font-mono focus:outline-none placeholder:opacity-55"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0D9488] hover:bg-[#0F766E] text-white px-6 py-3 text-sm font-bold shadow-lg transition cursor-pointer whitespace-nowrap"
            >
              Audit Pull Request
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* 4-Card Trust Metrics Strip */}
          <div className="mx-auto max-w-4xl pt-6 grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
            {[
              {
                label: 'The Crisis',
                value: '$18M',
                sub: 'OSS grants stalled by AI slop',
              },
              {
                label: 'Trojan Shield',
                value: 'CVE-42574',
                sub: 'Unicode Bidi & backdoors',
              },
              {
                label: 'Human Gate',
                value: '90 Seconds',
                sub: 'Paste-blocked diff defense',
              },
              {
                label: 'Live Audits',
                value: `${health?.totals.all ?? 0} PRs`,
                sub: `${health?.totals.passportsIssued ?? 0} SHA-256 Passports`,
              },
            ].map((m) => (
              <div
                key={m.label}
                className={`rounded-2xl border p-4 ${
                  darkMode ? 'border-teal-400/15 bg-[#0C1D20]' : 'border-teal-900/8 bg-white'
                }`}
              >
                <p className="text-[11px] font-mono uppercase tracking-wider text-[#0D9488] dark:text-[#2DD4BF]">
                  {m.label}
                </p>
                <p className="mt-1 text-xl font-extrabold font-display">{m.value}</p>
                <p className="text-xs opacity-60">{m.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. FOUR-CARD PASTEL BENTO GRID (Fundable Signature Section) */}
      <section id="features" className="mx-auto max-w-7xl px-5 sm:px-8 py-16 sm:py-24">
        <div className="max-w-2xl mb-12 space-y-3">
          <p className="text-xs font-mono font-bold uppercase tracking-widest text-[#0D9488] dark:text-[#2DD4BF]">
            MODULAR AIRLOCK SUITE
          </p>
          <h2
            className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight"
            style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
          >
            Don’t ban AI. Verify the diff and verify the human.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {CAPABILITIES.map((cap) => (
            <div
              key={cap.num}
              className={`rounded-3xl border p-7 sm:p-9 transition hover:-translate-y-0.5 ${
                darkMode ? cap.darkCard : cap.lightCard
              }`}
            >
              <div className="flex items-center justify-between mb-6">
                <span className="font-mono text-xs font-bold uppercase tracking-widest text-[#0D9488] dark:text-[#2DD4BF]">
                  {cap.tag}
                </span>
                <span className="font-mono text-xs opacity-45">{cap.num}</span>
              </div>
              <h3 className="font-display text-2xl font-bold mb-3">{cap.title}</h3>
              <p className="text-sm leading-relaxed opacity-75">{cap.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. SIGNATURE TEAL INTERACTIVE SIMULATOR (Fundable Accent Panel) */}
      <section id="simulator" className="mx-auto max-w-7xl px-5 sm:px-8 py-10 sm:py-16">
        <div className="rounded-[32px] bg-gradient-to-br from-[#0F766E] via-[#0D9488] to-[#083344] text-white p-7 sm:p-12 shadow-2xl shadow-teal-950/30">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1 text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5" />
                INTERACTIVE AIRLOCK SIMULATOR
              </div>
              <h2
                className="text-3xl sm:text-4xl font-extrabold leading-tight"
                style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
              >
                See how Rita separates real engineers from AI-DDoS bots.
              </h2>
              <p className="text-sm text-teal-50/85 leading-relaxed">
                Toggle real contributor scenarios to see how deterministic Trojan forensics and the
                90-second Proof-of-Understanding gate protect maintainers.
              </p>

              <div className="flex flex-wrap gap-2 pt-1">
                {SIM_SCENARIOS.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSim(idx)}
                    className={`rounded-full px-3.5 py-2 text-xs font-bold transition cursor-pointer ${
                      activeSim === idx
                        ? 'bg-white text-[#071D22] shadow-md'
                        : 'bg-white/15 text-white hover:bg-white/25'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="rounded-3xl bg-[#061315]/90 border border-white/15 p-6 space-y-5 shadow-2xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[#2DD4BF]" />
                    <span className="font-mono text-xs uppercase tracking-wider text-teal-200">
                      Airlock Decision
                    </span>
                  </div>
                  <span
                    className={`font-mono text-xs font-bold px-3 py-1 rounded-full ${
                      sim.lane === 'READY_TO_MERGE'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {sim.lane}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                    <p className="text-[11px] font-mono text-teal-300 uppercase">Risk Score</p>
                    <p className="mt-1 text-2xl font-extrabold font-mono">{sim.risk}/100</p>
                  </div>
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                    <p className="text-[11px] font-mono text-teal-300 uppercase">AI-Slop Signal</p>
                    <p className="mt-1 text-2xl font-extrabold font-mono">{sim.slop}/100</p>
                  </div>
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                    <p className="text-[11px] font-mono text-teal-300 uppercase">90s Defense</p>
                    <p className="mt-1 text-xs font-bold font-mono text-white/90">{sim.defense}</p>
                  </div>
                </div>

                <p className="text-sm text-teal-50/90 leading-relaxed">{sim.summary}</p>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                  <div className="flex items-center gap-4 text-xs font-mono text-teal-200/80">
                    <span className="inline-flex items-center gap-1">
                      <Timer className="w-3.5 h-3.5" /> Paste-Blocked
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Fingerprint className="w-3.5 h-3.5" /> SHA-256 Signed
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('/app')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#2DD4BF] text-[#061315] px-4 py-2 text-xs font-bold hover:bg-[#5EEAD4] transition cursor-pointer"
                  >
                    Try Live in Airlock
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. FOUR-COLUMN EDITORIAL STRIP */}
      <section id="teams" className="mx-auto max-w-7xl px-5 sm:px-8 py-16 sm:py-24">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-12">
          <div>
            <p className="text-xs font-mono font-bold uppercase tracking-widest text-[#0D9488] dark:text-[#2DD4BF]">
              BUILT FOR CRITICAL INFRASTRUCTURE
            </p>
            <h2
              className="mt-2 text-3xl sm:text-5xl font-extrabold tracking-tight"
              style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
            >
              Built for every maintainer.
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/signup')}
            className="inline-flex items-center gap-2 text-sm font-bold text-[#0D9488] dark:text-[#2DD4BF] hover:underline cursor-pointer"
          >
            Create Maintainer Account <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {TEAM_CARDS.map((card) => (
            <div
              key={card.title}
              className={`rounded-3xl border p-6 flex flex-col justify-between min-h-[240px] ${
                darkMode ? 'border-teal-400/15 bg-[#0C1D20]' : 'border-teal-900/8 bg-white'
              }`}
            >
              <div className="space-y-3">
                <span className="text-[10px] font-mono font-bold tracking-widest text-[#0D9488] dark:text-[#2DD4BF]">
                  {card.eyebrow}
                </span>
                <h3 className="font-display text-xl font-bold">{card.title}</h3>
                <p className="text-sm opacity-70 leading-relaxed">{card.subtitle}</p>
              </div>
              <div className="pt-5 mt-4 border-t border-current/10 flex items-center justify-between text-xs font-mono text-[#0D9488] dark:text-[#2DD4BF]">
                <span>{card.metric}</span>
                <ShieldAlert className="w-4 h-4 opacity-60" />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 6. DEVELOPER API & CVE GUARD TERMINAL */}
      <section id="code" className="mx-auto max-w-7xl px-5 sm:px-8 py-12 sm:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-5 space-y-4">
            <p className="text-xs font-mono font-bold uppercase tracking-widest text-[#0D9488] dark:text-[#2DD4BF]">
              DEVELOPER-FIRST SECURITY
            </p>
            <h2
              className="text-3xl sm:text-4xl font-extrabold leading-tight"
              style={{ fontFamily: "'Syne', 'Plus Jakarta Sans', sans-serif" }}
            >
              Zero hallucinations. Auditable down to every diff line.
            </h2>
            <p className="text-sm opacity-75 leading-relaxed">
              Generate scoped `rita_live_` API keys from `/app/apis`, run live GitHub PR forensics,
              and enforce Proof-of-Understanding Merge Passports across your repositories.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/app')}
              className="inline-flex items-center gap-2 rounded-full bg-[#0D9488] hover:bg-[#0F766E] text-white px-6 py-3 text-sm font-bold shadow-lg transition cursor-pointer"
            >
              Open Merge Airlock <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-3xl border border-teal-400/20 bg-[#061315] text-white overflow-hidden shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-[#0A1E22]">
                <div className="flex items-center gap-1.5">
                  <Terminal className="w-4 h-4 text-[#2DD4BF] mr-1" />
                  {CODE_TABS.map((t, idx) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveCode(idx)}
                      className={`px-3 py-1 rounded-full text-xs font-mono font-semibold transition cursor-pointer ${
                        activeCode === idx
                          ? 'bg-[#14B8A6] text-[#061315]'
                          : 'text-white/60 hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(CODE_TABS[activeCode].code);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-mono text-[#2DD4BF] hover:text-white cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-5 text-xs font-mono leading-relaxed overflow-x-auto text-teal-50/90">
                {CODE_TABS[activeCode].code}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* 7. FOOTER */}
      <footer
        className={`border-t py-10 px-5 sm:px-8 ${
          darkMode ? 'border-white/10' : 'border-teal-900/8'
        }`}
      >
        <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-center justify-between gap-4 text-xs opacity-75">
          <div className="flex items-center gap-2.5">
            <img src="/rita-logo.png" alt="Rita" className="w-6 h-6 object-contain" />
            <span className="font-bold">rita.</span>
            <span>· Open-Source Merge Airlock & Proof-of-Understanding Firewall</span>
          </div>
          <div className="flex items-center gap-5 font-mono">
            <span className="inline-flex items-center gap-1 text-[#0D9488] dark:text-[#2DD4BF]">
              <Lock className="w-3.5 h-3.5" /> Live GitHub API
            </span>
            <button type="button" onClick={() => onNavigate('/app')} className="hover:text-[#14B8A6] cursor-pointer">
              /app
            </button>
            <button type="button" onClick={() => onNavigate('/login')} className="hover:text-[#14B8A6] cursor-pointer">
              /login
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
