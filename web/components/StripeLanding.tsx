import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Fingerprint,
  GitPullRequest,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Timer,
} from 'lucide-react';
import type { AirlockHealth } from '../../shared/types.js';

interface StripeLandingProps {
  onOpenAirlock: (prefillPrUrl?: string) => void;
  health: AirlockHealth | null;
}

const CODE_SNIPPETS = [
  {
    id: 'audit',
    label: 'POST /api/audits',
    code: `curl -X POST https://rita-airlock.vercel.app/api/audits \\
  -H "Content-Type: application/json" \\
  -d '{ "prUrl": "https://github.com/vercel/ms/pull/184" }'

# Response:
# {
#   "id": "RITA-001",
#   "lane": "AWAITING_DEFENSE",
#   "slopMetrics": { "riskScore": 4, "slopScore": 12 },
#   "findings": [],
#   "defenseQuestions": [ "Q1 (src/index.ts:L18)", "Q2", "Q3" ]
# }`,
  },
  {
    id: 'defense',
    label: 'Proof-of-Understanding',
    code: `// Contributor completes 90-second timed defense (paste & tab-switch monitored)
POST /api/audits/RITA-001/defense
{
  "elapsedSeconds": 48,
  "pasteAttempts": 0,
  "tabSwitches": 0,
  "answers": { "Q1": "...", "Q2": "...", "Q3": "..." }
}

// -> Lane transitions to READY_TO_MERGE
// -> Issues SHA-256 Merge Passport: RITA-PASS-9F4A2C1E`,
  },
  {
    id: 'trojan',
    label: 'CVE-2021-42574 Guard',
    code: `// Deterministic Trojan Source & Prompt-Injection Scanner
const TROJAN_UNICODE_REGEX = /[\\u202A-\\u202E\\u2066-\\u2069\\u200B-\\u200F]/;

// Scans every added diff line for:
// • Invisible Unicode Bidi overrides (CVE-2021-42574)
// • eval() / new Function() / base64 payloads / child_process
// • package.json postinstall hooks & webhook exfiltration
// • PR description prompt-injection attempts`,
  },
];

export const StripeLanding: React.FC<StripeLandingProps> = ({ onOpenAirlock, health }) => {
  const [heroPrUrl, setHeroPrUrl] = useState('');
  const [activeCode, setActiveCode] = useState(0);
  const [copied, setCopied] = useState(false);

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onOpenAirlock(heroPrUrl.trim() || undefined);
  };

  return (
    <div className="min-h-screen bg-white text-[#0A2540]">
      {/* HERO WRAPPER WITH STRIPE DIAGONAL MESH */}
      <div className="relative overflow-hidden pb-20 sm:pb-28">
        <div className="stripe-mesh-bg absolute inset-x-0 top-0 h-[560px] sm:h-[620px] pointer-events-none" />

        {/* STRIPE NAVBAR */}
        <header className="relative z-20 mx-auto max-w-6xl px-5 sm:px-8 h-20 flex items-center justify-between">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-2.5 cursor-pointer"
          >
            <img
              src="/rita-logo.png"
              alt="Rita logo"
              className="w-9 h-9 rounded-xl bg-white p-1 shadow-md object-contain"
            />
            <span className="font-display font-extrabold text-xl tracking-tight text-white">
              rita
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-8 text-sm font-semibold text-white/90">
            <a href="#crisis" className="hover:text-white transition">
              Why Rita
            </a>
            <a href="#platform" className="hover:text-white transition">
              Airlock Suite
            </a>
            <a href="#developers" className="hover:text-white transition">
              Developers
            </a>
          </nav>

          <button
            type="button"
            onClick={() => onOpenAirlock()}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur-md text-white px-4 py-2 text-sm font-semibold transition cursor-pointer"
          >
            Open Airlock
            <ChevronRight className="w-4 h-4" />
          </button>
        </header>

        {/* STRIPE 2-COLUMN HERO */}
        <div className="relative z-10 mx-auto max-w-6xl px-5 sm:px-8 pt-10 sm:pt-14 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Left Copy Column */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#0A2540]/85 text-teal-300 px-3.5 py-1 text-xs font-semibold backdrop-blur-md">
              <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse" />
              Open-Source Merge Airlock · Proof-of-Understanding Firewall
            </div>

            <h1 className="font-display text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.04] text-[#0A2540] drop-shadow-[0_1px_18px_rgba(255,255,255,0.45)]">
              Merge code you can prove a human understands.
            </h1>

            <p className="text-base sm:text-lg text-[#0A2540]/85 max-w-xl leading-relaxed font-medium bg-white/75 backdrop-blur-md rounded-2xl p-4 border border-white/60">
              AI scaled open-source PR volume 10× — and maintainers started rejecting external
              contributions out of security fear. <strong>Rita</strong> scans every GitHub PR for
              hidden Trojans and enforces a <strong>90-second Proof-of-Understanding Defense</strong>{' '}
              before it ever pings a maintainer.
            </p>

            {/* Stripe-Style Inline Action Bar */}
            <form
              onSubmit={handleHeroSubmit}
              className="max-w-xl rounded-full bg-white p-1.5 pl-4 flex flex-col sm:flex-row gap-2 stripe-card-shadow border border-[#E6EBF1]"
            >
              <div className="relative flex-1 flex items-center">
                <GitPullRequest className="w-4 h-4 text-[#0D9488] shrink-0 mr-2.5" />
                <input
                  type="url"
                  value={heroPrUrl}
                  onChange={(e) => setHeroPrUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo/pull/123"
                  className="w-full py-2 text-sm font-mono text-[#0A2540] focus:outline-none placeholder:text-[#697386]"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#0A2540] hover:bg-[#0D9488] text-white px-5 py-2.5 text-sm font-semibold transition cursor-pointer whitespace-nowrap"
              >
                Audit PR
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>

          {/* Right Layered Floating Stripe Card Stack */}
          <div className="lg:col-span-5">
            <div className="bg-white rounded-2xl p-6 stripe-card-shadow border border-[#E6EBF1] space-y-5">
              <div className="flex items-center justify-between border-b border-[#E6EBF1] pb-4">
                <div className="flex items-center gap-2.5">
                  <img src="/rita-logo.png" alt="Rita" className="w-8 h-8 object-contain" />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-[#0D9488]">
                      Rita Merge Passport
                    </p>
                    <p className="text-xs font-mono text-[#697386]">RITA-PASS-9F4A2C1E</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  READY TO MERGE
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-[#F6F9FC] p-3.5 border border-[#E6EBF1]">
                  <p className="text-[11px] font-semibold text-[#697386]">Trojan & Bidi Scan</p>
                  <p className="mt-1 text-xl font-extrabold text-[#0A2540]">0 Critical</p>
                  <p className="text-[11px] text-[#0D9488] font-medium">CVE-2021-42574 clean</p>
                </div>
                <div className="rounded-xl bg-[#F6F9FC] p-3.5 border border-[#E6EBF1]">
                  <p className="text-[11px] font-semibold text-[#697386]">Human Defense</p>
                  <p className="mt-1 text-xl font-extrabold text-[#0A2540]">92 / 100</p>
                  <p className="text-[11px] text-[#0D9488] font-medium">48s · 0 paste attempts</p>
                </div>
              </div>

              <div className="rounded-xl bg-[#0A2540] text-white p-4 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono text-teal-300">
                  <span>DIFF SHA-256 SIGNATURE</span>
                  <span>VERIFIED</span>
                </div>
                <p className="font-mono text-xs text-white/80 truncate">
                  e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
                </p>
              </div>

              <button
                type="button"
                onClick={() => onOpenAirlock()}
                className="w-full py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-sm font-semibold transition cursor-pointer"
              >
                Try Live on Any Public GitHub PR →
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ONLYDUST REAL-WORLD PROBLEM STRIP */}
      <section id="crisis" className="border-y border-[#E6EBF1] bg-[#F6F9FC] py-14 px-5 sm:px-8">
        <div className="mx-auto max-w-6xl grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-4 space-y-2">
            <p className="text-xs font-bold uppercase tracking-widest text-[#0D9488]">
              THE 2026 OPEN-SOURCE CRISIS
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold">
              The bottleneck moved from funding to merge security.
            </h2>
          </div>
          <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              {
                stat: '$18M',
                label: 'Distributed in OSS grants before maintainers started rejecting external PRs.',
              },
              {
                stat: '10×',
                label: 'Surge in AI-generated PRs and Trojan reputation-farming bots.',
              },
              {
                stat: '90 sec',
                label: 'Time a real engineer needs in Rita to prove they understand their own diff.',
              },
            ].map((item) => (
              <div
                key={item.stat}
                className="rounded-xl bg-white p-5 border border-[#E6EBF1] shadow-xs"
              >
                <p className="font-display text-3xl font-extrabold text-[#0D9488]">{item.stat}</p>
                <p className="mt-2 text-xs text-[#425466] leading-relaxed">{item.label}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* MODULAR SUITE (Stripe 3-Pillar Section) */}
      <section id="platform" className="py-20 sm:py-24 px-5 sm:px-8">
        <div className="mx-auto max-w-6xl space-y-12">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-[#0D9488]">
              MODULAR AIRLOCK SUITE
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold">
              Don’t ban AI. Verify the diff and verify the human.
            </h2>
            <p className="text-sm sm:text-base text-[#425466] leading-relaxed">
              Generic AI code reviewers get prompt-injected and hallucinate. AI-text detectors false-positive
              good engineers. Rita enforces deterministic security plus live human accountability.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                icon: ShieldAlert,
                title: 'Deterministic Trojan Forensics',
                desc: 'Scans every added line for CVE-2021-42574 invisible Unicode bidi attacks, eval/base64 backdoors, package.json postinstall poisoning, credential exfiltration, and PR prompt injection.',
              },
              {
                icon: Timer,
                title: '90s Proof-of-Understanding Gate',
                desc: 'Extracts 3 surgical questions anchored to the exact changed files and line hunks. Monitors copy-paste and tab-switching so copy-paste bots fail before ever disturbing maintainers.',
              },
              {
                icon: Fingerprint,
                title: 'SHA-256 Signed Merge Passports',
                desc: 'Engineers who pass unlock a cryptographic Merge Passport binding the PR head SHA, diff hash, forensic scan, and defense score — ready to paste directly onto GitHub.',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  className="rounded-2xl bg-white p-7 border border-[#E6EBF1] stripe-card-shadow space-y-4"
                >
                  <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-200/70 text-[#0D9488] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-xl font-bold">{card.title}</h3>
                  <p className="text-sm text-[#425466] leading-relaxed">{card.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* STRIPE DEEP NAVY DEVELOPER SECTION (#0A2540) */}
      <section
        id="developers"
        className="stripe-slant-top bg-[#0A2540] text-white pt-28 pb-24 px-5 sm:px-8"
      >
        <div className="mx-auto max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-5 space-y-5">
            <p className="text-xs font-bold uppercase tracking-widest text-teal-300">
              DESIGNED FOR MAINTAINERS
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold leading-tight">
              The world’s most rigorous PR airlock API.
            </h2>
            <p className="text-sm text-[#ADBDCC] leading-relaxed">
              Connect any public GitHub Pull Request in one click. Every audit runs live against
              GitHub’s REST API with zero mocks and stores verifiable receipts in SQLite.
            </p>
            <div className="grid grid-cols-2 gap-4 pt-2">
              <div className="border-l-2 border-teal-400 pl-3">
                <p className="font-display text-2xl font-extrabold">
                  {health?.totals.all ?? 0}
                </p>
                <p className="text-xs text-[#ADBDCC]">PRs Audited Live</p>
              </div>
              <div className="border-l-2 border-teal-400 pl-3">
                <p className="font-display text-2xl font-extrabold">
                  {health?.totals.passportsIssued ?? 0}
                </p>
                <p className="text-xs text-[#ADBDCC]">Passports Issued</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenAirlock()}
              className="inline-flex items-center gap-2 rounded-full bg-[#14B8A6] hover:bg-[#2DD4BF] text-[#0A2540] px-5 py-2.5 text-sm font-bold transition cursor-pointer"
            >
              Launch Merge Airlock
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-2xl bg-[#06182C] border border-white/10 overflow-hidden shadow-2xl">
              <div className="px-4 py-3 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 bg-[#081F38]">
                <div className="flex items-center gap-1.5">
                  <Terminal className="w-4 h-4 text-teal-400 mr-1" />
                  {CODE_SNIPPETS.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveCode(idx)}
                      className={`px-3 py-1 rounded-full text-xs font-mono transition cursor-pointer ${
                        activeCode === idx
                          ? 'bg-teal-500 text-[#0A2540] font-bold'
                          : 'text-[#ADBDCC] hover:text-white'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(CODE_SNIPPETS[activeCode].code);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-mono text-teal-300 hover:text-white cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-5 text-xs font-mono text-[#E2E8F0] leading-relaxed overflow-x-auto">
                {CODE_SNIPPETS[activeCode].code}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="bg-white border-t border-[#E6EBF1] py-10 px-5 sm:px-8">
        <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#697386]">
          <div className="flex items-center gap-2.5">
            <img src="/rita-logo.png" alt="Rita" className="w-6 h-6 object-contain" />
            <span className="font-bold text-[#0A2540]">rita</span>
            <span>· Open-Source Merge Airlock & Proof-of-Understanding Firewall</span>
          </div>
          <div className="flex items-center gap-5 font-medium">
            <span className="inline-flex items-center gap-1 text-[#0D9488]">
              <Lock className="w-3.5 h-3.5" /> Zero-Mock Live GitHub API
            </span>
            <button
              type="button"
              onClick={() => onOpenAirlock()}
              className="text-[#0A2540] font-semibold hover:text-[#0D9488] cursor-pointer"
            >
              Open Airlock →
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
