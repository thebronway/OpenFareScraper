import crypto from 'crypto';
import type Database from 'better-sqlite3';
import { SCHEMA_SQL } from './schema';

function hashBootstrapPassword(password: string): {
  passwordHash: string;
  passwordSalt: string;
} {
  const passwordSalt = crypto.randomBytes(16).toString('hex');
  const passwordHash = crypto.scryptSync(password, passwordSalt, 64).toString('hex');
  return { passwordHash, passwordSalt };
}

export function initializeDatabase(database: Database.Database): void {
  database.exec(SCHEMA_SQL);

  const now = new Date().toISOString();

  database
    .prepare(
      `INSERT OR IGNORE INTO settings (
        id,
        googleMinJitterMs,
        googleMaxJitterMs,
        googleSettleDelayMs,
        googleMaxRequestsPerHour,
        googleMaxRequestsPerDay,
        googleCooldownMinutes,
        browserRecycleScrapes,
        googleCircuitBreakerUntil,
        googleCircuitBreakerReason,
        scraperRoutingMode,
        googleFailbackToKayak,
        kayakAllowMajorOtas,
        kayakAllowOtherOtas,
        kayakMinJitterMs,
        kayakMaxJitterMs,
        kayakSettleDelayMs,
        kayakMaxRequestsPerHour,
        kayakMaxRequestsPerDay,
        kayakCooldownMinutes,
        kayakCircuitBreakerUntil,
        kayakCircuitBreakerReason,
        globalPaused,
        globalPausedAt,
        proxyUrl,
        githubSyncEnabled,
        onboardingCompleted,
        timeFormat,
        updatedAt
      ) VALUES (1, 4000, 9000, 2500, 20, 150, 60, 100, NULL, NULL, 'us_ca_google_else_kayak', 1, 0, 0, 5000, 12000, 3500, 15, 100, 90, NULL, NULL, 0, NULL, NULL, 1, 0, '12h', ?)`
    )
    .run(now);

  database
    .prepare(
      `INSERT OR IGNORE INTO auth_config (
        id,
        username,
        passwordHash,
        passwordSalt,
        sessionDurationDays,
        updatedAt
      ) VALUES (1, 'admin', NULL, NULL, 30, ?)`
    )
    .run(now);

  database
    .prepare(
      `INSERT OR IGNORE INTO release_sync_state (
        id,
        latestVersion,
        announcementsJson,
        lastCheckedAt,
        lastSyncStatus,
        dismissedUpdateVersion,
        dismissedUpdateUntil,
        dismissedAnnouncementIds
      ) VALUES (1, NULL, '[]', NULL, 'never', NULL, NULL, '[]')`
    )
    .run();

  const envUsername = process.env.ADMIN_USERNAME?.trim();
  const validEnvUsername =
    envUsername && /^[A-Za-z0-9._-]{3,32}$/.test(envUsername)
      ? envUsername
      : null;
  const envPassword = process.env.ADMIN_PASSWORD?.trim();
  const validEnvPassword =
    envPassword && envPassword.length >= 8 ? envPassword : null;

  if (validEnvUsername || validEnvPassword) {
    // Container environment variable recovery/override: reset credentials and invalidate all existing sessions
    if (validEnvUsername && validEnvPassword) {
      const { passwordHash, passwordSalt } = hashBootstrapPassword(validEnvPassword);
      database
        .prepare(
          `UPDATE auth_config
           SET username = ?, passwordHash = ?, passwordSalt = ?, updatedAt = ?
           WHERE id = 1`
        )
        .run(validEnvUsername, passwordHash, passwordSalt, now);
    } else if (validEnvUsername) {
      database
        .prepare(
          `UPDATE auth_config
           SET username = ?, updatedAt = ?
           WHERE id = 1`
        )
        .run(validEnvUsername, now);
    } else if (validEnvPassword) {
      const { passwordHash, passwordSalt } = hashBootstrapPassword(validEnvPassword);
      database
        .prepare(
          `UPDATE auth_config
           SET passwordHash = ?, passwordSalt = ?, updatedAt = ?
           WHERE id = 1`
        )
        .run(passwordHash, passwordSalt, now);
    }

    database.prepare('DELETE FROM admin_sessions').run();
  }
}