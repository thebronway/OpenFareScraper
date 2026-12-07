import { db } from './index';
import type { ScrapeLogEntry } from '@/types';

const MAX_RETAINED_LOGS = 500;

export function pruneScrapeLogs(): void {
  const cutoff = db
    .prepare(
      `SELECT queriedAt, id
       FROM scrape_logs
       ORDER BY queriedAt DESC, id DESC
       LIMIT 1 OFFSET ?`
    )
    .get(MAX_RETAINED_LOGS) as { queriedAt: string; id: number } | undefined;

  if (!cutoff) return;

  db.prepare(
    `DELETE FROM scrape_logs
     WHERE queriedAt < ?
        OR (queriedAt = ? AND id <= ?)`
  ).run(cutoff.queriedAt, cutoff.queriedAt, cutoff.id);
}

export function insertScrapeLog(entry: Omit<ScrapeLogEntry, 'id'>): number {
  const runInsert = db.transaction(() => {
    const result = db
      .prepare(
        `INSERT INTO scrape_logs (
          apiKeyId,
          route,
          flightNumber,
          departureDate,
          cabinClass,
          fareTier,
          status,
          statusCode,
          itineraryCount,
          lowestPrice,
          currency,
          errorMessage,
          durationMs,
          queriedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        entry.apiKeyId,
        entry.route,
        entry.flightNumber,
        entry.departureDate,
        entry.cabinClass,
        entry.fareTier,
        entry.status,
        entry.statusCode,
        entry.itineraryCount,
        entry.lowestPrice,
        entry.currency,
        entry.errorMessage,
        entry.durationMs,
        entry.queriedAt
      );

    if (
      entry.apiKeyId !== null &&
      entry.status !== 'RateLimited' &&
      entry.status !== 'Paused'
    ) {
      db.prepare(
        `UPDATE api_keys
         SET totalRequests = totalRequests + 1
         WHERE id = ?`
      ).run(entry.apiKeyId);
    }

    // Keep SQLite compact by retaining the most recent 500 entries
    pruneScrapeLogs();

    return Number(result.lastInsertRowid);
  });

  return runInsert();
}

export function getRecentScrapeLogs(limit = 50): ScrapeLogEntry[] {
  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 200);
  return db
    .prepare(
      `SELECT *
       FROM scrape_logs
       ORDER BY queriedAt DESC, id DESC
       LIMIT ?`
    )
    .all(safeLimit) as ScrapeLogEntry[];
}

export function getRollingUsageCounts(): {
  hourlyUsed: number;
  dailyUsed: number;
} {
  const now = Date.now();
  const oneHourAgo = new Date(now - 60 * 60 * 1000).toISOString();
  const twentyFourHoursAgo = new Date(now - 24 * 60 * 60 * 1000).toISOString();

  const hourlyRow = db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM scrape_logs
       WHERE queriedAt >= ? AND status NOT IN ('RateLimited', 'Paused')`
    )
    .get(oneHourAgo) as { count: number };

  const dailyRow = db
    .prepare(
      `SELECT COUNT(*) AS count
       FROM scrape_logs
       WHERE queriedAt >= ? AND status NOT IN ('RateLimited', 'Paused')`
    )
    .get(twentyFourHoursAgo) as { count: number };

  return {
    hourlyUsed: hourlyRow.count,
    dailyUsed: dailyRow.count,
  };
}