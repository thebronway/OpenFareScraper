import { db } from './index';

const FREE_ATTEMPTS = 4;
const BASE_LOCKOUT_SECONDS = 30;
const MAX_LOCKOUT_SECONDS = 15 * 60; // 15 minutes
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

interface LoginAttemptRow {
  ipAddress: string;
  failedCount: number;
  lockedUntil: string | null;
  lastAttemptAt: string;
}

function pruneStaleAttempts(): void {
  const cutoffIso = new Date(Date.now() - RETENTION_MS).toISOString();
  db.prepare('DELETE FROM auth_login_attempts WHERE lastAttemptAt < ?').run(
    cutoffIso
  );
}

export function checkLoginLockout(ipAddress: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  pruneStaleAttempts();
  const row = db
    .prepare('SELECT * FROM auth_login_attempts WHERE ipAddress = ?')
    .get(ipAddress) as LoginAttemptRow | undefined;

  if (!row || !row.lockedUntil) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  const lockedUntilMs = Date.parse(row.lockedUntil);
  const nowMs = Date.now();
  if (Number.isNaN(lockedUntilMs) || nowMs >= lockedUntilMs) {
    return { allowed: true, retryAfterSeconds: 0 };
  }

  return {
    allowed: false,
    retryAfterSeconds: Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)),
  };
}

export function recordLoginFailure(ipAddress: string): {
  failedCount: number;
  lockedUntil: string | null;
} {
  pruneStaleAttempts();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  const existing = db
    .prepare('SELECT * FROM auth_login_attempts WHERE ipAddress = ?')
    .get(ipAddress) as LoginAttemptRow | undefined;

  const nextCount = (existing?.failedCount ?? 0) + 1;
  let lockedUntil: string | null = null;

  if (nextCount > FREE_ATTEMPTS) {
    const exponent = nextCount - FREE_ATTEMPTS - 1;
    const lockoutSeconds = Math.min(
      MAX_LOCKOUT_SECONDS,
      BASE_LOCKOUT_SECONDS * Math.pow(2, exponent)
    );
    lockedUntil = new Date(nowMs + lockoutSeconds * 1000).toISOString();
  }

  db.prepare(
    `INSERT INTO auth_login_attempts (ipAddress, failedCount, lockedUntil, lastAttemptAt)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(ipAddress) DO UPDATE SET
       failedCount = excluded.failedCount,
       lockedUntil = excluded.lockedUntil,
       lastAttemptAt = excluded.lastAttemptAt`
  ).run(ipAddress, nextCount, lockedUntil, nowIso);

  return { failedCount: nextCount, lockedUntil };
}

export function clearLoginFailures(ipAddress: string): void {
  db.prepare('DELETE FROM auth_login_attempts WHERE ipAddress = ?').run(
    ipAddress
  );
}