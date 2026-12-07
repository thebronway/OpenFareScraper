import crypto from 'crypto';
import type { NextRequest, NextResponse } from 'next/server';
import { getAuthConfig } from '@/db/authConfig';
import { checkLoginLockout, clearLoginFailures as clearDbLoginFailures, recordLoginFailure } from '@/db/loginAttempts';
import { createAdminSession, findActiveSessionByHash, revokeAdminSessionByHash, touchAdminSession } from '@/db/sessions';
import { resolveClientIp, resolveRequestOrigin } from '@/services/auth/proxyHeaders';

export const ADMIN_COOKIE_NAME = 'ofs_admin_session';
const SESSION_TOUCH_INTERVAL_MS = 60 * 1000; // Throttle lastActiveAt writes to once per minute

export function hashPassword(password: string): {
  passwordHash: string;
  passwordSalt: string;
} {
  const passwordSalt = crypto.randomBytes(16).toString('hex');
  const passwordHash = crypto.scryptSync(password, passwordSalt, 64).toString('hex');
  return { passwordHash, passwordSalt };
}

export function verifyPassword(
  password: string,
  storedHash: string,
  storedSalt: string
): boolean {
  if (!storedSalt || !storedHash || storedHash.length !== 128) return false;

  const expectedBuffer = Buffer.from(storedHash, 'hex');
  const derivedBuffer = crypto.scryptSync(password, storedSalt, 64);

  if (expectedBuffer.length !== derivedBuffer.length) return false;
  return crypto.timingSafeEqual(expectedBuffer, derivedBuffer);
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function parseDeviceLabel(userAgent: string | null): string {
  if (!userAgent) return 'Unknown Browser';
  const ua = userAgent.toLowerCase();

  if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ipod')) {
    if (ua.includes('crios')) return 'iOS / iPadOS Chrome';
    if (ua.includes('fxios')) return 'iOS / iPadOS Firefox';
    return 'iOS / iPadOS Safari';
  }
  if (ua.includes('android')) {
    if (ua.includes('firefox')) return 'Android Firefox';
    if (ua.includes('edga')) return 'Android Edge';
    return 'Android Chrome';
  }
  if (ua.includes('edg/')) return 'Microsoft Edge';
  if (ua.includes('firefox/')) return 'Mozilla Firefox';
  if (ua.includes('chrome/') && !ua.includes('edg/')) return 'Google Chrome';
  if (ua.includes('safari/') && !ua.includes('chrome/')) return 'Apple Safari';
  if (ua.includes('curl/')) return 'cURL Client';

  return 'Web Browser';
}

export function getAdminSessionFromToken(token: string | undefined): {
  id: number;
  username: string;
} | null {
  if (!token || token.length < 32) return null;
  const auth = getAuthConfig();
  if (!auth.passwordHash) return null;

  const tokenHash = hashSessionToken(token);
  const session = findActiveSessionByHash(tokenHash);
  if (!session) return null;

  const lastActiveMs = Date.parse(session.lastActiveAt);
  if (
    Number.isNaN(lastActiveMs) ||
    Date.now() - lastActiveMs >= SESSION_TOUCH_INTERVAL_MS
  ) {
    touchAdminSession(session.id);
  }

  return { id: session.id, username: session.username };
}

export function isAdminSessionValid(token: string | undefined): boolean {
  return getAdminSessionFromToken(token) !== null;
}

export function getAdminSession(req: NextRequest): {
  id: number;
  username: string;
} | null {
  return getAdminSessionFromToken(req.cookies.get(ADMIN_COOKIE_NAME)?.value);
}

export function isAdminAuthenticated(req: NextRequest): boolean {
  return getAdminSession(req) !== null;
}

export function sanitizeRedirectPath(
  rawPath: string | null | undefined,
  fallback = '/dashboard'
): string {
  if (!rawPath) return fallback;
  const trimmed = rawPath.trim();
  if (
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\')
  ) {
    return fallback;
  }
  return trimmed;
}

export function createAndAttachAdminSession(
  res: NextResponse,
  req: NextRequest,
  username: string
): number {
  const auth = getAuthConfig();
  const ttlDays = Math.max(1, auth.sessionDurationDays || 30);
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const userAgent = req.headers.get('user-agent');
  const deviceLabel = parseDeviceLabel(userAgent);
  const ipAddress = getClientIp(req);

  const { id } = createAdminSession({
    tokenHash,
    username,
    deviceLabel,
    ipAddress,
    userAgent,
    ttlDays,
  });

  const { protocol } = resolveRequestOrigin(req);
  const isSecure =
    process.env.COOKIE_SECURE === 'true' || protocol === 'https';

  res.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: rawToken,
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    path: '/',
    maxAge: ttlDays * 24 * 60 * 60,
  });

  return id;
}

export function revokeAdminSessionFromRequest(req: NextRequest): void {
  const token = req.cookies.get(ADMIN_COOKIE_NAME)?.value;
  if (!token) return;
  revokeAdminSessionByHash(hashSessionToken(token));
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set({
    name: ADMIN_COOKIE_NAME,
    value: '',
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export function getClientIp(req: NextRequest): string {
  return resolveClientIp(req);
}

export function checkLoginRateLimit(ip: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  return checkLoginLockout(ip);
}

export function recordFailedLogin(ip: string): void {
  recordLoginFailure(ip);
}

export function clearLoginFailures(ip: string): void {
  clearDbLoginFailures(ip);
}