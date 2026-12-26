import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Box,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Fingerprint,
  Folder,
  GitPullRequest,
  Home,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AirlockHealth,
  ApiKeyRecord,
  AuditLane,
  AuthUser,
  PrAudit,
} from '../../shared/types.js';

interface SlothWorkspaceProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  user: AuthUser | null;
  onUserChange: (user: AuthUser | null) => void;
  health: AirlockHealth | null;
  audits: PrAudit[];
  setAudits: React.Dispatch<React.SetStateAction<PrAudit[]>>;
  onRefresh: () => Promise<void>;
  initialPrUrl?: string;
}

interface LinkedRepo {
  id: number;
  fullName: string;
  owner: string;
  name: string;
  private: boolean;
}

interface LinkedPr {
  number: number;
  title: string;
  state: string;
  author: string;
  htmlUrl: string;
}

function LaneBadge({ lane }: { lane: AuditLane }) {
  if (lane === 'READY_TO_MERGE') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-bold">
        <CheckCircle2 className="w-3 h-3" />
        Ready to Merge
      </span>
    );
  }
  if (lane === 'QUARANTINED') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold">
        <ShieldOff className="w-3 h-3" />
        Quarantined
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-0.5 text-[11px] font-bold">
      <Clock className="w-3 h-3" />
      Awaiting Defense
    </span>
  );
}

export const SlothWorkspace: React.FC<SlothWorkspaceProps> = ({
  currentPath,
  onNavigate,
  user,
  onUserChange,
  health,
  audits,
  setAudits,
  onRefresh,
  initialPrUrl,
}) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [search, setSearch] = useState('');

  // Active section from URL path (`/app`, `/app/pulls`, `/app/pulls/:id`, `/app/security`, `/app/passports`, `/app/apis`, `/app/settings`)
  const routeInfo = useMemo(() => {
    const clean = currentPath.replace(/\/+$/, '') || '/app';
    if (clean.startsWith('/app/pulls/')) {
      return { page: 'pulls' as const, auditId: clean.slice('/app/pulls/'.length) };
    }
    if (clean === '/app/pulls') return { page: 'pulls' as const, auditId: null };
    if (clean === '/app/security') return { page: 'security' as const, auditId: null };
    if (clean === '/app/passports') return { page: 'passports' as const, auditId: null };
    if (clean === '/app/apis') return { page: 'apis' as const, auditId: null };
    if (clean === '/app/settings') return { page: 'settings' as const, auditId: null };
    return { page: 'home' as const, auditId: null };
  }, [currentPath]);

  const [selectedId, setSelectedId] = useState<string | null>(
    routeInfo.auditId || audits[0]?.id || null
  );

  useEffect(() => {
    if (routeInfo.auditId) setSelectedId(routeInfo.auditId);
    else if (!selectedId && audits.length > 0) setSelectedId(audits[0].id);
  }, [routeInfo.auditId, audits, selectedId]);

  // PR Scan form + Linked GitHub Repo/PR Picker
  const [prUrl, setPrUrl] = useState(initialPrUrl || '');
  const [linkedRepos, setLinkedRepos] = useState<LinkedRepo[]>([]);
  const [loadingRepos, setLoadingRepos] = useState(false);
  const [selectedRepo, setSelectedRepo] = useState('');
  const [repoPulls, setRepoPulls] = useState<LinkedPr[]>([]);
  const [loadingPulls, setLoadingPulls] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedSha, setCopiedSha] = useState(false);
  const [copiedComment, setCopiedComment] = useState(false);

  // Load user's real GitHub repositories on mount
  useEffect(() => {
    if (!user) return;
    setLoadingRepos(true);
    fetch('/api/github/repos', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.repos) {
          const repos = data.repos as LinkedRepo[];
          setLinkedRepos(repos);
          if (repos.length > 0) setSelectedRepo(repos[0].fullName);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingRepos(false));
  }, [user]);

  // Load real Pull Requests whenever selected repository changes
  useEffect(() => {
    if (!selectedRepo || !selectedRepo.includes('/')) {
      setRepoPulls([]);
      return;
    }
    const [owner, repo] = selectedRepo.split('/');
    setLoadingPulls(true);
    fetch(`/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls`, {
      credentials: 'include',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const pulls = (data?.pulls as LinkedPr[] | undefined) || [];
        setRepoPulls(pulls);
        if (pulls.length > 0) {
          setPrUrl(pulls[0].htmlUrl);
        }
      })
      .catch(() => setRepoPulls([]))
      .finally(() => setLoadingPulls(false));
  }, [selectedRepo]);

  // 90s Proof-of-Understanding Defense state
  const [defenseActive, setDefenseActive] = useState(false);
  const [defenseStartedAt, setDefenseStartedAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(90);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [pasteAttempts, setPasteAttempts] = useState(0);
  const [tabSwitches, setTabSwitches] = useState(0);
  const [submittingDefense, setSubmittingDefense] = useState(false);

  // API Keys state (`/app/apis`)
  const [apiKeys, setApiKeys] = useState<ApiKeyRecord[]>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [keyBusy, setKeyBusy] = useState(false);

  // Settings state (`/app/settings`)
  const [setName, setSetName] = useState(user?.name || '');
  const [setHandle, setSetHandle] = useState(user?.githubHandle || '');
  const [setThreshold, setSetThreshold] = useState(user?.defenseThreshold ?? 65);
  const [settingsSaved, setSettingsSaved] = useState(false);

  useEffect(() => {
    setSetName(user?.name || '');
    setSetHandle(user?.githubHandle || '');
    setSetThreshold(user?.defenseThreshold ?? 65);
  }, [user]);

  useEffect(() => {
    if (routeInfo.page === 'apis' && user) {
      fetch('/api/keys', { credentials: 'include' })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.keys) setApiKeys(d.keys as ApiKeyRecord[]);
        })
        .catch(() => {});
    }
  }, [routeInfo.page, user]);

  useEffect(() => {
    if (!defenseActive || !defenseStartedAt) return;
    const t = setInterval(() => {
      const elapsed = Math.floor((Date.now() - defenseStartedAt) / 1000);
      setSecondsLeft(Math.max(0, 90 - elapsed));
    }, 500);
    const onVis = () => {
      if (document.hidden) setTabSwitches((v) => v + 1);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [defenseActive, defenseStartedAt]);

  const selectedAudit = useMemo(
    () => audits.find((a) => a.id === selectedId) || audits[0] || null,
    [audits, selectedId]
  );

  const filteredAudits = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return audits;
    return audits.filter(
      (a) =>
        a.id.toLowerCase().includes(q) ||
        a.repository.toLowerCase().includes(q) ||
        a.title.toLowerCase().includes(q) ||
        a.lane.toLowerCase().includes(q)
    );
  }, [audits, search]);

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!prUrl.trim()) {
      setError('Paste a public GitHub Pull Request URL to run forensic airlock checks.');
      return;
    }
    setScanning(true);
    try {
      const res = await fetch('/api/audits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          prUrl: prUrl.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Audit failed');
        return;
      }
      const created = data as PrAudit;
      setAudits((prev) => [created, ...prev.filter((a) => a.id !== created.id)]);
      setSelectedId(created.id);
      setDefenseActive(false);
      onNavigate(`/app/pulls/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setScanning(false);
    }
  };

  const startDefense = () => {
    setAnswers({});
    setPasteAttempts(0);
    setTabSwitches(0);
    setSecondsLeft(90);
    setDefenseStartedAt(Date.now());
    setDefenseActive(true);
  };

  const handleDefenseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAudit || !defenseStartedAt) return;
    setSubmittingDefense(true);
    setError(null);
    try {
      const elapsedSeconds = Math.max(1, Math.round((Date.now() - defenseStartedAt) / 1000));
      const res = await fetch(`/api/audits/${encodeURIComponent(selectedAudit.id)}/defense`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ answers, elapsedSeconds, pasteAttempts, tabSwitches }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Defense submission failed');
        return;
      }
      const updated = data as PrAudit;
      setAudits((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setDefenseActive(false);
      void onRefresh();
    } finally {
      setSubmittingDefense(false);
    }
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;
    setKeyBusy(true);
    try {
      const res = await fetch('/api/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name: newKeyName.trim() }),
      });
      const data = await res.json();
      if (res.ok) {
        setApiKeys((prev) => [data.key as ApiKeyRecord, ...prev]);
        setRevealedSecret(data.secretOnce as string);
        setNewKeyName('');
      }
    } finally {
      setKeyBusy(false);
    }
  };

  const handleDeleteApiKey = async (id: string) => {
    const res = await fetch(`/api/keys/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (res.ok) setApiKeys((prev) => prev.filter((k) => k.id !== id));
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({
        name: setName,
        githubHandle: setHandle || null,
        defenseThreshold: setThreshold,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      onUserChange(data.user as AuthUser);
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 2000);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    onUserChange(null);
    onNavigate('/');
  };

  const handleDownloadReceipt = async (audit: PrAudit) => {
    const res = await fetch(`/api/audits/${encodeURIComponent(audit.id)}/receipt`);
    if (!res.ok) return;
    const data = (await res.json()) as { markdownReceipt: string };
    const blob = new Blob([data.markdownReceipt], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${audit.id}-security-receipt.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const readyCount = health?.totals.readyToMerge ?? 0;
  const awaitingCount = health?.totals.awaitingDefense ?? 0;
  const quarantinedCount = health?.totals.quarantined ?? 0;
  const totalCount = Math.max(1, readyCount + awaitingCount + quarantinedCount);

  const pageLabel: Record<typeof routeInfo.page, string> = {
    home: 'Overview',
    pulls: 'Pull Requests',
    security: 'Security',
    passports: 'Passports',
    apis: 'APIs',
    settings: 'Settings',
  };

  // SLOTHUI SOLID TEAL SIDEBAR
  const Sidebar = (
    <div className="flex flex-col h-full bg-gradient-to-b from-[#0D9488] via-[#0F766E] to-[#115E59] text-white select-none">
      {/* Brand */}
      <div className="px-5 pt-5 pb-4 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="flex items-center gap-2.5 cursor-pointer"
        >
          <img
            src="/rita-logo.png"
            alt="Rita"
            className="w-8 h-8 rounded-lg bg-white p-1 object-contain shadow-xs"
          />
          <span
            className="text-lg font-extrabold tracking-tight"
            style={{ fontFamily: "'Syne', sans-serif" }}
          >
            rita
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1 rounded-lg hover:bg-white/15"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Rounded Search Input inside Sidebar (Exact SlothUI) */}
      <div className="px-4 pb-4">
        <div className="relative">
          <Search className="w-4 h-4 text-white/75 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search PRs..."
            className="w-full rounded-full bg-white/15 border border-white/25 pl-9 pr-3 py-2 text-xs text-white placeholder:text-white/70 focus:outline-none focus:bg-white/20"
          />
        </div>
      </div>

      {/* Sidebar Nav with White Pill Count Badges */}
      <nav className="flex-1 px-3 space-y-1 overflow-y-auto">
        {(
          [
            { id: 'home', path: '/app', label: 'Home', icon: Home, count: audits.length },
            { id: 'pulls', path: '/app/pulls', label: 'Pull Requests', icon: GitPullRequest, count: awaitingCount },
            { id: 'security', path: '/app/security', label: 'Security', icon: ShieldAlert, count: quarantinedCount },
            { id: 'passports', path: '/app/passports', label: 'Passports', icon: Fingerprint, count: readyCount },
            { id: 'apis', path: '/app/apis', label: 'APIs', icon: Box, count: null },
            { id: 'settings', path: '/app/settings', label: 'Settings', icon: Settings, count: null },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = routeInfo.page === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.path);
                setMobileNavOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                active
                  ? 'bg-white/20 text-white shadow-xs'
                  : 'text-white/80 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="w-4 h-4" />
                {item.label}
              </span>
              {item.count !== null && item.count > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-white text-[#0F766E] text-[10px] font-bold">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Translucent Status Card (Exact SlothUI) */}
      <div className="p-4 space-y-3">
        <div className="rounded-2xl bg-white/12 border border-white/20 p-3.5 space-y-2">
          <div className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center">
            <ShieldCheck className="w-4 h-4 text-teal-200" />
          </div>
          <p className="text-[11px] leading-relaxed text-white/90">
            CVE-2021-42574 Unicode Bidi & 90s Proof-of-Understanding gate active on all PRs.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/app/apis')}
            className="text-[11px] font-bold text-white underline cursor-pointer"
          >
            Manage API Keys →
          </button>
        </div>

        {/* Bottom User Profile Row */}
        <div className="pt-2 border-t border-white/15 flex items-center justify-between gap-2">
          {user ? (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-white text-[#0F766E] flex items-center justify-center text-xs font-extrabold shrink-0">
                  {user.name.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">{user.name}</p>
                  <p className="text-[10px] text-white/75 truncate">{user.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleLogout()}
                title="Sign out"
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-xl bg-white text-[#0F766E] text-xs font-bold hover:bg-teal-50 transition cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sign in / Create Account
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* DESKTOP SOLID TEAL SIDEBAR */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">{Sidebar}</aside>

      {/* MOBILE DRAWER */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[260px] h-full shadow-2xl">{Sidebar}</div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* RIGHT CRISP WHITE WORKSPACE (Exact SlothUI Structure) */}
      <div className="flex-1 min-w-0 flex flex-col bg-white">
        {/* TOP BREADCRUMB BAR */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-lg hover:bg-slate-100 text-slate-700"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Home className="w-3.5 h-3.5 shrink-0 hidden sm:block" />
            <span className="hidden sm:inline">/</span>
            <button
              type="button"
              onClick={() => onNavigate('/app')}
              className="hover:text-[#0D9488] cursor-pointer"
            >
              Rita
            </button>
            <span>/</span>
            <span className="text-[#0D9488] font-semibold truncate">{pageLabel[routeInfo.page]}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('/app')}
              title="Scan New Pull Request"
              className="w-8 h-8 rounded-full bg-[#0D9488] hover:bg-[#0F766E] text-white flex items-center justify-center shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => void onRefresh()}
              title="Refresh Airlock"
              className="w-8 h-8 rounded-full border border-slate-200 hover:border-[#0D9488] flex items-center justify-center text-slate-600 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/app/settings')}
              title="Settings"
              className="w-8 h-8 rounded-full border border-slate-200 hover:border-[#0D9488] flex items-center justify-center text-slate-600 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
            {user?.avatarUrl ? (
              <button
                type="button"
                onClick={() => onNavigate('/app/settings')}
                className="w-8 h-8 rounded-full overflow-hidden border border-teal-200 cursor-pointer"
              >
                <img src={user.avatarUrl} alt={user.name} className="w-full h-full object-cover" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('/app/settings')}
                className="w-8 h-8 rounded-full bg-teal-100 text-[#0F766E] font-bold text-xs flex items-center justify-center cursor-pointer"
              >
                {(user?.name || 'R').slice(0, 2).toUpperCase()}
              </button>
            )}
          </div>
        </header>

        {/* MAIN PAGE BODY */}
        <main className="p-4 sm:p-6 max-w-6xl w-full mx-auto space-y-6">
          {/* PROJECT / AIRLOCK HEADER ROW (Exact SlothUI) */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#14B8A6] to-[#0F766E] p-2.5 flex items-center justify-center shadow-sm shrink-0">
                <img src="/rita-logo.png" alt="Rita" className="w-full h-full object-contain brightness-0 invert" />
              </div>
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                  {selectedAudit ? selectedAudit.repository : 'Rita Merge Airlock'}
                </h1>
                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-slate-500">
                  <span>
                    {selectedAudit ? `Audit ID: ${selectedAudit.id}` : 'Live GitHub PR Firewall'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-teal-50 text-[#0D9488] font-semibold text-[11px]">
                    Split-Gate v1
                  </span>
                </div>
              </div>
            </div>

            {/* Segmented Pill Strip (Exact SlothUI right side) */}
            <div className="inline-flex flex-wrap items-center rounded-full border border-slate-200 bg-slate-50/70 p-1 text-xs font-semibold text-slate-600">
              <span className="px-3 py-1">Audits: {audits.length}</span>
              <span className="px-3 py-1 border-l border-slate-200">Ready: {readyCount}</span>
              <span className="px-3 py-1 border-l border-slate-200">Defense: {awaitingCount}</span>
              <span className="px-3 py-1 rounded-full bg-white text-[#0D9488] shadow-xs ml-1">
                Trojans: {health?.totals.trojansBlocked ?? 0}
              </span>
            </div>
          </div>

          {/* SEGMENTED MULTI-COLOR HEALTH PROGRESS CARD (Signature SlothUI Card) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-600 font-medium">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                90s Human Gate
              </span>
              <span className="inline-flex items-center gap-1.5">
                <GitPullRequest className="w-3.5 h-3.5 text-slate-400" />
                {audits.length} Audited PRs
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Fingerprint className="w-3.5 h-3.5 text-slate-400" />
                {health?.totals.passportsIssued ?? 0} Passports
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-slate-400" />
                {health?.totals.trojansBlocked ?? 0} Critical Findings Blocked
              </span>
            </div>

            {/* Multi-segment horizontal bar */}
            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex gap-0.5">
              <div
                style={{ width: `${Math.max(15, (readyCount / totalCount) * 100)}%` }}
                className="bg-[#0D9488] rounded-l-full transition-all"
              />
              <div
                style={{ width: `${Math.max(10, (awaitingCount / totalCount) * 100)}%` }}
                className="bg-amber-400 transition-all"
              />
              <div
                style={{ width: `${Math.max(10, (quarantinedCount / totalCount) * 100)}%` }}
                className="bg-rose-500 rounded-r-full transition-all"
              />
            </div>

            {/* Bottom status + copyable SHA / Passport pill */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-full bg-teal-100 text-[#0F766E] flex items-center justify-center text-xs font-bold shrink-0">
                  {(selectedAudit?.author || 'R').slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {selectedAudit ? selectedAudit.title : 'Ready to audit any public GitHub Pull Request'}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {selectedAudit
                      ? `PR #${selectedAudit.prNumber} by @${selectedAudit.author} · Risk ${selectedAudit.slopMetrics.riskScore}/100`
                      : 'Zero mocks · Live api.github.com diff forensics'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                {selectedAudit ? (
                  <LaneBadge lane={selectedAudit.lane} />
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                    <CheckCircle2 className="w-4 h-4" /> Airlock Healthy
                  </span>
                )}
                {selectedAudit && (
                  <button
                    type="button"
                    onClick={() => {
                      const val = selectedAudit.passport?.passportId || selectedAudit.headSha.slice(0, 9);
                      void navigator.clipboard.writeText(val);
                      setCopiedSha(true);
                      setTimeout(() => setCopiedSha(false), 1500);
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:border-[#0D9488] text-xs font-mono text-slate-700 cursor-pointer"
                  >
                    {selectedAudit.passport?.passportId || selectedAudit.headSha.slice(0, 9)}
                    {copiedSha ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* SCAN NEW PR FORM — REAL LINKED GITHUB REPO & PR PICKER (ZERO PRESETS / ZERO MOCKS) */}
          {(routeInfo.page === 'home' || routeInfo.page === 'pulls') && (
            <form
              onSubmit={handleScan}
              className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 sm:p-5 space-y-3.5"
            >
              {/* Linked GitHub Account Repo -> PR Picker */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Your GitHub Repository
                  </label>
                  {linkedRepos.length > 0 ? (
                    <select
                      value={selectedRepo}
                      onChange={(e) => setSelectedRepo(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-[#0D9488] focus:outline-none text-xs font-mono"
                    >
                      {linkedRepos.map((r) => (
                        <option key={r.id} value={r.fullName}>
                          {r.fullName} {r.private ? '(private)' : ''}
                        </option>
                      ))}
                    </select>
                  ) : loadingRepos ? (
                    <div className="px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-500">
                      Loading repositories from GitHub...
                    </div>
                  ) : (
                    <div className="px-3 py-2 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2 text-xs">
                      <span className="text-slate-500">Connect GitHub to pick your repos</span>
                      <a
                        href="/api/auth/github"
                        className="font-bold text-[#0D9488] hover:underline shrink-0"
                      >
                        Connect GitHub →
                      </a>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Pull Request from Selected Repo
                  </label>
                  {loadingPulls ? (
                    <div className="px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-500">
                      Fetching pull requests...
                    </div>
                  ) : repoPulls.length > 0 ? (
                    <select
                      value={prUrl}
                      onChange={(e) => setPrUrl(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-[#0D9488] focus:outline-none text-xs font-mono"
                    >
                      {repoPulls.map((p) => (
                        <option key={p.number} value={p.htmlUrl}>
                          #{p.number} [{p.state}] {p.title}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-xs text-slate-400">
                      No pull requests in this repository — paste any PR URL below
                    </div>
                  )}
                </div>
              </div>

              {/* Direct GitHub PR URL Input + Scan Button */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <GitPullRequest className="w-4 h-4 text-[#0D9488] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="url"
                    value={prUrl}
                    onChange={(e) => setPrUrl(e.target.value)}
                    placeholder="https://github.com/owner/repo/pull/123"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-[#0D9488] focus:outline-none text-sm font-mono"
                  />
                </div>
                <button
                  type="submit"
                  disabled={scanning}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-50 text-white text-xs sm:text-sm font-bold transition cursor-pointer whitespace-nowrap"
                >
                  {scanning ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Scanning Diff...
                    </>
                  ) : (
                    <>
                      Scan Pull Request
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>

              {error && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-rose-700">
                  {error}
                </div>
              )}
            </form>
          )}

          {/* PAGE: HOME / PULLS — SLOTHUI FILE & PR TABLE + ACTIVE DEFENSE / PASSPORT */}
          {(routeInfo.page === 'home' || routeInfo.page === 'pulls') && (
            <div className="space-y-6">
              {/* Active PR Detail: Forensics + 90s Defense + Passport + Changed Files Table */}
              {selectedAudit && (
                <div className="space-y-5">
                  {/* Findings if quarantined */}
                  {selectedAudit.findings.length > 0 && (
                    <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 space-y-3">
                      <div className="flex items-center gap-2 text-rose-700 font-bold text-sm">
                        <ShieldAlert className="w-5 h-5" />
                        Critical Trojan / Prompt-Injection Findings ({selectedAudit.findings.length})
                      </div>
                      <div className="space-y-2">
                        {selectedAudit.findings.map((f, idx) => (
                          <div
                            key={`${f.id}-${idx}`}
                            className="rounded-xl bg-white border border-rose-200 p-3 text-xs space-y-1"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-rose-700">
                                [{f.severity}] {f.title}
                              </span>
                              <span className="font-mono text-slate-500">
                                {f.file}
                                {f.line ? `:L${f.line}` : ''}
                              </span>
                            </div>
                            <p className="text-slate-600">{f.detail}</p>
                            <pre className="p-2 rounded-lg bg-slate-900 text-rose-200 font-mono text-[11px] overflow-x-auto">
                              {f.snippet}
                            </pre>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 90-Second Proof-of-Understanding Defense */}
                  {selectedAudit.lane === 'AWAITING_DEFENSE' && (
                    <div className="rounded-2xl border-2 border-[#0D9488] bg-white p-5 space-y-4 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-xl bg-teal-50 text-[#0D9488] flex items-center justify-center">
                            <Timer className="w-5 h-5" />
                          </div>
                          <div>
                            <h3 className="font-display text-base sm:text-lg font-bold">
                              90-Second Proof-of-Understanding Defense
                            </h3>
                            <p className="text-xs text-slate-500">
                              Paste-blocked & tab-switch monitored · Proves human ownership of this
                              exact diff.
                            </p>
                          </div>
                        </div>

                        {!defenseActive ? (
                          <button
                            type="button"
                            onClick={startDefense}
                            className="px-5 py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold cursor-pointer"
                          >
                            Start 90s Defense →
                          </button>
                        ) : (
                          <div className="flex items-center gap-3 font-mono text-xs">
                            <span
                              className={`px-3 py-1 rounded-full font-bold ${
                                secondsLeft <= 20
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-teal-50 text-[#0D9488]'
                              }`}
                            >
                              00:{String(secondsLeft).padStart(2, '0')} left
                            </span>
                            <span className="text-slate-500">
                              Pastes: {pasteAttempts} · Tabs: {tabSwitches}
                            </span>
                          </div>
                        )}
                      </div>

                      {defenseActive && (
                        <form onSubmit={handleDefenseSubmit} className="space-y-3.5 pt-2">
                          {selectedAudit.defenseQuestions.map((q) => (
                            <div
                              key={q.id}
                              className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2"
                            >
                              <div className="flex items-center justify-between text-xs font-mono text-[#0D9488]">
                                <span className="font-bold">{q.id}</span>
                                <span>
                                  {q.file} ({q.lineHint})
                                </span>
                              </div>
                              <pre className="p-2.5 rounded-lg bg-slate-900 text-teal-100 text-[11px] font-mono overflow-x-auto max-h-24 whitespace-pre-wrap">
                                {q.codeExcerpt}
                              </pre>
                              <p className="text-xs font-semibold text-slate-800">{q.prompt}</p>
                              <textarea
                                rows={2}
                                required
                                value={answers[q.id] || ''}
                                onChange={(e) =>
                                  setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                                }
                                onPaste={(e) => {
                                  e.preventDefault();
                                  setPasteAttempts((p) => p + 1);
                                }}
                                placeholder="Type your explanation directly (paste is blocked)..."
                                className="w-full rounded-lg bg-white border border-slate-200 focus:border-[#0D9488] focus:outline-none p-2.5 text-xs"
                              />
                            </div>
                          ))}

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs text-slate-500 inline-flex items-center gap-1">
                              <Lock className="w-3.5 h-3.5 text-[#0D9488]" />
                              Threshold: {user?.defenseThreshold ?? 65}/100 · Max 1 paste
                            </span>
                            <button
                              type="submit"
                              disabled={submittingDefense}
                              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-[#0D9488] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              {submittingDefense
                                ? 'Signing SHA-256 Passport...'
                                : 'Submit Defense & Mint Merge Passport'}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}

                  {/* Minted SHA-256 Merge Passport */}
                  {selectedAudit.passport && (
                    <div className="rounded-2xl bg-[#071D22] text-white p-5 sm:p-6 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <img
                            src="/rita-logo.png"
                            alt="Rita"
                            className="w-10 h-10 rounded-xl bg-white p-1 object-contain"
                          />
                          <div>
                            <p className="text-[11px] font-mono uppercase tracking-wider text-teal-300">
                              Verified Human-Understood Merge Passport
                            </p>
                            <p className="font-mono text-sm font-bold">
                              {selectedAudit.passport.passportId}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(selectedAudit.githubGateComment);
                              setCopiedComment(true);
                              setTimeout(() => setCopiedComment(false), 1600);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#14B8A6] text-[#071D22] text-xs font-bold cursor-pointer"
                          >
                            {copiedComment ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            {copiedComment ? 'Copied' : 'Copy PR Comment'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDownloadReceipt(selectedAudit)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" /> .md
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-mono">
                        <div className="rounded-xl bg-white/5 border border-white/10 p-3">
                          <p className="text-[10px] text-teal-300">SHA-256 SIGNATURE</p>
                          <p className="mt-1 truncate">{selectedAudit.passport.sha256Signature}</p>
                        </div>
                        <div className="rounded-xl bg-white/5 border border-white/10 p-3">
                          <p className="text-[10px] text-teal-300">DEFENSE RESULT</p>
                          <p className="mt-1">
                            Score {selectedAudit.defenseResult?.score}/100 in{' '}
                            {selectedAudit.defenseResult?.elapsedSeconds}s (
                            {selectedAudit.defenseResult?.pasteAttempts} pastes)
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* SLOTHUI REPO FILE TABLE (Exact SlothUI table look!) */}
                  {selectedAudit.files && selectedAudit.files.length > 0 && (
                    <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
                      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-700">
                          @{selectedAudit.author} modified {selectedAudit.files.length} file(s) in PR #
                          {selectedAudit.prNumber}
                        </span>
                        <a
                          href={selectedAudit.prUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-[#0D9488] inline-flex items-center gap-1 hover:underline"
                        >
                          {selectedAudit.headSha.slice(0, 7)} <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {selectedAudit.files.map((f) => {
                          const hasFlag = selectedAudit.findings.some((x) => x.file === f.filename);
                          return (
                            <div
                              key={f.filename}
                              className="px-4 py-3 flex items-center justify-between gap-3 text-xs hover:bg-slate-50"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {f.filename.includes('/') ? (
                                  <Folder className="w-4 h-4 text-[#0D9488] shrink-0" />
                                ) : (
                                  <FileCode2 className="w-4 h-4 text-slate-400 shrink-0" />
                                )}
                                <span className="font-mono font-medium text-slate-800 truncate">
                                  {f.filename}
                                </span>
                              </div>
                              <div className="flex items-center gap-3 shrink-0 font-mono">
                                <span className="text-emerald-600">+{f.additions}</span>
                                <span className="text-rose-500">-{f.deletions}</span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                    hasFlag
                                      ? 'bg-rose-50 text-rose-700'
                                      : 'bg-emerald-50 text-emerald-700'
                                  }`}
                                >
                                  {hasFlag ? 'Flagged' : 'Clean'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ALL AUDITED PULL REQUESTS TABLE */}
              <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Audited Pull Requests ({filteredAudits.length})
                  </h2>
                  <span className="text-xs font-mono text-slate-400">Click row to open /app/pulls/:id</span>
                </div>
                {filteredAudits.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-500">
                    No Pull Requests audited yet. Select one from your GitHub repository above or paste any PR URL.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {filteredAudits.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(a.id);
                          setDefenseActive(false);
                          onNavigate(`/app/pulls/${a.id}`);
                        }}
                        className={`w-full px-4 py-3.5 text-left flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 transition cursor-pointer ${
                          selectedAudit?.id === a.id ? 'bg-teal-50/60' : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs font-mono">
                            <span className="font-bold text-[#0D9488]">{a.id}</span>
                            <span className="text-slate-500">
                              {a.repository}#{a.prNumber}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                            {a.title}
                          </p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono text-xs text-slate-500">
                            Risk {a.slopMetrics.riskScore}/100
                          </span>
                          <LaneBadge lane={a.lane} />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PAGE: /app/security */}
          {routeInfo.page === 'security' && (
            <section className="space-y-4">
              <h2 className="font-display text-lg font-bold">Quarantined & Flagged Pull Requests</h2>
              {audits.filter((a) => a.lane === 'QUARANTINED' || a.findings.length > 0).length === 0 ? (
                <div className="rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                  Zero quarantined PRs yet. Pull Requests flagged for critical Trojans, prompt injection, or failed defenses appear here automatically.
                </div>
              ) : (
                audits
                  .filter((a) => a.lane === 'QUARANTINED' || a.findings.length > 0)
                  .map((a) => (
                    <div key={a.id} className="rounded-2xl border border-rose-200 bg-rose-50/60 p-5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-rose-700">
                          {a.id} · {a.repository}#{a.prNumber}
                        </span>
                        <LaneBadge lane={a.lane} />
                      </div>
                      <p className="text-sm font-bold">{a.title}</p>
                      <p className="text-xs text-slate-600">{a.laneReason}</p>
                    </div>
                  ))
              )}
            </section>
          )}

          {/* PAGE: /app/passports */}
          {routeInfo.page === 'passports' && (
            <section className="space-y-4">
              <h2 className="font-display text-lg font-bold">Issued SHA-256 Merge Passports</h2>
              {audits.filter((a) => Boolean(a.passport)).length === 0 ? (
                <div className="rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                  No Merge Passports minted yet. Complete a 90s Proof-of-Understanding Defense on a clean PR.
                </div>
              ) : (
                audits
                  .filter((a) => Boolean(a.passport))
                  .map((a) => (
                    <div
                      key={a.id}
                      className="rounded-2xl bg-[#071D22] text-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <p className="font-mono text-xs text-teal-300 font-bold">
                          {a.passport!.passportId} · Score {a.defenseResult?.score}/100
                        </p>
                        <p className="text-sm font-bold">
                          {a.repository}#{a.prNumber} — {a.title}
                        </p>
                        <p className="font-mono text-[11px] text-white/65 truncate max-w-xl">
                          SHA-256: {a.passport!.sha256Signature}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDownloadReceipt(a)}
                        className="px-4 py-2 rounded-xl bg-[#14B8A6] text-[#071D22] text-xs font-bold cursor-pointer shrink-0"
                      >
                        Download .md Receipt
                      </button>
                    </div>
                  ))
              )}
            </section>
          )}

          {/* PAGE: /app/apis */}
          {routeInfo.page === 'apis' && (
            <section className="space-y-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
                <h2 className="font-display text-lg font-bold">Developer API Keys</h2>
                {!user ? (
                  <div className="rounded-xl bg-teal-50 border border-teal-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <span className="text-[#0F766E] font-medium">
                      Sign in or create a maintainer account to mint scoped `rita_live_` API keys.
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('/signup')}
                      className="px-4 py-2 rounded-xl bg-[#0D9488] text-white font-bold cursor-pointer"
                    >
                      Create Account →
                    </button>
                  </div>
                ) : (
                  <>
                    <form onSubmit={handleCreateApiKey} className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        required
                        value={newKeyName}
                        onChange={(e) => setNewKeyName(e.target.value)}
                        placeholder="Key label (e.g. GitHub Actions CI)"
                        className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:border-[#0D9488] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={keyBusy}
                        className="px-5 py-2 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold cursor-pointer"
                      >
                        {keyBusy ? 'Minting...' : 'Create API Key'}
                      </button>
                    </form>

                    {revealedSecret && (
                      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs space-y-1">
                        <p className="font-bold text-amber-900">
                          Copy your new API key now — it will never be shown again:
                        </p>
                        <code className="block p-2 rounded bg-white border border-amber-200 font-mono text-slate-900 break-all">
                          {revealedSecret}
                        </code>
                      </div>
                    )}

                    <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                      {apiKeys.length === 0 ? (
                        <p className="p-4 text-xs text-slate-500">No API keys created yet.</p>
                      ) : (
                        apiKeys.map((k) => (
                          <div
                            key={k.id}
                            className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                          >
                            <div>
                              <p className="font-bold text-slate-900">{k.name}</p>
                              <p className="font-mono text-slate-500">{k.prefix}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleDeleteApiKey(k.id)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Revoke key"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </>
                )}
              </div>
            </section>
          )}

          {/* PAGE: /app/settings */}
          {routeInfo.page === 'settings' && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 max-w-xl space-y-4">
              <h2 className="font-display text-lg font-bold">Maintainer & Airlock Settings</h2>
              {!user ? (
                <div className="space-y-3 text-xs text-slate-600">
                  <p>Sign in to customize your defense pass threshold and GitHub handle.</p>
                  <button
                    type="button"
                    onClick={() => onNavigate('/login')}
                    className="px-4 py-2 rounded-xl bg-[#0D9488] text-white font-bold cursor-pointer"
                  >
                    Sign in →
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
                  <div>
                    <label className="block font-semibold mb-1">Display name</label>
                    <input
                      type="text"
                      value={setName}
                      onChange={(e) => setSetName(e.target.value)}
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">GitHub handle</label>
                    <input
                      type="text"
                      value={setHandle}
                      onChange={(e) => setSetHandle(e.target.value)}
                      placeholder="bamiebot-maker"
                      className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">
                      Proof-of-Understanding Pass Threshold ({setThreshold}/100)
                    </label>
                    <input
                      type="range"
                      min={40}
                      max={95}
                      value={setThreshold}
                      onChange={(e) => setSetThreshold(Number(e.target.value))}
                      className="w-full accent-[#0D9488]"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white font-bold cursor-pointer"
                    >
                      Save Settings
                    </button>
                    {settingsSaved && (
                      <span className="text-emerald-600 font-semibold inline-flex items-center gap-1">
                        <Check className="w-4 h-4" /> Saved
                      </span>
                    )}
                  </div>
                </form>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
};
