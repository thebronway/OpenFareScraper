import crypto from 'crypto';
import type { NextRequest, NextResponse } from 'next/server';
import {
  createAdminSession,
  findActiveSessionByHash,
  revokeAdminSessionByHash,
  touchAdminSession,
} from '@/db/sessions';
import { getSettings } from '@/db/settings';

export const ADMIN_COOKIE_NAME = 'ofs_admin_session';
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_LOGIN_ATTEMPTS = 5;
const SESSION_TOUCH_INTERVAL_MS = 60 * 1000; // Throttle lastActiveAt writes to once per minute

interface LoginAttemptRecord {
  count: number;
  resetAt: number;
}

const loginAttempts = new Map<string, LoginAttemptRecord>();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex || keyHex.length !== 128) return false;

  const expectedBuffer = Buffer.from(keyHex, 'hex');
  const derivedBuffer = crypto.scryptSync(password, salt, 64);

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
  const settings = getSettings();
  if (!settings.adminPasswordHash) return null;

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
  const settings = getSettings();
  const ttlDays = Math.max(1, settings.sessionTtlDays || 30);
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

  const forwardedProto = req.headers.get('x-forwarded-proto');
  const isSecure =
    process.env.COOKIE_SECURE === 'true' || forwardedProto === 'https';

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
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

export function checkLoginRateLimit(ip: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry) return { allowed: true, retryAfterSeconds: 0 };

  if (now >= entry.resetAt) {
    loginAttempts.delete(ip);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (entry.count >= MAX_LOGIN_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function recordFailedLogin(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now >= entry.resetAt) {
    loginAttempts.set(ip, {
      count: 1,
      resetAt: now + LOGIN_WINDOW_MS,
    });
    return;
  }
  entry.count += 1;
}

export function clearLoginFailures(ip: string): void {
  loginAttempts.delete(ip);
}