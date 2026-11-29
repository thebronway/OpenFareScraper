import { db } from './index';
import type { PublicScraperSettings, ScraperSettings } from '@/types';

export interface UpdateGuardrailsInput {
  minJitterMs: number;
  maxJitterMs: number;
  settleDelayMs: number;
  maxRequestsPerHour: number;
  maxRequestsPerDay: number;
  cooldownMinutes: number;
  browserRecycleScrapes: number;
  proxyUrl?: string | null;
}

function maskProxyUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const authPart = parsed.username ? '****:****@' : '';
    const portPart = parsed.port ? `:${parsed.port}` : '';
    return `${parsed.protocol}//${authPart}${parsed.hostname}${portPart}`;
  } catch {
    return '****';
  }
}

export function getSettings(): ScraperSettings {
  const row = db
    .prepare('SELECT * FROM settings WHERE id = 1')
    .get() as ScraperSettings;

  if (row.circuitBreakerUntil) {
    const expiresAt = Date.parse(row.circuitBreakerUntil);
    if (!Number.isNaN(expiresAt) && Date.now() >= expiresAt) {
      resetCircuitBreaker();
      return {
        ...row,
        circuitBreakerUntil: null,
        circuitBreakerReason: null,
      };
    }
  }

  return row;
}

export function getPublicSettings(): PublicScraperSettings {
  const s = getSettings();
  const circuitBreakerActive = Boolean(
    s.circuitBreakerUntil && Date.parse(s.circuitBreakerUntil) > Date.now()
  );

  return {
    adminUsername: s.adminUsername || 'admin',
    hasAdminPassword: Boolean(s.adminPasswordHash),
    sessionTtlDays: s.sessionTtlDays || 30,
    minJitterMs: s.minJitterMs,
    maxJitterMs: s.maxJitterMs,
    settleDelayMs: s.settleDelayMs,
    maxRequestsPerHour: s.maxRequestsPerHour,
    maxRequestsPerDay: s.maxRequestsPerDay,
    cooldownMinutes: s.cooldownMinutes,
    browserRecycleScrapes: s.browserRecycleScrapes,
    circuitBreakerActive,
    circuitBreakerUntil: circuitBreakerActive ? s.circuitBreakerUntil : null,
    circuitBreakerReason: circuitBreakerActive ? s.circuitBreakerReason : null,
    globalPaused: Boolean(s.globalPaused),
    globalPausedAt: s.globalPaused ? s.globalPausedAt : null,
    hasProxy: Boolean(s.proxyUrl),
    maskedProxyUrl: maskProxyUrl(s.proxyUrl),
    updatedAt: s.updatedAt,
  };
}

export function setInitialAdminPassword(
  passwordHash: string,
  username = 'admin'
): boolean {
  const now = new Date().toISOString();
  const result = db
    .prepare(
      `UPDATE settings
       SET adminUsername = ?, adminPasswordHash = ?, updatedAt = ?
       WHERE id = 1 AND adminPasswordHash IS NULL`
    )
    .run(username, passwordHash, now);

  return result.changes === 1;
}

export function updateAdminPassword(
  passwordHash: string,
  newSessionSecret: string,
  username?: string
): void {
  const now = new Date().toISOString();
  if (username) {
    db.prepare(
      `UPDATE settings
       SET adminUsername = ?, adminPasswordHash = ?, sessionSecret = ?, updatedAt = ?
       WHERE id = 1`
    ).run(username, passwordHash, newSessionSecret, now);
  } else {
    db.prepare(
      `UPDATE settings
       SET adminPasswordHash = ?, sessionSecret = ?, updatedAt = ?
       WHERE id = 1`
    ).run(passwordHash, newSessionSecret, now);
  }
}

export function updateAdminUsername(username: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE settings
     SET adminUsername = ?, updatedAt = ?
     WHERE id = 1`
  ).run(username, now);
}

export function updateSessionTtlDays(days: number): PublicScraperSettings {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE settings
     SET sessionTtlDays = ?, updatedAt = ?
     WHERE id = 1`
  ).run(days, now);
  return getPublicSettings();
}

export function updateGuardrails(input: UpdateGuardrailsInput): ScraperSettings {
  const current = getSettings();
  const nextProxy =
    input.proxyUrl === undefined
      ? current.proxyUrl
      : input.proxyUrl === ''
        ? null
        : input.proxyUrl;

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE settings
     SET minJitterMs = ?,
         maxJitterMs = ?,
         settleDelayMs = ?,
         maxRequestsPerHour = ?,
         maxRequestsPerDay = ?,
         cooldownMinutes = ?,
         browserRecycleScrapes = ?,
         proxyUrl = ?,
         updatedAt = ?
     WHERE id = 1`
  ).run(
    input.minJitterMs,
    input.maxJitterMs,
    input.settleDelayMs,
    input.maxRequestsPerHour,
    input.maxRequestsPerDay,
    input.cooldownMinutes,
    input.browserRecycleScrapes,
    nextProxy,
    now
  );

  return getSettings();
}

export function tripCircuitBreaker(reason: string): string {
  const current = getSettings();
  const until = new Date(
    Date.now() + current.cooldownMinutes * 60 * 1000
  ).toISOString();
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE settings
     SET circuitBreakerUntil = ?, circuitBreakerReason = ?, updatedAt = ?
     WHERE id = 1`
  ).run(until, reason, now);

  return until;
}

export function resetCircuitBreaker(): void {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE settings
     SET circuitBreakerUntil = NULL, circuitBreakerReason = NULL, updatedAt = ?
     WHERE id = 1`
  ).run(now);
}

export function setGlobalPaused(paused: boolean): PublicScraperSettings {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE settings
     SET globalPaused = ?,
         globalPausedAt = ?,
         updatedAt = ?
     WHERE id = 1`
  ).run(paused ? 1 : 0, paused ? now : null, now);

  return getPublicSettings();
}