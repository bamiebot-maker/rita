# Rita — Open-Source Merge Airlock & Proof-of-Understanding Firewall

> **Don't ban AI. Prove the human understands the diff — and prove the diff can't backdoor your repo.**

Built for **GenHacks 2026 (AI, Agentic Systems, Cybersecurity, and Dev Tools)** to solve the 2026 open-source AI-slop & merge-security crisis highlighted by OnlyDust's \$18M post-mortem.

**Live Production App:** [https://rita-mocha.vercel.app](https://rita-mocha.vercel.app)

---

## Live Production Screencast

![Rita Live Production Walkthrough](docs/rita-live-demo.gif)

*Recorded live on [rita-mocha.vercel.app](https://rita-mocha.vercel.app): account sign-in → real GitHub PR diff forensics (`vercel/ms#314`) → 90-second Proof-of-Understanding Defense → live `RITA-PASS-...` Merge Passport minting.*

---

## What Rita Does

1. **Deterministic Trojan & AI-Slop Forensics (`server/forensics.ts`)**
   - Fetches live GitHub Pull Request diffs, files, and author metadata via `api.github.com`.
   - Scans every added line for **Trojan Source invisible Unicode Bidi overrides (CVE-2021-42574)**, obfuscated `eval`/`base64` backdoors, `child_process` shell execution, `package.json` `postinstall` poisoning, credential exfiltration, and PR prompt-injection attempts.
   - Scores reputation-farming & AI-slop signals (account age, unverified large diffs without tests, additive code dumps).

2. **90-Second Timed Proof-of-Understanding Defense (`server/defense.ts`)**
   - Extracts **3 surgical, line-specific defense questions** directly from the PR's actual diff hunks.
   - Enforces a live 90-second countdown with **paste-blocking** and **tab-switch detection**.
   - Bots and copy-paste AI-slop farmers fail and are **auto-quarantined** before pinging maintainers.

3. **SHA-256 Cryptographic Merge Passports**
   - Contributors who pass unlock a **SHA-256 Signed Merge Passport** (`VERIFIED HUMAN-UNDERSTOOD`) binding the PR head SHA, diff hash, forensic scan, and defense score — ready to copy into GitHub or download as a Markdown audit receipt.

---

## Run Locally

```bash
npm install
npm run dev
```

- Frontend UI: `http://localhost:5174`
- API Server: `http://127.0.0.1:4300`

## Verify & Test

```bash
npm test
npm run build
```
