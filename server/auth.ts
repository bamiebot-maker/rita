import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import {
  findSessionUserRow,
  findUserRowByApiKeyHash,
  toPublicUser,
} from './db.js';
import type { AuthUser } from '../shared/types.js';

export const SESSION_COOKIE_NAME = 'rita_session';
export const OAUTH_STATE_COOKIE = 'rita_oauth_state';

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
  if (storedHash === 'oauth_only' || storedSalt === 'oauth_only') return false;
  const { hash } = hashPassword(password, storedSalt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateSessionToken(): { rawToken: string; tokenHash: string; expiresAt: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString();
  return { rawToken, tokenHash, expiresAt };
}

export function generateApiKey(): { rawKey: string; prefix: string; keyHash: string } {
  const secret = crypto.randomBytes(24).toString('hex');
  const rawKey = `rita_live_${secret}`;
  const prefix = rawKey.slice(0, 16) + '…';
  const keyHash = hashToken(rawKey);
  return { rawKey, prefix, keyHash };
}

function appendCookie(res: Response, cookieStr: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', cookieStr);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieStr]);
  }
}

export function setSessionCookie(res: Response, rawToken: string): void {
  const isProd = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
  const parts = [
    `${SESSION_COOKIE_NAME}=${rawToken}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 7}`,
  ];
  if (isProd) parts.push('Secure');
  appendCookie(res, parts.join('; '));
}

export function clearSessionCookie(res: Response): void {
  appendCookie(res, `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export function setOAuthStateCookie(res: Response, state: string): void {
  const isProd = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
  const parts = [`${OAUTH_STATE_COOKIE}=${state}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=600'];
  if (isProd) parts.push('Secure');
  appendCookie(res, parts.join('; '));
}

export function clearOAuthStateCookie(res: Response): void {
  appendCookie(res, `${OAUTH_STATE_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

export function parseCookie(req: Request, name: string): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      return rest.join('=').trim() || null;
    }
  }
  return null;
}

export function parseCookieToken(req: Request): string | null {
  return parseCookie(req, SESSION_COOKIE_NAME);
}

export async function resolveRequestAuth(
  req: Request
): Promise<{ user: AuthUser; githubAccessToken: string | null } | null> {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer rita_live_')) {
    const key = auth.slice('Bearer '.length).trim();
    const row = await findUserRowByApiKeyHash(hashToken(key));
    return row ? { user: toPublicUser(row), githubAccessToken: row.github_access_token } : null;
  }

  const rawToken = parseCookieToken(req);
  if (!rawToken) return null;
  const row = await findSessionUserRow(hashToken(rawToken));
  return row ? { user: toPublicUser(row), githubAccessToken: row.github_access_token } : null;
}
