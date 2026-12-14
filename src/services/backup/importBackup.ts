import { db } from '@/db';
import { pruneScrapeLogs } from '@/db/logs';
import { encryptIfPlaintext } from '@/services/crypto';
import { isValidSafeProxyUrl } from '@/utils/ssrfValidation';
import type { BackupImportSummary } from './types';

const ALLOWED_SETTINGS_COLUMNS = new Set([
  'googleMinJitterMs',
  'googleMaxJitterMs',
  'googleSettleDelayMs',
  'googleMaxRequestsPerHour',
  'googleMaxRequestsPerDay',
  'googleCooldownMinutes',
  'browserRecycleScrapes',
  'scraperRoutingMode',
  'googleFailbackToKayak',
  'kayakAllowMajorOtas',
  'kayakAllowOtherOtas',
  'kayakMinJitterMs',
  'kayakMaxJitterMs',
  'kayakSettleDelayMs',
  'kayakMaxRequestsPerHour',
  'kayakMaxRequestsPerDay',
  'kayakCooldownMinutes',
  'githubSyncEnabled',
  'timeFormat',
]);

const VALID_ROUTING_MODES = new Set([
  'us_ca_google_else_kayak',
  'google_only',
  'kayak_only',
  'both',
]);

const ALLOWED_API_KEY_COLUMNS = new Set([
  'name',
  'keyPrefix',
  'keyHash',
  'createdAt',
  'lastUsedAt',
  'revokedAt',
  'totalRequests',
]);

const ALLOWED_SCRAPE_LOG_COLUMNS = new Set([
  'provider',
  'route',
  'flightNumber',
  'departureDate',
  'returnDate',
  'cabinClass',
  'fareTier',
  'passengers',
  'carryOnBags',
  'checkedBags',
  'status',
  'statusCode',
  'itineraryCount',
  'lowestPrice',
  'currency',
  'errorMessage',
  'durationMs',
  'queriedAt',
]);

const MAX_RETAINED_LOGS = 500;
const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/i;
const VALID_SESSION_TTLS = new Set([1, 7, 14, 30, 90]);

function getTableColumns(tableName: 'settings' | 'api_keys' | 'scrape_logs'): Set<string> {
  const rows = db
    .prepare(`PRAGMA table_info(${tableName})`)
    .all() as Array<{ name: string }>;
  return new Set(rows.map((r) => r.name));
}

function isValidProxyScheme(value: string): boolean {
  return isValidSafeProxyUrl(value);
}

function clampInt(
  raw: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function importBackupJson(rawPayload: unknown): BackupImportSummary {
  if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
    throw new Error('Backup payload must be a JSON object.');
  }

  const obj = rawPayload as Record<string, unknown>;
  if (obj.format !== 'openfarescraper-backup') {
    throw new Error(
      'Unsupported backup format. Expected format: "openfarescraper-backup".'
    );
  }

  const hasSettings = Boolean(
    obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)
  );
  const hasSecrets = Boolean(
    obj.secrets && typeof obj.secrets === 'object' && !Array.isArray(obj.secrets)
  );
  const hasApiKeys = Array.isArray(obj.apiKeys);
  const hasLogs = Array.isArray(obj.scrapeLogs);

  if (!hasSettings && !hasSecrets && !hasApiKeys && !hasLogs) {
    throw new Error(
      'Backup file does not contain settings, secrets, API keys, or scrape logs.'
    );
  }

  const summary: BackupImportSummary = {
    settingsUpdated: false,
    secretsImported: 0,
    apiKeysImported: 0,
    scrapeLogsImported: 0,
    strippedUnknownFields: 0,
    warnings: [],
  };

  const settingsTableCols = getTableColumns('settings');
  const apiKeyTableCols = getTableColumns('api_keys');
  const scrapeLogTableCols = getTableColumns('scrape_logs');

  const runImport = db.transaction(() => {
    const now = new Date().toISOString();

    // 1. Settings & Secrets (never touches auth_config username/password or passkeys)
    const updates: Record<string, unknown> = {};
    let importedSessionDurationDays: number | null = null;

    if (hasSettings) {
      const rawSettings = obj.settings as Record<string, unknown>;
      for (const [key, val] of Object.entries(rawSettings)) {
        // Map legacy v0.5.3 sessionTtlDays and v0.5.4+ sessionDurationDays to auth_config
        if (key === 'sessionTtlDays' || key === 'sessionDurationDays') {
          const ttl = Number(val);
          importedSessionDurationDays = VALID_SESSION_TTLS.has(ttl) ? ttl : 30;
          continue;
        }

        // Map legacy pre-v0.6.3 unprefixed Google guardrail & sync keys
        const legacyKeyMap: Record<string, string> = {
          updateCheckEnabled: 'githubSyncEnabled',
          minJitterMs: 'googleMinJitterMs',
          maxJitterMs: 'googleMaxJitterMs',
          settleDelayMs: 'googleSettleDelayMs',
          maxRequestsPerHour: 'googleMaxRequestsPerHour',
          maxRequestsPerDay: 'googleMaxRequestsPerDay',
          cooldownMinutes: 'googleCooldownMinutes',
        };
        const normalizedKey = legacyKeyMap[key] ?? key;

        if (
          !ALLOWED_SETTINGS_COLUMNS.has(normalizedKey) ||
          !settingsTableCols.has(normalizedKey)
        ) {
          summary.strippedUnknownFields += 1;
          continue;
        }

        switch (normalizedKey) {
          case 'googleMinJitterMs':
            updates.googleMinJitterMs = clampInt(val, 500, 60000, 4000);
            break;
          case 'googleMaxJitterMs':
            updates.googleMaxJitterMs = clampInt(val, 500, 120000, 9000);
            break;
          case 'googleSettleDelayMs':
            updates.googleSettleDelayMs = clampInt(val, 500, 30000, 2500);
            break;
          case 'googleMaxRequestsPerHour':
            updates.googleMaxRequestsPerHour = clampInt(val, 1, 500, 20);
            break;
          case 'googleMaxRequestsPerDay':
            updates.googleMaxRequestsPerDay = clampInt(val, 1, 5000, 150);
            break;
          case 'googleCooldownMinutes':
            updates.googleCooldownMinutes = clampInt(val, 1, 1440, 60);
            break;
          case 'browserRecycleScrapes':
            updates.browserRecycleScrapes = clampInt(val, 10, 1000, 100);
            break;
          case 'scraperRoutingMode':
            updates.scraperRoutingMode =
              typeof val === 'string' && VALID_ROUTING_MODES.has(val)
                ? val
                : 'us_ca_google_else_kayak';
            break;
          case 'googleFailbackToKayak':
            updates.googleFailbackToKayak = val ? 1 : 0;
            break;
          case 'kayakAllowMajorOtas':
            updates.kayakAllowMajorOtas = val ? 1 : 0;
            break;
          case 'kayakAllowOtherOtas':
            updates.kayakAllowOtherOtas = val ? 1 : 0;
            break;
          case 'kayakMinJitterMs':
            updates.kayakMinJitterMs = clampInt(val, 500, 60000, 5000);
            break;
          case 'kayakMaxJitterMs':
            updates.kayakMaxJitterMs = clampInt(val, 500, 120000, 12000);
            break;
          case 'kayakSettleDelayMs':
            updates.kayakSettleDelayMs = clampInt(val, 500, 30000, 3500);
            break;
          case 'kayakMaxRequestsPerHour':
            updates.kayakMaxRequestsPerHour = clampInt(val, 1, 500, 15);
            break;
          case 'kayakMaxRequestsPerDay':
            updates.kayakMaxRequestsPerDay = clampInt(val, 1, 5000, 100);
            break;
          case 'kayakCooldownMinutes':
            updates.kayakCooldownMinutes = clampInt(val, 1, 1440, 90);
            break;
          case 'githubSyncEnabled':
            updates.githubSyncEnabled = val ? 1 : 0;
            break;
          case 'timeFormat':
            updates.timeFormat = val === '24h' ? '24h' : '12h';
            break;
        }
      }

      if (
        typeof updates.googleMinJitterMs === 'number' &&
        typeof updates.googleMaxJitterMs === 'number' &&
        updates.googleMaxJitterMs < updates.googleMinJitterMs
      ) {
        updates.googleMaxJitterMs = updates.googleMinJitterMs;
        summary.warnings.push(
          'Adjusted googleMaxJitterMs to match googleMinJitterMs so max >= min.'
        );
      }

      if (
        typeof updates.googleMaxRequestsPerHour === 'number' &&
        typeof updates.googleMaxRequestsPerDay === 'number' &&
        updates.googleMaxRequestsPerDay < updates.googleMaxRequestsPerHour
      ) {
        updates.googleMaxRequestsPerDay = updates.googleMaxRequestsPerHour;
        summary.warnings.push(
          'Adjusted googleMaxRequestsPerDay to match googleMaxRequestsPerHour so daily >= hourly.'
        );
      }

      if (
        typeof updates.kayakMinJitterMs === 'number' &&
        typeof updates.kayakMaxJitterMs === 'number' &&
        updates.kayakMaxJitterMs < updates.kayakMinJitterMs
      ) {
        updates.kayakMaxJitterMs = updates.kayakMinJitterMs;
        summary.warnings.push(
          'Adjusted kayakMaxJitterMs to match kayakMinJitterMs so max >= min.'
        );
      }

      if (
        typeof updates.kayakMaxRequestsPerHour === 'number' &&
        typeof updates.kayakMaxRequestsPerDay === 'number' &&
        updates.kayakMaxRequestsPerDay < updates.kayakMaxRequestsPerHour
      ) {
        updates.kayakMaxRequestsPerDay = updates.kayakMaxRequestsPerHour;
        summary.warnings.push(
          'Adjusted kayakMaxRequestsPerDay to match kayakMaxRequestsPerHour so daily >= hourly.'
        );
      }
    }

    if (hasSecrets) {
      const rawSecrets = obj.secrets as Record<string, unknown>;
      for (const [key, val] of Object.entries(rawSecrets)) {
        if (key !== 'proxyUrl' || !settingsTableCols.has('proxyUrl')) {
          summary.strippedUnknownFields += 1;
          continue;
        }

        if (val === null || val === '') {
          updates.proxyUrl = null;
        } else if (typeof val === 'string') {
          const trimmed = val.trim();
          if (!isValidProxyScheme(trimmed)) {
            summary.warnings.push(
              'Skipped invalid proxyUrl in backup (must use http://, https://, or socks5://).'
            );
          } else {
            updates.proxyUrl = encryptIfPlaintext(trimmed);
            summary.secretsImported += 1;
          }
        }
      }
    }

    const updateEntries = Object.entries(updates);
    if (updateEntries.length > 0) {
      const setClauses = updateEntries.map(([col]) => `${col} = ?`);
      const values = updateEntries.map(([, val]) => val);
      if (settingsTableCols.has('updatedAt')) {
        setClauses.push('updatedAt = ?');
        values.push(now);
      }
      db.prepare(`UPDATE settings SET ${setClauses.join(', ')} WHERE id = 1`).run(
        ...values
      );
      summary.settingsUpdated = true;
    }

    if (importedSessionDurationDays !== null) {
      db.prepare(
        `UPDATE auth_config SET sessionDurationDays = ?, updatedAt = ? WHERE id = 1`
      ).run(importedSessionDurationDays, now);
      summary.settingsUpdated = true;
    }

    // 2. API Keys (upsert by keyHash to preserve existing FlightSentry integrations)
    if (hasApiKeys) {
      const rawKeys = obj.apiKeys as unknown[];
      const upsertStmt = db.prepare(
        `INSERT INTO api_keys (name, keyPrefix, keyHash, createdAt, lastUsedAt, revokedAt, totalRequests)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(keyHash) DO UPDATE SET
           name = excluded.name,
           keyPrefix = excluded.keyPrefix,
           lastUsedAt = COALESCE(excluded.lastUsedAt, api_keys.lastUsedAt),
           revokedAt = excluded.revokedAt,
           totalRequests = MAX(api_keys.totalRequests, excluded.totalRequests)`
      );

      for (const item of rawKeys) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const row = item as Record<string, unknown>;

        for (const key of Object.keys(row)) {
          if (!ALLOWED_API_KEY_COLUMNS.has(key) || !apiKeyTableCols.has(key)) {
            summary.strippedUnknownFields += 1;
          }
        }

        const keyHash = typeof row.keyHash === 'string' ? row.keyHash.trim() : '';
        if (!SHA256_HEX_REGEX.test(keyHash)) {
          summary.warnings.push('Skipped an API key entry with an invalid SHA-256 keyHash.');
          continue;
        }

        const name =
          typeof row.name === 'string' && row.name.trim()
            ? row.name.trim().slice(0, 64)
            : 'Imported Key';
        const keyPrefix =
          typeof row.keyPrefix === 'string' && row.keyPrefix.trim()
            ? row.keyPrefix.trim().slice(0, 16)
            : 'ofs_imported';
        const createdAt =
          typeof row.createdAt === 'string' && row.createdAt.trim()
            ? row.createdAt.trim()
            : now;
        const lastUsedAt =
          typeof row.lastUsedAt === 'string' && row.lastUsedAt.trim()
            ? row.lastUsedAt.trim()
            : null;
        const revokedAt =
          typeof row.revokedAt === 'string' && row.revokedAt.trim()
            ? row.revokedAt.trim()
            : null;
        const totalRequests = clampInt(row.totalRequests, 0, 10_000_000, 0);

        upsertStmt.run(
          name,
          keyPrefix,
          keyHash,
          createdAt,
          lastUsedAt,
          revokedAt,
          totalRequests
        );
        summary.apiKeysImported += 1;
      }
    }

    // 3. Scrape Logs (optional)
    if (hasLogs) {
      const rawLogs = (obj.scrapeLogs as unknown[]).slice(0, MAX_RETAINED_LOGS);
      const insertLogStmt = db.prepare(
        `INSERT INTO scrape_logs (
           apiKeyId, provider, route, flightNumber, departureDate, returnDate, cabinClass, fareTier,
           passengers, carryOnBags, checkedBags,
           status, statusCode, itineraryCount, lowestPrice, currency,
           errorMessage, durationMs, queriedAt
         ) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const item of rawLogs) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
        const row = item as Record<string, unknown>;

        for (const key of Object.keys(row)) {
          if (!ALLOWED_SCRAPE_LOG_COLUMNS.has(key) || !scrapeLogTableCols.has(key)) {
            summary.strippedUnknownFields += 1;
          }
        }

        const route = typeof row.route === 'string' ? row.route.trim() : '';
        const departureDate =
          typeof row.departureDate === 'string' ? row.departureDate.trim() : '';
        const queriedAt =
          typeof row.queriedAt === 'string' ? row.queriedAt.trim() : '';

        if (!route || !departureDate || !queriedAt) continue;

        const provider = row.provider === 'kayak' ? 'kayak' : 'google';
        const flightNumber =
          typeof row.flightNumber === 'string' ? row.flightNumber : null;
        const returnDate =
          typeof row.returnDate === 'string' && row.returnDate.trim()
            ? row.returnDate.trim()
            : null;
        const cabinClass =
          typeof row.cabinClass === 'string' ? row.cabinClass : 'economy';
        const fareTier =
          typeof row.fareTier === 'string' ? row.fareTier : 'Standard';
        const passengers = clampInt(row.passengers, 1, 9, 1);
        const carryOnBags = clampInt(row.carryOnBags, 0, 1, 0);
        const checkedBags = clampInt(row.checkedBags, 0, 2, 0);
        const status =
          typeof row.status === 'string' ? row.status : 'Error';
        const statusCode = clampInt(row.statusCode, 100, 599, 200);
        const itineraryCount = clampInt(row.itineraryCount, 0, 10000, 0);
        const lowestPrice =
          typeof row.lowestPrice === 'number' && Number.isFinite(row.lowestPrice)
            ? row.lowestPrice
            : null;
        const currency =
          typeof row.currency === 'string' ? row.currency : null;
        const errorMessage =
          typeof row.errorMessage === 'string' ? row.errorMessage : null;
        const durationMs = clampInt(row.durationMs, 0, 600_000, 0);

        insertLogStmt.run(
          provider,
          route,
          flightNumber,
          departureDate,
          returnDate,
          cabinClass,
          fareTier,
          passengers,
          carryOnBags,
          checkedBags,
          status,
          statusCode,
          itineraryCount,
          lowestPrice,
          currency,
          errorMessage,
          durationMs,
          queriedAt
        );
        summary.scrapeLogsImported += 1;
      }

      if (summary.scrapeLogsImported > 0) {
        pruneScrapeLogs();
      }
    }
  });

  runImport();
  return summary;
}