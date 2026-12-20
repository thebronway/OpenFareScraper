import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { logsDb } from '@/db/logs';
import { settingsDb } from '@/db/settings';
import { checkPreScrapeAllowance } from '@/scraper/rateLimiter';
import type { ScraperProvider, ScrapeStatus } from '@/types';

const HOUR_MS = 60 * 60 * 1000;

function insertLogs(
  count: number,
  provider: ScraperProvider,
  ageMs: number,
  status: ScrapeStatus = 'Success'
): void {
  const queriedAt = new Date(Date.now() - ageMs).toISOString();
  db.transaction(() => {
    for (let i = 0; i < count; i++) {
      logsDb.insert({
        apiKeyId: null,
        provider,
        route: 'DCA -> LAX',
        flightNumber: null,
        departureDate: '2027-06-10',
        returnDate: null,
        cabinClass: 'economy',
        fareTier: 'Standard',
        passengers: 1,
        carryOnBags: 0,
        checkedBags: 0,
        status,
        statusCode: 200,
        itineraryCount: 0,
        lowestPrice: null,
        currency: 'USD',
        errorMessage: null,
        durationMs: 1,
        pageLoads: 1,
        queriedAt,
      });
    }
  })();
}

function countLogs(where = '1 = 1'): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS count FROM scrape_logs WHERE ${where}`)
    .get() as { count: number };
  return row.count;
}

function setDailyLimits(google: number, kayak: number): void {
  db.prepare(
    'UPDATE settings SET googleMaxRequestsPerDay = ?, kayakMaxRequestsPerDay = ?'
  ).run(google, kayak);
}

describe('v0.7.9 scrape log retention and daily limits', () => {
  let original: { google: number; kayak: number };

  beforeEach(() => {
    db.prepare('DELETE FROM scrape_logs').run();
    const settings = settingsDb.get();
    original = {
      google: settings.googleMaxRequestsPerDay,
      kayak: settings.kayakMaxRequestsPerDay,
    };
  });

  afterEach(() => {
    db.prepare('DELETE FROM scrape_logs').run();
    setDailyLimits(original.google, original.kayak);
  });

  it('enforces a daily limit above 500', () => {
    setDailyLimits(600, 600);

    insertLogs(599, 'google', 2 * HOUR_MS);
    expect(checkPreScrapeAllowance('google').allowed).toBe(true);

    insertLogs(1, 'google', 2 * HOUR_MS);
    const check = checkPreScrapeAllowance('google');
    expect(check.usage.dailyUsed).toBe(600);
    expect(check.allowed).toBe(false);
    expect(checkPreScrapeAllowance('kayak').allowed).toBe(true);
  });

  it('keeps one site\'s count when the other site is used heavily', () => {
    insertLogs(50, 'kayak', 3 * HOUR_MS);
    insertLogs(700, 'google', 2 * HOUR_MS);

    expect(logsDb.getRollingUsageCounts('kayak').dailyUsed).toBe(50);
    expect(logsDb.getRollingUsageCounts('google').dailyUsed).toBe(700);
  });

  it('caps refused requests without dropping counted searches', () => {
    insertLogs(50, 'kayak', 3 * HOUR_MS);
    insertLogs(400, 'google', 2 * HOUR_MS, 'RateLimited');
    insertLogs(400, 'google', HOUR_MS / 2, 'Paused');

    expect(countLogs("status IN ('RateLimited', 'Paused')")).toBe(500);
    expect(countLogs("status = 'Paused'")).toBe(400);
    expect(logsDb.getRollingUsageCounts('kayak').dailyUsed).toBe(50);
    expect(logsDb.getRollingUsageCounts('google').dailyUsed).toBe(0);
  });

  it('keeps only the latest 500 entries older than 24 hours', () => {
    insertLogs(20, 'google', 48 * HOUR_MS);
    insertLogs(500, 'google', 25 * HOUR_MS);
    insertLogs(30, 'google', 23 * HOUR_MS);

    const cutoff = new Date(Date.now() - 47 * HOUR_MS).toISOString();
    expect(countLogs()).toBe(530);
    expect(countLogs(`queriedAt < '${cutoff}'`)).toBe(0);
    expect(logsDb.getRollingUsageCounts('google').dailyUsed).toBe(30);
  });
});
