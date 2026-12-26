import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Lock, Mail, ShieldCheck, User } from 'lucide-react';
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
  const [error, setError] = useState<string | null>(null);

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

      <div className="max-w-md w-full mx-auto my-8 rounded-3xl bg-white border border-teal-900/10 shadow-xl p-7 sm:p-9 space-y-6">
        <div className="flex items-center gap-3">
          <img src="/rita-logo.png" alt="Rita" className="w-10 h-10 object-contain" />
          <div>
            <h1 className="font-display text-2xl font-extrabold">
              {mode === 'signup' ? 'Create Maintainer Account' : 'Sign in to Rita Airlock'}
            </h1>
            <p className="text-xs text-[#3F5C61]">
              {mode === 'signup'
                ? 'Manage PR security gates, API keys, and Merge Passports.'
                : 'Access your repositories, API keys, and audit history.'}
            </p>
          </div>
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
            <label className="block text-xs font-semibold mb-1.5">Work or GitHub email</label>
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

        <div className="pt-4 border-t border-teal-900/10 flex flex-col gap-2 text-center text-xs text-[#3F5C61]">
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
          <button
            type="button"
            onClick={() => onNavigate('/app')}
            className="inline-flex items-center justify-center gap-1 text-[11px] font-medium text-[#3F5C61] hover:text-[#0D9488] cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" /> Or explore public PR scanning at /app
          </button>
        </div>
      </div>

      <p className="text-center text-[11px] text-[#3F5C61]">
        Passwords hashed with Node.js scrypt + per-user random salt · HttpOnly sessions
      </p>
    </div>
  );
};
