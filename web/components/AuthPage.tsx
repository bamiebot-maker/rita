import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Lock, Mail, User } from 'lucide-react';
import type { AuthUser } from '../../shared/types.js';

interface AuthPageProps {
  mode: 'login' | 'signup';
  onAuthSuccess: (user: AuthUser) => void;
  onNavigate: (path: string) => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({ mode, onAuthSuccess, onNavigate }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [githubHandle, setGithubHandle] = useState('');
  const [busy, setBusy] = useState(false);

  const urlError = new URLSearchParams(window.location.search).get('error');
  const [error, setError] = useState<string | null>(
    urlError ? `GitHub sign-in error (${urlError.replace(/_/g, ' ')}). Please try again.` : null
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const endpoint = mode === 'signup' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        mode === 'signup'
          ? { name, email, password, githubHandle: githubHandle || undefined }
          : { email, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Authentication failed');
        return;
      }
      onAuthSuccess(data.user as AuthUser);
      onNavigate('/app');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7FBF9] text-[#071D22] flex flex-col justify-between p-5 sm:p-8">
      <div className="max-w-md w-full mx-auto">
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#3F5C61] hover:text-[#0D9488] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to rita.
        </button>
      </div>

      <div className="max-w-md w-full mx-auto my-8 rounded-3xl bg-white border border-teal-900/10 shadow-xl p-7 sm:p-9 space-y-5">
        <div className="flex items-center gap-3">
          <img src="/rita-logo.png" alt="Rita" className="w-10 h-10 object-contain" />
          <div>
            <h1 className="font-display text-2xl font-extrabold">
              {mode === 'signup' ? 'Create Maintainer Account' : 'Sign in to Rita Airlock'}
            </h1>
            <p className="text-xs text-[#3F5C61]">
              Authentication is required to access your Merge Airlock & Passports.
            </p>
          </div>
        </div>

        {/* PRIMARY: CONTINUE WITH GITHUB OAUTH */}
        <a
          href="/api/auth/github"
          className="w-full inline-flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-sm font-bold shadow-md transition"
        >
          <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55 0-.27-.01-1.16-.02-2.1-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.1 11.1 0 0 1 5.78 0c2.21-1.49 3.18-1.18 3.18-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.09 0 4.42-2.69 5.4-5.25 5.68.41.36.78 1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.21.66.79.55A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
          </svg>
          Continue with GitHub
        </a>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-200" />
          <span className="shrink-0 mx-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            or with email
          </span>
          <div className="flex-grow border-t border-slate-200" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold mb-1.5">Full name</label>
              <div className="relative">
                <User className="w-4 h-4 text-[#0D9488] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ada Lovelace"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-teal-900/15 bg-[#F7FBF9] focus:bg-white focus:border-[#0D9488] focus:outline-none text-sm"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold mb-1.5">Email address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#0D9488] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="maintainer@org.dev"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-teal-900/15 bg-[#F7FBF9] focus:bg-white focus:border-[#0D9488] focus:outline-none text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">Password (8+ characters)</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#0D9488] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-teal-900/15 bg-[#F7FBF9] focus:bg-white focus:border-[#0D9488] focus:outline-none text-sm"
              />
            </div>
          </div>

          {mode === 'signup' && (
            <div>
              <label className="block text-xs font-semibold mb-1.5">
                GitHub handle <span className="opacity-50">(optional)</span>
              </label>
              <input
                type="text"
                value={githubHandle}
                onChange={(e) => setGithubHandle(e.target.value)}
                placeholder="@bamiebot-maker"
                className="w-full px-3.5 py-2.5 rounded-xl border border-teal-900/15 bg-[#F7FBF9] focus:bg-white focus:border-[#0D9488] focus:outline-none text-sm font-mono"
              />
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] disabled:opacity-50 text-white text-sm font-bold shadow-md transition cursor-pointer"
          >
            {busy
              ? 'Authenticating...'
              : mode === 'signup'
                ? 'Create Account & Enter Airlock'
                : 'Sign In to Airlock'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="pt-4 border-t border-teal-900/10 text-center text-xs text-[#3F5C61]">
          {mode === 'signup' ? (
            <p>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="font-bold text-[#0D9488] hover:underline cursor-pointer"
              >
                Sign in
              </button>
            </p>
          ) : (
            <p>
              New to Rita?{' '}
              <button
                type="button"
                onClick={() => onNavigate('/signup')}
                className="font-bold text-[#0D9488] hover:underline cursor-pointer"
              >
                Create an account
              </button>
            </p>
          )}
        </div>
      </div>

      <p className="text-center text-[11px] text-[#3F5C61]">
        Neon Postgres persistence · GitHub OAuth + scrypt password hashing · HttpOnly sessions
      </p>
    </div>
  );
};
