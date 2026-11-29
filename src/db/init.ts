import crypto from 'crypto';
import type Database from 'better-sqlite3';
import { SCHEMA_SQL } from './schema';

function hashBootstrapPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derivedKey}`;
}

export function initializeDatabase(database: Database.Database): void {
  database.exec(SCHEMA_SQL);

  const apiKeyColumns = database
    .prepare('PRAGMA table_info(api_keys)')
    .all() as Array<{ name: string }>;

  if (!apiKeyColumns.some((col) => col.name === 'totalRequests')) {
    database.exec(
      `ALTER TABLE api_keys ADD COLUMN totalRequests INTEGER NOT NULL DEFAULT 0;`
    );
    database.exec(
      `UPDATE api_keys
       SET totalRequests = (
         SELECT COUNT(*)
         FROM scrape_logs
         WHERE scrape_logs.apiKeyId = api_keys.id
           AND scrape_logs.status != 'RateLimited'
       );`
    );
  }

  const settingsColumns = database
    .prepare('PRAGMA table_info(settings)')
    .all() as Array<{ name: string }>;

  if (!settingsColumns.some((col) => col.name === 'globalPaused')) {
    database.exec(
      `ALTER TABLE settings ADD COLUMN globalPaused INTEGER NOT NULL DEFAULT 0;`
    );
  }

  if (!settingsColumns.some((col) => col.name === 'globalPausedAt')) {
    database.exec(
      `ALTER TABLE settings ADD COLUMN globalPausedAt TEXT;`
    );
  }

  if (!settingsColumns.some((col) => col.name === 'browserRecycleScrapes')) {
    database.exec(
      `ALTER TABLE settings ADD COLUMN browserRecycleScrapes INTEGER NOT NULL DEFAULT 100;`
    );
  }

  if (!settingsColumns.some((col) => col.name === 'adminUsername')) {
    database.exec(
      `ALTER TABLE settings ADD COLUMN adminUsername TEXT NOT NULL DEFAULT 'admin';`
    );
  }

  if (!settingsColumns.some((col) => col.name === 'sessionTtlDays')) {
    database.exec(
      `ALTER TABLE settings ADD COLUMN sessionTtlDays INTEGER NOT NULL DEFAULT 30;`
    );
  }

  if (!settingsColumns.some((col) => col.name === 'updateCheckEnabled')) {
    database.exec(
      `ALTER TABLE settings ADD COLUMN updateCheckEnabled INTEGER NOT NULL DEFAULT 1;`
    );
  }

  if (!settingsColumns.some((col) => col.name === 'lastUpdateCheckAt')) {
    database.exec(
      `ALTER TABLE settings ADD COLUMN lastUpdateCheckAt TEXT;`
    );
  }

  if (!settingsColumns.some((col) => col.name === 'latestVersion')) {
    database.exec(
      `ALTER TABLE settings ADD COLUMN latestVersion TEXT;`
    );
  }

  if (!settingsColumns.some((col) => col.name === 'cachedAnnouncements')) {
    database.exec(
      `ALTER TABLE settings ADD COLUMN cachedAnnouncements TEXT;`
    );
  }

  if (!settingsColumns.some((col) => col.name === 'dismissedUpdateVersion')) {
    database.exec(
      `ALTER TABLE settings ADD COLUMN dismissedUpdateVersion TEXT;`
    );
  }

  if (!settingsColumns.some((col) => col.name === 'dismissedUpdateUntil')) {
    database.exec(
      `ALTER TABLE settings ADD COLUMN dismissedUpdateUntil TEXT;`
    );
  }

  if (!settingsColumns.some((col) => col.name === 'dismissedAnnouncementIds')) {
    database.exec(
      `ALTER TABLE settings ADD COLUMN dismissedAnnouncementIds TEXT;`
    );
  }

  const envUsername = process.env.ADMIN_USERNAME?.trim();
  const validEnvUsername =
    envUsername && /^[A-Za-z0-9._-]{3,32}$/.test(envUsername)
      ? envUsername
      : null;
  const envPassword = process.env.ADMIN_PASSWORD?.trim();
  const validEnvPassword =
    envPassword && envPassword.length >= 8 ? envPassword : null;

  const existing = database
    .prepare('SELECT id FROM settings WHERE id = 1')
    .get() as { id: number } | undefined;

  if (!existing) {
    const sessionSecret = crypto.randomBytes(32).toString('hex');
    const adminUsername = validEnvUsername ?? 'admin';
    const adminPasswordHash = validEnvPassword
      ? hashBootstrapPassword(validEnvPassword)
      : null;

    const now = new Date().toISOString();

    database
      .prepare(
        `INSERT INTO settings (
          id,
          adminUsername,
          adminPasswordHash,
          sessionSecret,
          sessionTtlDays,
          minJitterMs,
          maxJitterMs,
          settleDelayMs,
          maxRequestsPerHour,
          maxRequestsPerDay,
          cooldownMinutes,
          browserRecycleScrapes,
          circuitBreakerUntil,
          circuitBreakerReason,
          globalPaused,
          globalPausedAt,
          proxyUrl,
          updateCheckEnabled,
          lastUpdateCheckAt,
          latestVersion,
          cachedAnnouncements,
          dismissedUpdateVersion,
          dismissedUpdateUntil,
          dismissedAnnouncementIds,
          updatedAt
        ) VALUES (1, ?, ?, ?, 30, 4000, 9000, 2500, 20, 150, 60, 100, NULL, NULL, 0, NULL, NULL, 1, NULL, NULL, '[]', NULL, NULL, '[]', ?)`
      )
      .run(adminUsername, adminPasswordHash, sessionSecret, now);
  } else if (validEnvUsername || validEnvPassword) {
    // Container environment variable recovery/override: reset credentials and invalidate all existing sessions
    const now = new Date().toISOString();
    const rotatedSecret = crypto.randomBytes(32).toString('hex');

    if (validEnvUsername && validEnvPassword) {
      database
        .prepare(
          `UPDATE settings
           SET adminUsername = ?, adminPasswordHash = ?, sessionSecret = ?, updatedAt = ?
           WHERE id = 1`
        )
        .run(
          validEnvUsername,
          hashBootstrapPassword(validEnvPassword),
          rotatedSecret,
          now
        );
    } else if (validEnvUsername) {
      database
        .prepare(
          `UPDATE settings
           SET adminUsername = ?, sessionSecret = ?, updatedAt = ?
           WHERE id = 1`
        )
        .run(validEnvUsername, rotatedSecret, now);
    } else if (validEnvPassword) {
      database
        .prepare(
          `UPDATE settings
           SET adminPasswordHash = ?, sessionSecret = ?, updatedAt = ?
           WHERE id = 1`
        )
        .run(hashBootstrapPassword(validEnvPassword), rotatedSecret, now);
    }

    database.prepare('DELETE FROM admin_sessions').run();
  }
}