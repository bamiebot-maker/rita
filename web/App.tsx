import React, { useCallback, useEffect, useState } from 'react';
import type { AirlockHealth, AuthUser, PrAudit } from '../shared/types.js';
import { FundableLanding } from './components/FundableLanding.js';
import { AuthPage } from './components/AuthPage.js';
import { SlothWorkspace } from './components/SlothWorkspace.js';

export default function App() {
  const [darkMode, setDarkMode] = useState(false);
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const [prefillPrUrl, setPrefillPrUrl] = useState<string | undefined>(undefined);
  const [authChecked, setAuthChecked] = useState(false);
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
      const [meRes, hRes] = await Promise.all([
        fetch('/api/auth/me', { credentials: 'include' }),
        fetch('/api/health'),
      ]);

      let activeUser: AuthUser | null = null;
      if (meRes.ok) {
        const d = (await meRes.json()) as { user: AuthUser | null };
        activeUser = d.user;
        setUser(d.user);
      }
      if (hRes.ok) setHealth((await hRes.json()) as AirlockHealth);

      if (activeUser) {
        const aRes = await fetch('/api/audits', { credentials: 'include' });
        if (aRes.ok) {
          const data = (await aRes.json()) as { audits: PrAudit[] };
          setAudits(data.audits);
        }
      } else {
        setAudits([]);
      }
    } catch {
      // handled gracefully
    } finally {
      setAuthChecked(true);
    }
  }, []);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  // Strict auth guard: unauthenticated users cannot access /app/*
  useEffect(() => {
    if (authChecked && !user && path.startsWith('/app')) {
      window.history.replaceState({}, '', '/login');
      setPath('/login');
    }
  }, [authChecked, user, path]);

  const handleAuthSuccess = (signedInUser: AuthUser) => {
    setUser(signedInUser);
    setAuthChecked(true);
    void fetchData();
  };

  if (path === '/login') {
    return <AuthPage mode="login" onAuthSuccess={handleAuthSuccess} onNavigate={navigate} />;
  }

  if (path === '/signup') {
    return <AuthPage mode="signup" onAuthSuccess={handleAuthSuccess} onNavigate={navigate} />;
  }

  if (path.startsWith('/app')) {
    if (!authChecked) {
      return (
        <div className="min-h-screen bg-[#F7FBF9] flex items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <img src="/rita-logo.png" alt="Rita" className="w-10 h-10 animate-pulse object-contain" />
            <p className="text-xs font-mono text-[#0D9488]">Verifying maintainer session...</p>
          </div>
        </div>
      );
    }
    if (!user) {
      return <AuthPage mode="login" onAuthSuccess={handleAuthSuccess} onNavigate={navigate} />;
    }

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
      onNavigate={(target, prUrl) => {
        if (target.startsWith('/app') && !user) {
          navigate('/login', prUrl);
        } else {
          navigate(target, prUrl);
        }
      }}
      health={health}
      user={user}
      darkMode={darkMode}
      onToggleDarkMode={() => setDarkMode((d) => !d)}
    />
  );
}
