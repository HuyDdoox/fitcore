import type { Request, Response } from 'express';
import { env } from '../config/env.js';

export const REFRESH_COOKIE_NAME = 'fitcore_refresh_token';

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

export function getRefreshTokenFromRequest(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[REFRESH_COOKIE_NAME]) {
    return cookies[REFRESH_COOKIE_NAME];
  }
  const body = req.body as { refreshToken?: unknown } | undefined;
  if (body && typeof body.refreshToken === 'string' && body.refreshToken.length > 0) {
    return body.refreshToken;
  }
  return null;
}

export function setRefreshCookie(res: Response, token: string): void {
  const isProd = env.NODE_ENV === 'production';
  const parts = [
    `${REFRESH_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    isProd ? 'SameSite=None' : 'SameSite=Lax',
    'Path=/api/auth',
    'Max-Age=604800',
  ];
  if (isProd) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearRefreshCookie(res: Response): void {
  const isProd = env.NODE_ENV === 'production';
  const parts = [
    `${REFRESH_COOKIE_NAME}=`,
    'HttpOnly',
    isProd ? 'SameSite=None' : 'SameSite=Lax',
    'Path=/api/auth',
    'Max-Age=0',
  ];
  if (isProd) {
    parts.push('Secure');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}
