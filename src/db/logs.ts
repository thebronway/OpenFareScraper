import { db } from './index';
import type { ScrapeLogEntry, ScraperProvider } from '@/types';
import { countedSearchSql, isCountedSearch } from './logCounting';
import { currentConnection } from '@/services/connections/connectionContext';

const MAX_RETAINED_OLDER_LOGS = 500;
const MAX_RETAINED_REFUSED_LOGS = 500;
const USAGE_WINDOW_MS = 24 * 60 * 60 * 1000;

export const logsDb = {
  /**
   * Keeps every search that counts toward the rolling 24-hour usage limits.
   * Uncounted entries (refused requests, searches cancelled before loading a page) and
   * entries older than 24 hours are each capped.
   */
  prune(): void {
    const windowStart = new Date(Date.now() - USAGE_WINDOW_MS).toISOString();

    db.prepare(
      `DELETE FROM scrape_logs
       WHERE id IN (
         SELECT id
         FROM scrape_logs
         WHERE NOT ${countedSearchSql()}
         ORDER BY queriedAt DESC, id DESC
         LIMIT -1 OFFSET ?
       )`
    ).run(MAX_RETAINED_REFUSED_LOGS);

    db.prepare(
      `DELETE FROM scrape_logs
       WHERE id IN (
         SELECT id
         FROM scrape_logs
         WHERE queriedAt < ?
         ORDER BY queriedAt DESC, id DESC
         LIMIT -1 OFFSET ?
       )`
    ).run(windowStart, MAX_RETAINED_OLDER_LOGS);
  },

  insert(entry: Omit<ScrapeLogEntry, 'id'>): number {
    const provider: ScraperProvider = entry.provider === 'kayak' ? 'kayak' : 'google';
    const returnDate = entry.returnDate ?? null;
    const passengers = entry.passengers ?? 1;
    const carryOnBags = entry.carryOnBags ?? 0;
    const checkedBags = entry.checkedBags ?? 0;

    const runInsert = db.transaction(() => {
      const result = db
        .prepare(
          `INSERT INTO scrape_logs (
            apiKeyId,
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
            pageLoads,
            connectionName,
            diagnostics,
            queriedAt
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          entry.apiKeyId,
          provider,
          entry.route,
          entry.flightNumber,
          entry.departureDate,
          returnDate,
          entry.cabinClass,
          entry.fareTier,
          passengers,
          carryOnBags,
          checkedBags,
          entry.status,
          entry.statusCode,
          entry.itineraryCount,
          entry.lowestPrice,
          entry.currency,
          entry.errorMessage,
          entry.durationMs,
          entry.pageLoads,
          // The connection of the attempt this search ran on, when one is set
          entry.connectionName ?? currentConnection()?.name ?? null,
          entry.diagnostics ?? null,
          entry.queriedAt
        );

      if (entry.apiKeyId !== null && isCountedSearch(entry)) {
        db.prepare(
          `UPDATE api_keys
           SET totalRequests = totalRequests + 1
           WHERE id = ?`
        ).run(entry.apiKeyId);
      }

      // Keep SQLite compact without dropping searches that count toward usage limits
      this.prune();

      return Number(result.lastInsertRowid);
    });

    return runInsert();
  },

  getRecent(limit = 50): ScrapeLogEntry[] {
    const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 200);
    // The diagnostics trace is left out of lists to keep them small; getDiagnostics reads it
    const rows = db
      .prepare(
        `SELECT id, apiKeyId, provider, route, flightNumber, departureDate, returnDate,
                cabinClass, fareTier, passengers, carryOnBags, checkedBags, status,
                statusCode, itineraryCount, lowestPrice, currency, errorMessage, durationMs,
                pageLoads, connectionName, queriedAt,
                diagnostics IS NOT NULL AS hasDiagnostics
         FROM scrape_logs
         ORDER BY queriedAt DESC, id DESC
         LIMIT ?`
      )
      .all(safeLimit) as Array<
      Omit<ScrapeLogEntry, 'diagnostics' | 'hasDiagnostics'> & { hasDiagnostics: number }
    >;
    return rows.map((row) => ({ ...row, hasDiagnostics: row.hasDiagnostics === 1 }));
  },

  /**
   * Typical duration of a successful search like this one: the median of the last 20 that used
   * the same engine, number of dates and trip type. Null with fewer than 3 to go on.
   */
  getTypicalDurationMs(params: {
    provider: ScraperProvider;
    dateCount: number;
    roundTrip: boolean;
  }): number | null {
    const rows = db
      .prepare(
        `SELECT durationMs
         FROM scrape_logs
         WHERE provider = ?
           AND status = 'Success'
           AND (returnDate IS NOT NULL) = ?
           AND length(departureDate) - length(replace(departureDate, ',', '')) = ?
         ORDER BY queriedAt DESC, id DESC
         LIMIT 20`
      )
      .all(params.provider, params.roundTrip ? 1 : 0, Math.max(0, params.dateCount - 1)) as Array<{
      durationMs: number;
    }>;
    if (rows.length < 3) return null;
    const sorted = rows.map((r) => r.durationMs).sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1
      ? sorted[mid]
      : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  },

  /** The diagnostics trace of one entry: undefined when the entry does not exist. */
  getDiagnostics(id: number): string | null | undefined {
    const row = db
      .prepare(`SELECT diagnostics FROM scrape_logs WHERE id = ?`)
      .get(id) as { diagnostics: string | null } | undefined;
    return row ? row.diagnostics : undefined;
  },

  getRollingUsageCounts(provider: ScraperProvider): {
    hourlyUsed: number;
    dailyUsed: number;
  } {
    const now = Date.now();
    const oneHourAgo = new Date(now - 60 * 60 * 1000).toISOString();
    const twentyFourHoursAgo = new Date(now - USAGE_WINDOW_MS).toISOString();

    const hourlyRow = db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM scrape_logs
         WHERE provider = ? AND queriedAt >= ? AND ${countedSearchSql()}`
      )
      .get(provider, oneHourAgo) as { count: number };

    const dailyRow = db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM scrape_logs
         WHERE provider = ? AND queriedAt >= ? AND ${countedSearchSql()}`
      )
      .get(provider, twentyFourHoursAgo) as { count: number };

    return {
      hourlyUsed: hourlyRow.count,
      dailyUsed: dailyRow.count,
    };
  },

  getConsecutiveErrorCount(
    provider: ScraperProvider,
    maxInspect = 25
  ): number {
    const safeLimit = Math.min(Math.max(1, Math.floor(maxInspect)), 100);
    const rows = db
      .prepare(
        `SELECT status
         FROM scrape_logs
         WHERE provider = ? AND status NOT IN ('RateLimited', 'Paused', 'Cancelled')
         ORDER BY queriedAt DESC, id DESC
         LIMIT ?`
      )
      .all(provider, safeLimit) as Array<{ status: string }>;

    let streak = 0;
    for (const row of rows) {
      if (row.status === 'Error') {
        streak += 1;
      } else {
        break;
      }
    }
    return streak;
  },
};