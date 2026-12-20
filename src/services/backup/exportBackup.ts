import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { db } from '@/db';
import { authDb } from '@/db/auth';
import { connectionsDb } from '@/db/connections';
import { settingsDb } from '@/db/settings';
import packageInfo from '../../../package.json';
import type { BackupApiKeyEntry, BackupScopeOptions, BackupScrapeLogEntry, OpenFareScraperBackupPayload } from './types';

export function exportBackupJson(
  scopes: BackupScopeOptions
): OpenFareScraperBackupPayload {
  const settings = settingsDb.get();

  const payload: OpenFareScraperBackupPayload = {
    format: 'openfarescraper-backup',
    schemaVersion: 1,
    appVersion: packageInfo.version,
    exportedAt: new Date().toISOString(),
    scopes,
  };

  if (scopes.settings) {
    const authConfig = authDb.getConfig();
    payload.settings = {
      googleMinJitterMs: settings.googleMinJitterMs,
      googleMaxJitterMs: settings.googleMaxJitterMs,
      googleSettleDelayMs: settings.googleSettleDelayMs,
      googleMaxRequestsPerHour: settings.googleMaxRequestsPerHour,
      googleMaxRequestsPerDay: settings.googleMaxRequestsPerDay,
      googleCooldownMinutes: settings.googleCooldownMinutes,
      browserRecycleScrapes: settings.browserRecycleScrapes,
      scraperRoutingMode: settings.scraperRoutingMode,
      googleFailbackToKayak: Boolean(settings.googleFailbackToKayak),
      kayakAllowMajorOtas: Boolean(settings.kayakAllowMajorOtas),
      kayakAllowOtherOtas: Boolean(settings.kayakAllowOtherOtas),
      kayakMinJitterMs: settings.kayakMinJitterMs,
      kayakMaxJitterMs: settings.kayakMaxJitterMs,
      kayakSettleDelayMs: settings.kayakSettleDelayMs,
      kayakMaxRequestsPerHour: settings.kayakMaxRequestsPerHour,
      kayakMaxRequestsPerDay: settings.kayakMaxRequestsPerDay,
      kayakCooldownMinutes: settings.kayakCooldownMinutes,
      sessionDurationDays: authConfig.sessionDurationDays,
      githubSyncEnabled: Boolean(settings.githubSyncEnabled),
      timeFormat: settings.timeFormat === '24h' ? '24h' : '12h',
      connectionMode: settings.connectionMode,
    };
  }

  if (scopes.secrets) {
    // Addresses that cannot be decrypted with the current key are left out
    payload.secrets = {
      connections: connectionsDb
        .list()
        .filter((c) => c.proxyUrl)
        .map((c) => ({ name: c.name, proxyUrl: c.proxyUrl as string, enabled: c.enabled })),
    };
  }

  if (scopes.apiKeys) {
    const keyRows = db
      .prepare(
        `SELECT name, keyPrefix, keyHash, createdAt, lastUsedAt, revokedAt, totalRequests
         FROM api_keys
         ORDER BY id ASC`
      )
      .all() as BackupApiKeyEntry[];

    payload.apiKeys = keyRows;
  }

  if (scopes.logs) {
    const logRows = db
      .prepare(
        `SELECT provider, route, flightNumber, departureDate, returnDate, cabinClass, fareTier,
                passengers, carryOnBags, checkedBags, status,
                statusCode, itineraryCount, lowestPrice, currency, errorMessage,
                durationMs, pageLoads, connectionName, queriedAt
         FROM scrape_logs
         ORDER BY queriedAt DESC, id DESC
         LIMIT 500`
      )
      .all() as BackupScrapeLogEntry[];

    payload.scrapeLogs = logRows;
  }

  return payload;
}

export interface SqliteSnapshotHandle {
  filePath: string;
  cleanup: () => void;
}

export function createSqliteSnapshotFile(): SqliteSnapshotHandle {
  const token = crypto.randomBytes(8).toString('hex');
  const filePath = path.join(os.tmpdir(), `openfarescraper-snapshot-${token}.db`);
  const escapedPath = filePath.replace(/'/g, "''");

  db.exec(`VACUUM INTO '${escapedPath}'`);

  const cleanup = () => {
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // Best-effort temp file cleanup
    }
  };

  return { filePath, cleanup };
}