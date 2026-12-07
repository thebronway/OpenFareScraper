import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { db } from '@/db';
import { getAuthConfig } from '@/db/authConfig';
import { getSettings } from '@/db/settings';
import packageInfo from '../../../package.json';
import type { BackupApiKeyEntry, BackupScopeOptions, BackupScrapeLogEntry, OpenFareScraperBackupPayload } from './types';

export function exportBackupJson(
  scopes: BackupScopeOptions
): OpenFareScraperBackupPayload {
  const settings = getSettings();

  const payload: OpenFareScraperBackupPayload = {
    format: 'openfarescraper-backup',
    schemaVersion: 1,
    appVersion: packageInfo.version,
    exportedAt: new Date().toISOString(),
    scopes,
  };

  if (scopes.settings) {
    const authConfig = getAuthConfig();
    payload.settings = {
      minJitterMs: settings.minJitterMs,
      maxJitterMs: settings.maxJitterMs,
      settleDelayMs: settings.settleDelayMs,
      maxRequestsPerHour: settings.maxRequestsPerHour,
      maxRequestsPerDay: settings.maxRequestsPerDay,
      cooldownMinutes: settings.cooldownMinutes,
      browserRecycleScrapes: settings.browserRecycleScrapes,
      sessionDurationDays: authConfig.sessionDurationDays,
      githubSyncEnabled: Boolean(settings.githubSyncEnabled),
      timeFormat: settings.timeFormat === '24h' ? '24h' : '12h',
    };
  }

  if (scopes.secrets) {
    payload.secrets = {
      proxyUrl: settings.proxyUrl ?? null,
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
        `SELECT route, flightNumber, departureDate, cabinClass, fareTier, status,
                statusCode, itineraryCount, lowestPrice, currency, errorMessage,
                durationMs, queriedAt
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