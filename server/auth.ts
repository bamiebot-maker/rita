import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import {
  findSessionUser,
  findUserByApiKeyHash,
} from './db.js';
import type { AuthUser } from '../shared/types.js';

export const SESSION_COOKIE_NAME = 'rita_session';

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, storedHash: string, storedSalt: string): boolean {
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
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString(); // 7 days
  return { rawToken, tokenHash, expiresAt };
}

export function generateApiKey(): { rawKey: string; prefix: string; keyHash: string } {
  const secret = crypto.randomBytes(24).toString('hex');
  const rawKey = `rita_live_${secret}`;
  const prefix = rawKey.slice(0, 16) + '…';
  const keyHash = hashToken(rawKey);
  return { rawKey, prefix, keyHash };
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
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
  );
}

export function parseCookieToken(req: Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === SESSION_COOKIE_NAME) {
      return rest.join('=').trim() || null;
    }
  }
  return null;
}

export function resolveRequestUser(req: Request): AuthUser | null {
  // 1. Check Bearer API Key (`Authorization: Bearer rita_live_...`)
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer rita_live_')) {
    const key = auth.slice('Bearer '.length).trim();
    return findUserByApiKeyHash(hashToken(key));
  }

  // 2. Check HttpOnly session cookie
  const rawToken = parseCookieToken(req);
  if (!rawToken) return null;
  return findSessionUser(hashToken(rawToken));
}
