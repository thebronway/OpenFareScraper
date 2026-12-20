import type Database from 'better-sqlite3';
import { carryLegacyProxyIntoConnections, hasLegacyProxy } from './legacyProxy';

interface TableInfoColumn {
  name: string;
}

const ORDERED_TARGET_TABLES = [
  'settings',
  'connections',
  'connection_cooldowns',
  'auth_config',
  'release_sync_state',
  'auth_login_attempts',
  'admin_sessions',
  'admin_passkeys',
  'webauthn_challenges',
  'api_keys',
  'scrape_logs',
] as const;

const VALID_ROUTING_MODES = new Set([
  'us_ca_google_else_kayak',
  'google_only',
  'kayak_only',
  'both',
]);

const VALID_SYNC_STATUSES = new Set(['never', 'ok', 'offline', 'error']);
const VALID_SCRAPE_STATUSES = new Set([
  'Success',
  'SoldOut',
  'RateLimited',
  'Paused',
  'Error',
  'Cancelled',
]);

const LEGACY_SETTINGS_ALIASES: Record<string, string> = {
  googleMinJitterMs: 'minJitterMs',
  googleMaxJitterMs: 'maxJitterMs',
  googleSettleDelayMs: 'settleDelayMs',
  googleMaxRequestsPerHour: 'maxRequestsPerHour',
  googleMaxRequestsPerDay: 'maxRequestsPerDay',
  googleCooldownMinutes: 'cooldownMinutes',
  googleCircuitBreakerUntil: 'circuitBreakerUntil',
  googleCircuitBreakerReason: 'circuitBreakerReason',
  githubSyncEnabled: 'updateCheckEnabled',
};

function getTableColumns(database: Database.Database, tableName: string): string[] {
  const rows = database
    .prepare(`PRAGMA table_info("${tableName}")`)
    .all() as TableInfoColumn[];
  return rows.map((r) => r.name);
}

function tableExists(database: Database.Database, tableName: string): boolean {
  const row = database
    .prepare(
      `SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = ?`
    )
    .get(tableName) as { found?: number } | undefined;
  return Boolean(row?.found);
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

function toBoolInt(raw: unknown, fallback: 0 | 1): 0 | 1 {
  if (raw === null || raw === undefined) return fallback;
  return Number(raw) ? 1 : 0;
}

function ensureValidJsonArray(raw: unknown): string {
  if (typeof raw === 'string' && raw.trim().length > 0) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return raw;
      }
    } catch {
      // Fall back to empty array
    }
  }
  return '[]';
}

function normalizeSettingsRow(
  sourceRow: Record<string, unknown>,
  nowIso: string,
  legacyProxySaved: boolean
): Record<string, unknown> {
  const read = (canonical: string): unknown => {
    if (canonical in sourceRow && sourceRow[canonical] !== undefined) {
      return sourceRow[canonical];
    }
    const alias = LEGACY_SETTINGS_ALIASES[canonical];
    if (alias && alias in sourceRow && sourceRow[alias] !== undefined) {
      return sourceRow[alias];
    }
    return undefined;
  };

  const googleMinJitterMs = clampInt(read('googleMinJitterMs'), 500, 60000, 4000);
  const googleMaxJitterMs = Math.max(
    googleMinJitterMs,
    clampInt(read('googleMaxJitterMs'), 500, 120000, 9000)
  );
  const googleSettleDelayMs = clampInt(read('googleSettleDelayMs'), 500, 30000, 2500);
  const googleMaxRequestsPerHour = clampInt(
    read('googleMaxRequestsPerHour'),
    1,
    500,
    20
  );
  const googleMaxRequestsPerDay = Math.max(
    googleMaxRequestsPerHour,
    clampInt(read('googleMaxRequestsPerDay'), 1, 5000, 150)
  );
  const googleCooldownMinutes = clampInt(read('googleCooldownMinutes'), 1, 1440, 60);
  const browserRecycleScrapes = clampInt(read('browserRecycleScrapes'), 10, 1000, 100);

  const kayakMinJitterMs = clampInt(read('kayakMinJitterMs'), 500, 60000, 5000);
  const kayakMaxJitterMs = Math.max(
    kayakMinJitterMs,
    clampInt(read('kayakMaxJitterMs'), 500, 120000, 12000)
  );
  const kayakSettleDelayMs = clampInt(read('kayakSettleDelayMs'), 500, 30000, 3500);
  const kayakMaxRequestsPerHour = clampInt(
    read('kayakMaxRequestsPerHour'),
    1,
    500,
    15
  );
  const kayakMaxRequestsPerDay = Math.max(
    kayakMaxRequestsPerHour,
    clampInt(read('kayakMaxRequestsPerDay'), 1, 5000, 100)
  );
  const kayakCooldownMinutes = clampInt(read('kayakCooldownMinutes'), 1, 1440, 90);

  const rawRoutingMode = read('scraperRoutingMode');
  const scraperRoutingMode =
    typeof rawRoutingMode === 'string' && VALID_ROUTING_MODES.has(rawRoutingMode)
      ? rawRoutingMode
      : 'us_ca_google_else_kayak';

  const rawTimeFormat = read('timeFormat');
  const timeFormat = rawTimeFormat === '24h' ? '24h' : '12h';

  const rawUpdatedAt = read('updatedAt');
  const updatedAt =
    typeof rawUpdatedAt === 'string' && rawUpdatedAt.trim()
      ? rawUpdatedAt
      : nowIso;

  // A proxy saved before v0.7.13 was used for every search, so keep that behaviour
  const rawConnectionMode = read('connectionMode');
  const connectionMode =
    rawConnectionMode === 'always_proxy' || rawConnectionMode === 'proxy_when_blocked'
      ? rawConnectionMode
      : legacyProxySaved
        ? 'always_proxy'
        : 'proxy_when_blocked';

  return {
    id: 1,
    googleMinJitterMs,
    googleMaxJitterMs,
    googleSettleDelayMs,
    googleMaxRequestsPerHour,
    googleMaxRequestsPerDay,
    googleCooldownMinutes,
    browserRecycleScrapes,
    googleCircuitBreakerUntil:
      typeof read('googleCircuitBreakerUntil') === 'string'
        ? read('googleCircuitBreakerUntil')
        : null,
    googleCircuitBreakerReason:
      typeof read('googleCircuitBreakerReason') === 'string'
        ? read('googleCircuitBreakerReason')
        : null,
    scraperRoutingMode,
    googleFailbackToKayak: toBoolInt(read('googleFailbackToKayak'), 1),
    kayakAllowMajorOtas: toBoolInt(read('kayakAllowMajorOtas'), 0),
    kayakAllowOtherOtas: toBoolInt(read('kayakAllowOtherOtas'), 0),
    kayakMinJitterMs,
    kayakMaxJitterMs,
    kayakSettleDelayMs,
    kayakMaxRequestsPerHour,
    kayakMaxRequestsPerDay,
    kayakCooldownMinutes,
    kayakCircuitBreakerUntil:
      typeof read('kayakCircuitBreakerUntil') === 'string'
        ? read('kayakCircuitBreakerUntil')
        : null,
    kayakCircuitBreakerReason:
      typeof read('kayakCircuitBreakerReason') === 'string'
        ? read('kayakCircuitBreakerReason')
        : null,
    globalPaused: toBoolInt(read('globalPaused'), 0),
    globalPausedAt:
      typeof read('globalPausedAt') === 'string' ? read('globalPausedAt') : null,
    connectionMode,
    githubSyncEnabled: toBoolInt(read('githubSyncEnabled'), 1),
    onboardingCompleted: toBoolInt(read('onboardingCompleted'), 0),
    timeFormat,
    updatedAt,
  };
}

function normalizeRowForTable(
  tableName: string,
  row: Record<string, unknown>,
  nowIso: string,
  validApiKeyIds: ReadonlySet<number>,
  legacyProxySaved: boolean
): Record<string, unknown> | null {
  switch (tableName) {
    case 'settings':
      return normalizeSettingsRow(row, nowIso, legacyProxySaved);

    case 'connections': {
      // Preserve the AES-256-GCM encrypted address verbatim without decrypting
      if (typeof row.proxyUrl !== 'string' || !row.proxyUrl.trim()) return null;
      const name =
        typeof row.name === 'string' && row.name.trim()
          ? row.name.trim().slice(0, 40)
          : 'Proxy';
      return {
        ...row,
        kind: 'proxy',
        name,
        enabled: toBoolInt(row.enabled, 1),
        position: clampInt(row.position, 0, 1_000, 0),
        createdAt:
          typeof row.createdAt === 'string' && row.createdAt.trim() ? row.createdAt : nowIso,
        updatedAt:
          typeof row.updatedAt === 'string' && row.updatedAt.trim() ? row.updatedAt : nowIso,
      };
    }

    case 'auth_config':
      return {
        ...row,
        id: 1,
        username:
          typeof row.username === 'string' && row.username.trim()
            ? row.username.trim()
            : 'admin',
        sessionDurationDays: clampInt(row.sessionDurationDays, 1, 365, 30),
        updatedAt:
          typeof row.updatedAt === 'string' && row.updatedAt.trim()
            ? row.updatedAt
            : nowIso,
      };

    case 'release_sync_state': {
      const rawStatus = row.lastSyncStatus;
      const lastSyncStatus =
        typeof rawStatus === 'string' && VALID_SYNC_STATUSES.has(rawStatus)
          ? rawStatus
          : 'never';
      return {
        ...row,
        id: 1,
        announcementsJson: ensureValidJsonArray(row.announcementsJson),
        lastSyncStatus,
        dismissedAnnouncementIds: ensureValidJsonArray(row.dismissedAnnouncementIds),
      };
    }

    case 'auth_login_attempts':
      return {
        ...row,
        failedCount: clampInt(row.failedCount, 0, 1_000_000, 0),
        lastAttemptAt:
          typeof row.lastAttemptAt === 'string' && row.lastAttemptAt.trim()
            ? row.lastAttemptAt
            : nowIso,
      };

    case 'admin_passkeys':
      return {
        ...row,
        counter: clampInt(row.counter, 0, Number.MAX_SAFE_INTEGER, 0),
        deviceType:
          typeof row.deviceType === 'string' && row.deviceType.trim()
            ? row.deviceType
            : 'singleDevice',
        backedUp: toBoolInt(row.backedUp, 0),
      };

    case 'webauthn_challenges':
      if (row.type !== 'registration' && row.type !== 'authentication') {
        return null;
      }
      return row;

    case 'api_keys':
      return {
        ...row,
        totalRequests: clampInt(row.totalRequests, 0, 1_000_000_000, 0),
      };

    case 'scrape_logs': {
      const rawApiKeyId = row.apiKeyId;
      const parsedKeyId =
        rawApiKeyId !== null && rawApiKeyId !== undefined
          ? Number(rawApiKeyId)
          : null;
      const safeApiKeyId =
        parsedKeyId !== null &&
        Number.isInteger(parsedKeyId) &&
        validApiKeyIds.has(parsedKeyId)
          ? parsedKeyId
          : null;

      const rawStatus = row.status;
      const status =
        typeof rawStatus === 'string' && VALID_SCRAPE_STATUSES.has(rawStatus)
          ? rawStatus
          : 'Error';

      return {
        ...row,
        apiKeyId: safeApiKeyId,
        provider: row.provider === 'kayak' ? 'kayak' : 'google',
        returnDate:
          typeof row.returnDate === 'string' && row.returnDate.trim()
            ? row.returnDate.trim()
            : null,
        passengers: clampInt(row.passengers, 1, 9, 1),
        carryOnBags: clampInt(row.carryOnBags, 0, 1, 0),
        checkedBags: clampInt(row.checkedBags, 0, 2, 0),
        status,
        statusCode: clampInt(row.statusCode, 100, 599, 200),
        itineraryCount: clampInt(row.itineraryCount, 0, 1_000_000, 0),
        durationMs: clampInt(row.durationMs, 0, 3_600_000, 0),
        pageLoads:
          row.pageLoads === null || row.pageLoads === undefined
            ? null
            : clampInt(row.pageLoads, 0, 1_000, 0),
      };
    }

    default:
      return row;
  }
}

function getAllTargetTables(shadowDb: Database.Database): string[] {
  const rows = shadowDb
    .prepare(
      `SELECT name FROM sqlite_master
       WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
       ORDER BY name ASC`
    )
    .all() as Array<{ name: string }>;

  const present = new Set(rows.map((r) => r.name));
  const ordered: string[] = [];

  for (const name of ORDERED_TARGET_TABLES) {
    if (present.has(name)) {
      ordered.push(name);
      present.delete(name);
    }
  }
  for (const remaining of present) {
    ordered.push(remaining);
  }
  return ordered;
}

/**
 * Copies rows from liveDb into shadowDb in dependency order using column-intersection
 * mapping and per-table row normalizers, preserving encrypted secrets verbatim.
 */
export function copyDatabaseRowsToShadow(
  liveDb: Database.Database,
  shadowDb: Database.Database
): void {
  const nowIso = new Date().toISOString();
  const targetTables = getAllTargetTables(shadowDb);
  const validApiKeyIds = new Set<number>();
  const legacyProxySaved = hasLegacyProxy(liveDb);

  const runCopy = shadowDb.transaction(() => {
    for (const tableName of targetTables) {
      if (!tableExists(liveDb, tableName)) continue;

      const targetCols = getTableColumns(shadowDb, tableName);
      const sourceCols = getTableColumns(liveDb, tableName);
      if (targetCols.length === 0 || sourceCols.length === 0) continue;

      const sourceRows = liveDb
        .prepare(`SELECT * FROM "${tableName}"`)
        .all() as Array<Record<string, unknown>>;

      if (sourceRows.length === 0) continue;

      const targetColSet = new Set(targetCols);
      const sourceColSet = new Set(sourceCols);

      for (const rawRow of sourceRows) {
        const normalized = normalizeRowForTable(
          tableName,
          rawRow,
          nowIso,
          validApiKeyIds,
          legacyProxySaved
        );
        if (!normalized) continue;

        // Column-intersection: keep keys present in target table that were either
        // present in source or populated by the table normalizer.
        const insertCols = targetCols.filter(
          (col) =>
            col in normalized &&
            (sourceColSet.has(col) || normalized[col] !== undefined) &&
            targetColSet.has(col)
        );

        if (insertCols.length === 0) continue;

        const placeholders = insertCols.map(() => '?').join(', ');
        const quotedCols = insertCols.map((c) => `"${c}"`).join(', ');
        const values = insertCols.map((c) => normalized[c]);

        shadowDb
          .prepare(`INSERT INTO "${tableName}" (${quotedCols}) VALUES (${placeholders})`)
          .run(...values);

        if (tableName === 'api_keys' && typeof normalized.id === 'number') {
          validApiKeyIds.add(normalized.id);
        }
      }
    }

    if (tableExists(shadowDb, 'connections')) {
      carryLegacyProxyIntoConnections(liveDb, shadowDb, nowIso);
    }

    // Preserve sqlite_sequence counters so AUTOINCREMENT IDs never collide
    if (
      tableExists(liveDb, 'sqlite_sequence') &&
      tableExists(shadowDb, 'sqlite_sequence')
    ) {
      const seqRows = liveDb
        .prepare('SELECT name, seq FROM sqlite_sequence')
        .all() as Array<{ name: string; seq: number }>;
      const targetTableSet = new Set(targetTables);

      for (const seqRow of seqRows) {
        if (!targetTableSet.has(seqRow.name)) continue;
        const existingSeq = shadowDb
          .prepare('SELECT seq FROM sqlite_sequence WHERE name = ?')
          .get(seqRow.name) as { seq: number } | undefined;

        if (existingSeq) {
          if (seqRow.seq > existingSeq.seq) {
            shadowDb
              .prepare('UPDATE sqlite_sequence SET seq = ? WHERE name = ?')
              .run(seqRow.seq, seqRow.name);
          }
        } else {
          shadowDb
            .prepare('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)')
            .run(seqRow.name, seqRow.seq);
        }
      }
    }
  });

  runCopy();
}