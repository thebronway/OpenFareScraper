import { db } from './index';
import { getAuthConfig } from './authConfig';
import { getReleaseSyncState } from './releaseSync';
import { decryptIfEncrypted, encryptIfPlaintext } from '@/services/crypto';
import type { PublicScraperSettings, ScraperSettings, TimeFormat } from '@/types';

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

  const decryptedProxyUrl = decryptIfEncrypted(row.proxyUrl);

  if (row.circuitBreakerUntil) {
    const expiresAt = Date.parse(row.circuitBreakerUntil);
    if (!Number.isNaN(expiresAt) && Date.now() >= expiresAt) {
      resetCircuitBreaker();
      return {
        ...row,
        proxyUrl: decryptedProxyUrl,
        circuitBreakerUntil: null,
        circuitBreakerReason: null,
      };
    }
  }

  return {
    ...row,
    proxyUrl: decryptedProxyUrl,
  };
}

export function getPublicSettings(): PublicScraperSettings {
  const s = getSettings();
  const auth = getAuthConfig();
  const releaseSync = getReleaseSyncState();
  const circuitBreakerActive = Boolean(
    s.circuitBreakerUntil && Date.parse(s.circuitBreakerUntil) > Date.now()
  );

  return {
    adminUsername: auth.username || 'admin',
    hasAdminPassword: Boolean(auth.passwordHash),
    sessionTtlDays: auth.sessionDurationDays || 30,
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
    updateCheckEnabled: Boolean(s.githubSyncEnabled),
    onboardingCompleted: Boolean(s.onboardingCompleted),
    timeFormat: s.timeFormat === '24h' ? '24h' : '12h',
    lastUpdateCheckAt: releaseSync.lastCheckedAt ?? null,
    latestVersion: releaseSync.latestVersion ?? null,
    updatedAt: s.updatedAt,
  };
}

export function updateGuardrails(input: UpdateGuardrailsInput): ScraperSettings {
  const current = getSettings();
  const nextProxy =
    input.proxyUrl === undefined
      ? current.proxyUrl
      : input.proxyUrl === ''
        ? null
        : input.proxyUrl;
  const encryptedProxy = encryptIfPlaintext(nextProxy);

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
    encryptedProxy,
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

export function setGithubSyncEnabled(enabled: boolean): PublicScraperSettings {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE settings
     SET githubSyncEnabled = ?, updatedAt = ?
     WHERE id = 1`
  ).run(enabled ? 1 : 0, now);

  return getPublicSettings();
}

export function setOnboardingCompleted(completed: boolean): PublicScraperSettings {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE settings
     SET onboardingCompleted = ?, updatedAt = ?
     WHERE id = 1`
  ).run(completed ? 1 : 0, now);

  return getPublicSettings();
}

export function setTimeFormat(timeFormat: TimeFormat): PublicScraperSettings {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE settings
     SET timeFormat = ?, updatedAt = ?
     WHERE id = 1`
  ).run(timeFormat, now);

  return getPublicSettings();
}