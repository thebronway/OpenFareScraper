import { db } from './index';
import { authDb } from './auth';
import { connectionCooldownsDb } from './connectionCooldowns';
import { connectionsDb } from './connections';
import { buildConnectionsStatus } from '@/services/connections/connectionStatus';
import { releaseSyncDb } from './releaseSync';
import type { ConnectionMode, PublicScraperSettings, ScraperRoutingMode, ScraperSettings, TimeFormat } from '@/types';

export interface UpdateGuardrailsInput {
  googleMinJitterMs: number;
  googleMaxJitterMs: number;
  googleSettleDelayMs: number;
  googleMaxRequestsPerHour: number;
  googleMaxRequestsPerDay: number;
  googleCooldownMinutes: number;
  browserRecycleScrapes: number;
  scraperRoutingMode?: ScraperRoutingMode;
  googleFailbackToKayak?: boolean;
  kayakAllowMajorOtas?: boolean;
  kayakAllowOtherOtas?: boolean;
  kayakMinJitterMs?: number;
  kayakMaxJitterMs?: number;
  kayakSettleDelayMs?: number;
  kayakMaxRequestsPerHour?: number;
  kayakMaxRequestsPerDay?: number;
  kayakCooldownMinutes?: number;
}

export const settingsDb = {
  get(): ScraperSettings {
    const row = db
      .prepare('SELECT * FROM settings WHERE id = 1')
      .get() as ScraperSettings;

    let googleCircuitBreakerUntil = row.googleCircuitBreakerUntil;
    let googleCircuitBreakerReason = row.googleCircuitBreakerReason;
    let kayakCircuitBreakerUntil = row.kayakCircuitBreakerUntil;
    let kayakCircuitBreakerReason = row.kayakCircuitBreakerReason;

    if (googleCircuitBreakerUntil) {
      const expiresAt = Date.parse(googleCircuitBreakerUntil);
      if (!Number.isNaN(expiresAt) && Date.now() >= expiresAt) {
        this.resetGoogleCircuitBreaker();
        googleCircuitBreakerUntil = null;
        googleCircuitBreakerReason = null;
      }
    }

    if (kayakCircuitBreakerUntil) {
      const expiresAt = Date.parse(kayakCircuitBreakerUntil);
      if (!Number.isNaN(expiresAt) && Date.now() >= expiresAt) {
        this.resetKayakCircuitBreaker();
        kayakCircuitBreakerUntil = null;
        kayakCircuitBreakerReason = null;
      }
    }

    return {
      ...row,
      connectionMode:
        row.connectionMode === 'always_proxy' ? 'always_proxy' : 'proxy_when_blocked',
      googleCircuitBreakerUntil,
      googleCircuitBreakerReason,
      kayakCircuitBreakerUntil,
      kayakCircuitBreakerReason,
    };
  },

  getPublic(): PublicScraperSettings {
    const s = this.get();
    const auth = authDb.getConfig();
    const releaseSync = releaseSyncDb.getState();
    const googleCircuitBreakerActive = Boolean(
      s.googleCircuitBreakerUntil &&
        Date.parse(s.googleCircuitBreakerUntil) > Date.now()
    );
    const kayakCircuitBreakerActive = Boolean(
      s.kayakCircuitBreakerUntil &&
        Date.parse(s.kayakCircuitBreakerUntil) > Date.now()
    );

    return {
      adminUsername: auth.username || 'admin',
      hasAdminPassword: Boolean(auth.passwordHash),
      sessionTtlDays: auth.sessionDurationDays || 30,
      googleMinJitterMs: s.googleMinJitterMs,
      googleMaxJitterMs: s.googleMaxJitterMs,
      googleSettleDelayMs: s.googleSettleDelayMs,
      googleMaxRequestsPerHour: s.googleMaxRequestsPerHour,
      googleMaxRequestsPerDay: s.googleMaxRequestsPerDay,
      googleCooldownMinutes: s.googleCooldownMinutes,
      browserRecycleScrapes: s.browserRecycleScrapes,
      googleCircuitBreakerActive,
      googleCircuitBreakerUntil: googleCircuitBreakerActive
        ? s.googleCircuitBreakerUntil
        : null,
      googleCircuitBreakerReason: googleCircuitBreakerActive
        ? s.googleCircuitBreakerReason
        : null,
      scraperRoutingMode: s.scraperRoutingMode || 'us_ca_google_else_kayak',
      googleFailbackToKayak: Boolean(s.googleFailbackToKayak),
      kayakAllowMajorOtas: Boolean(s.kayakAllowMajorOtas),
      kayakAllowOtherOtas: Boolean(s.kayakAllowOtherOtas),
      kayakMinJitterMs: s.kayakMinJitterMs,
      kayakMaxJitterMs: s.kayakMaxJitterMs,
      kayakSettleDelayMs: s.kayakSettleDelayMs,
      kayakMaxRequestsPerHour: s.kayakMaxRequestsPerHour,
      kayakMaxRequestsPerDay: s.kayakMaxRequestsPerDay,
      kayakCooldownMinutes: s.kayakCooldownMinutes,
      kayakCircuitBreakerActive,
      kayakCircuitBreakerUntil: kayakCircuitBreakerActive
        ? s.kayakCircuitBreakerUntil
        : null,
      kayakCircuitBreakerReason: kayakCircuitBreakerActive
        ? s.kayakCircuitBreakerReason
        : null,
      globalPaused: Boolean(s.globalPaused),
      globalPausedAt: s.globalPaused ? s.globalPausedAt : null,
      connectionMode: s.connectionMode,
      connections: connectionsDb.listPublic(),
      connectionStatus: buildConnectionsStatus(
        s.connectionMode,
        connectionsDb.list(),
        connectionCooldownsDb.listActive()
      ),
      updateCheckEnabled: Boolean(s.githubSyncEnabled),
      onboardingCompleted: Boolean(s.onboardingCompleted),
      timeFormat: s.timeFormat === '24h' ? '24h' : '12h',
      lastUpdateCheckAt: releaseSync.lastCheckedAt ?? null,
      latestVersion: releaseSync.latestVersion ?? null,
      updatedAt: s.updatedAt,
    };
  },

  updateGuardrails(input: UpdateGuardrailsInput): ScraperSettings {
    const current = this.get();
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE settings
       SET googleMinJitterMs = ?,
           googleMaxJitterMs = ?,
           googleSettleDelayMs = ?,
           googleMaxRequestsPerHour = ?,
           googleMaxRequestsPerDay = ?,
           googleCooldownMinutes = ?,
           browserRecycleScrapes = ?,
           scraperRoutingMode = ?,
           googleFailbackToKayak = ?,
           kayakAllowMajorOtas = ?,
           kayakAllowOtherOtas = ?,
           kayakMinJitterMs = ?,
           kayakMaxJitterMs = ?,
           kayakSettleDelayMs = ?,
           kayakMaxRequestsPerHour = ?,
           kayakMaxRequestsPerDay = ?,
           kayakCooldownMinutes = ?,
           updatedAt = ?
       WHERE id = 1`
    ).run(
      input.googleMinJitterMs,
      input.googleMaxJitterMs,
      input.googleSettleDelayMs,
      input.googleMaxRequestsPerHour,
      input.googleMaxRequestsPerDay,
      input.googleCooldownMinutes,
      input.browserRecycleScrapes,
      input.scraperRoutingMode ?? current.scraperRoutingMode,
      input.googleFailbackToKayak === undefined
        ? current.googleFailbackToKayak
        : input.googleFailbackToKayak
          ? 1
          : 0,
      input.kayakAllowMajorOtas === undefined
        ? current.kayakAllowMajorOtas
        : input.kayakAllowMajorOtas
          ? 1
          : 0,
      input.kayakAllowOtherOtas === undefined
        ? current.kayakAllowOtherOtas
        : input.kayakAllowOtherOtas
          ? 1
          : 0,
      input.kayakMinJitterMs ?? current.kayakMinJitterMs,
      input.kayakMaxJitterMs ?? current.kayakMaxJitterMs,
      input.kayakSettleDelayMs ?? current.kayakSettleDelayMs,
      input.kayakMaxRequestsPerHour ?? current.kayakMaxRequestsPerHour,
      input.kayakMaxRequestsPerDay ?? current.kayakMaxRequestsPerDay,
      input.kayakCooldownMinutes ?? current.kayakCooldownMinutes,
      now
    );

    return this.get();
  },

  tripGoogleCircuitBreaker(reason: string, durationMinutes?: number): string {
    const current = this.get();
    const effectiveMinutes =
      typeof durationMinutes === 'number' &&
      Number.isFinite(durationMinutes) &&
      durationMinutes > 0
        ? Math.min(
            current.googleCooldownMinutes,
            Math.max(1, Math.round(durationMinutes))
          )
        : current.googleCooldownMinutes;
    const until = new Date(
      Date.now() + effectiveMinutes * 60 * 1000
    ).toISOString();
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE settings
       SET googleCircuitBreakerUntil = ?, googleCircuitBreakerReason = ?, updatedAt = ?
       WHERE id = 1`
    ).run(until, reason, now);

    return until;
  },

  resetGoogleCircuitBreaker(): void {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE settings
       SET googleCircuitBreakerUntil = NULL, googleCircuitBreakerReason = NULL, updatedAt = ?
       WHERE id = 1`
    ).run(now);
  },

  tripKayakCircuitBreaker(reason: string, durationMinutes?: number): string {
    const current = this.get();
    const effectiveMinutes =
      typeof durationMinutes === 'number' &&
      Number.isFinite(durationMinutes) &&
      durationMinutes > 0
        ? Math.min(
            current.kayakCooldownMinutes,
            Math.max(1, Math.round(durationMinutes))
          )
        : current.kayakCooldownMinutes;
    const until = new Date(
      Date.now() + effectiveMinutes * 60 * 1000
    ).toISOString();
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE settings
       SET kayakCircuitBreakerUntil = ?, kayakCircuitBreakerReason = ?, updatedAt = ?
       WHERE id = 1`
    ).run(until, reason, now);

    return until;
  },

  resetKayakCircuitBreaker(): void {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE settings
       SET kayakCircuitBreakerUntil = NULL, kayakCircuitBreakerReason = NULL, updatedAt = ?
       WHERE id = 1`
    ).run(now);
  },

  setGlobalPaused(paused: boolean): PublicScraperSettings {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE settings
       SET globalPaused = ?,
           globalPausedAt = ?,
           updatedAt = ?
       WHERE id = 1`
    ).run(paused ? 1 : 0, paused ? now : null, now);

    return this.getPublic();
  },

  setGithubSyncEnabled(enabled: boolean): PublicScraperSettings {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE settings
       SET githubSyncEnabled = ?, updatedAt = ?
       WHERE id = 1`
    ).run(enabled ? 1 : 0, now);

    return this.getPublic();
  },

  setOnboardingCompleted(completed: boolean): PublicScraperSettings {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE settings
       SET onboardingCompleted = ?, updatedAt = ?
       WHERE id = 1`
    ).run(completed ? 1 : 0, now);

    return this.getPublic();
  },

  setConnectionMode(connectionMode: ConnectionMode): PublicScraperSettings {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE settings
       SET connectionMode = ?, updatedAt = ?
       WHERE id = 1`
    ).run(connectionMode, now);

    return this.getPublic();
  },

  setTimeFormat(timeFormat: TimeFormat): PublicScraperSettings {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE settings
       SET timeFormat = ?, updatedAt = ?
       WHERE id = 1`
    ).run(timeFormat, now);

    return this.getPublic();
  },
};