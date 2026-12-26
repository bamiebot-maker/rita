import React, { useCallback, useEffect, useState } from 'react';
import type { AirlockHealth, AuthUser, PrAudit } from '../shared/types.js';
import { FundableLanding } from './components/FundableLanding.js';
import { AuthPage } from './components/AuthPage.js';
import { SlothWorkspace } from './components/SlothWorkspace.js';

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const [prefillPrUrl, setPrefillPrUrl] = useState<string | undefined>(undefined);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [health, setHealth] = useState<AirlockHealth | null>(null);
  const [audits, setAudits] = useState<PrAudit[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((nextPath: string, prUrl?: string) => {
    if (prUrl !== undefined) setPrefillPrUrl(prUrl);
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPath(nextPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const fetchData = useCallback(async () => {
    try {
      const [meRes, hRes, aRes] = await Promise.all([
        fetch('/api/auth/me', { credentials: 'include' }),
        fetch('/api/health'),
        fetch('/api/audits'),
      ]);
      if (meRes.ok) {
        const d = (await meRes.json()) as { user: AuthUser | null };
        setUser(d.user);
      }
      if (hRes.ok) setHealth((await hRes.json()) as AirlockHealth);
      if (aRes.ok) {
        const data = (await aRes.json()) as { audits: PrAudit[] };
        setAudits((prev) => {
          const byId = new Map<string, PrAudit>();
          for (const item of prev) byId.set(item.id, item);
          for (const item of data.audits) {
            const existing = byId.get(item.id);
            if (!existing || item.updatedAt >= existing.updatedAt) {
              byId.set(item.id, item);
            }
          }
          return Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        });
      }
    } catch {
      // handled gracefully
    }
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  if (path === '/login') {
    return <AuthPage mode="login" onAuthSuccess={setUser} onNavigate={navigate} />;
  }

  if (path === '/signup') {
    return <AuthPage mode="signup" onAuthSuccess={setUser} onNavigate={navigate} />;
  }

  if (path.startsWith('/app')) {
    return (
      <SlothWorkspace
        currentPath={path}
        onNavigate={navigate}
        user={user}
        onUserChange={setUser}
        health={health}
        audits={audits}
        setAudits={setAudits}
        onRefresh={fetchData}
        initialPrUrl={prefillPrUrl}
      />
    );
  }

  return (
    <FundableLanding
      onNavigate={navigate}
      health={health}
      user={user}
      darkMode={darkMode}
      onToggleDarkMode={() => setDarkMode((d) => !d)}
    />
  );
}
