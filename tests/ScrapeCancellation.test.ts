import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '@/db';
import { isCountedSearch } from '@/db/logCounting';
import { logsDb } from '@/db/logs';
import { detectSchemaDrift, ensureDatabaseMigrated } from '@/db/migration';
import { SCHEMA_SQL } from '@/db/schema';
import { settingsDb } from '@/db/settings';
import { abortableSleep, ScrapeCancelledError } from '@/scraper/cancellation/scrapeAbort';
import { finishScrape, getActiveScrapeCount, markScrapeRunning, registerScrape } from '@/scraper/cancellation/scrapeRegistry';
import { enqueueScrape, getQueueDepth, resetProviderPacingState } from '@/scraper/queueManager';
import { executeOrchestratedScrape } from '@/scraper/scrapeOrchestrator';
import { buildCancelResponse } from '@/services/scrapeCancel/cancelResponse';
import type { ScrapeExecutionResult, ScrapeRequest, ScrapeStatus } from '@/types';

const baseReq: ScrapeRequest = {
  origin: 'DCA',
  destination: 'LAX',
  departureDate: '2027-07-10',
  departureDates: ['2027-07-10'],
  cabinClass: 'economy',
  fareTier: 'Standard',
  currency: 'USD',
  passengers: 1,
  carryOnBags: 0,
  checkedBags: 0,
};

const healthyAllowance = () => ({
  allowed: true,
  paused: false,
  reason: null,
  retryAfter: null,
  usage: { hourlyUsed: 0, hourlyLimit: 20, dailyUsed: 0, dailyLimit: 150 },
});

function makeResult(
  provider: 'google' | 'kayak',
  status: ScrapeStatus,
  httpStatus = 200
): ScrapeExecutionResult {
  return {
    httpStatus,
    response: {
      status,
      price: null,
      totalPrice: null,
      currency: 'USD',
      leadingAirline: null,
      leadingFlightNumber: null,
      itineraries: [],
      errorMessage: status === 'Error' ? 'Google Flights encountered an upstream error.' : null,
      meta: {
        durationMs: 1000,
        retryAfter: null,
        rawPayload: null,
        tripType: 'one_way',
        provider,
        failbackUsed: false,
        failbackReasons: [],
        degradedFilters: [],
        warnings: [],
        jitterMs: 0,
        navigationsRun: 1,
        passengers: 1,
        carryOnBags: 0,
        checkedBags: 0,
        requestedDates: ['2027-07-10'],
        returnDate: null,
      },
    },
  };
}

function insertLog(status: ScrapeStatus, pageLoads: number | null, offsetMs = 0): void {
  logsDb.insert({
    apiKeyId: null,
    provider: 'google',
    route: 'DCA → LAX',
    flightNumber: null,
    departureDate: '2027-07-10',
    returnDate: null,
    cabinClass: 'economy',
    fareTier: 'Standard',
    passengers: 1,
    carryOnBags: 0,
    checkedBags: 0,
    status,
    statusCode: status === 'Cancelled' ? 499 : status === 'Error' ? 502 : 200,
    itineraryCount: 0,
    lowestPrice: null,
    currency: 'USD',
    errorMessage: null,
    durationMs: 10,
    pageLoads,
    queriedAt: new Date(Date.now() - 60_000 + offsetMs).toISOString(),
  });
}

/** Occupies the serial queue until release() is called. */
function blockQueue(): { release: () => void; done: Promise<void> } {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const done = enqueueScrape(() => gate, 'kayak');
  return { release, done };
}

beforeEach(() => {
  db.prepare('DELETE FROM scrape_logs').run();
  resetProviderPacingState();
});

afterEach(() => {
  db.prepare('DELETE FROM scrape_logs').run();
});

describe('v0.7.12 Abortable waits', () => {
  it('resolves normally and rejects with ScrapeCancelledError when cancelled before or during the wait', async () => {
    await expect(abortableSleep(1)).resolves.toBeUndefined();

    const before = new AbortController();
    before.abort();
    await expect(abortableSleep(10_000, before.signal)).rejects.toBeInstanceOf(
      ScrapeCancelledError
    );

    const during = new AbortController();
    const pending = abortableSleep(10_000, during.signal);
    during.abort();
    await expect(pending).rejects.toBeInstanceOf(ScrapeCancelledError);
  });
});

describe('v0.7.12 Cancel requests', () => {
  it('only lets the owner cancel, reports queued vs running, and forgets finished searches', () => {
    const { scrapeId, signal } = registerScrape(5);

    expect(buildCancelResponse('not-a-uuid', 5).status).toBe(400);
    // Another key, and the admin, see the search as not found
    expect(buildCancelResponse(scrapeId, 6).status).toBe(404);
    expect(buildCancelResponse(scrapeId, null).status).toBe(404);
    expect(signal.aborted).toBe(false);

    expect(buildCancelResponse(scrapeId, 5).status).toBe(200);
    expect(signal.aborted).toBe(true);

    markScrapeRunning(scrapeId);
    expect(buildCancelResponse(scrapeId, 5).status).toBe(202);

    finishScrape(scrapeId);
    expect(buildCancelResponse(scrapeId, 5).status).toBe(404);
    expect(getActiveScrapeCount()).toBe(0);
  });
});

describe('v0.7.12 Queue removal', () => {
  it('removes a waiting search without running it and leaves the running search alone', async () => {
    const blocker = blockQueue();
    const controller = new AbortController();
    const task = vi.fn().mockResolvedValue('ran');

    const waiting = enqueueScrape(task, 'google', { signal: controller.signal });
    expect(getQueueDepth()).toBe(2);

    controller.abort();
    await expect(waiting).rejects.toBeInstanceOf(ScrapeCancelledError);
    expect(getQueueDepth()).toBe(1);

    blocker.release();
    await blocker.done;
    expect(task).not.toHaveBeenCalled();
    expect(getQueueDepth()).toBe(0);
  });
});

describe('v0.7.12 Orchestrator cancellation', () => {
  it('logs a search cancelled in the queue as Cancelled with 0 page loads, not counted toward limits', async () => {
    const blocker = blockQueue();
    const controller = new AbortController();
    const runGoogle = vi.fn();
    const onStart = vi.fn();

    const pending = executeOrchestratedScrape(
      baseReq,
      null,
      {
        getSettings: () => ({ ...settingsDb.get(), scraperRoutingMode: 'google_only' }),
        checkAllowance: healthyAllowance,
        runGoogle,
      },
      { signal: controller.signal, onStart }
    );
    controller.abort();
    const res = await pending;
    blocker.release();
    await blocker.done;

    expect(runGoogle).not.toHaveBeenCalled();
    expect(onStart).not.toHaveBeenCalled();
    expect(res.httpStatus).toBe(499);
    expect(res.response.status).toBe('Cancelled');
    expect(res.response.meta.navigationsRun).toBe(0);

    const [log] = logsDb.getRecent(1);
    expect(log.status).toBe('Cancelled');
    expect(log.pageLoads).toBe(0);
    expect(logsDb.getRollingUsageCounts('google').hourlyUsed).toBe(0);
  });

  it('skips the KAYAK backup search when cancelled after Google, without a second log row', async () => {
    const controller = new AbortController();
    const runGoogle = vi.fn().mockImplementation(async () => {
      controller.abort();
      return makeResult('google', 'Error', 502);
    });
    const runKayak = vi.fn();

    const res = await executeOrchestratedScrape(
      baseReq,
      null,
      {
        getSettings: () => ({
          ...settingsDb.get(),
          scraperRoutingMode: 'google_only',
          googleFailbackToKayak: true,
        }),
        checkAllowance: healthyAllowance,
        runGoogle,
        runKayak,
        enqueue: async (task) => task(),
        sleep: async () => {},
      },
      { signal: controller.signal }
    );

    expect(runGoogle).toHaveBeenCalledTimes(1);
    expect(runKayak).not.toHaveBeenCalled();
    expect(res.response.status).toBe('Cancelled');
    expect(res.response.meta.navigationsRun).toBe(1);
    // The mocked engine writes no row, and the orchestrator must not add one
    expect(logsDb.getRecent(5)).toHaveLength(0);
  });

  it('returns an engine Cancelled result as-is and never fails back on it', async () => {
    const controller = new AbortController();
    const runGoogle = vi.fn().mockImplementation(async () => {
      controller.abort();
      return makeResult('google', 'Cancelled', 499);
    });
    const runKayak = vi.fn();

    const res = await executeOrchestratedScrape(
      baseReq,
      null,
      {
        getSettings: () => ({
          ...settingsDb.get(),
          scraperRoutingMode: 'google_only',
          googleFailbackToKayak: true,
        }),
        checkAllowance: healthyAllowance,
        runGoogle,
        runKayak,
        enqueue: async (task) => task(),
        sleep: async () => {},
      },
      { signal: controller.signal }
    );

    expect(runKayak).not.toHaveBeenCalled();
    expect(res.httpStatus).toBe(499);
    expect(res.response.status).toBe('Cancelled');
  });
});

describe('v0.7.12 Cancelled searches in usage and cooldowns', () => {
  it('counts a cancelled search only if it loaded a page', () => {
    expect(isCountedSearch({ status: 'Cancelled', pageLoads: 0 })).toBe(false);
    expect(isCountedSearch({ status: 'Cancelled', pageLoads: null })).toBe(false);
    expect(isCountedSearch({ status: 'Cancelled', pageLoads: 2 })).toBe(true);
    expect(isCountedSearch({ status: 'RateLimited', pageLoads: 1 })).toBe(false);
    expect(isCountedSearch({ status: 'Error', pageLoads: null })).toBe(true);

    insertLog('Cancelled', 0);
    insertLog('Cancelled', 2);
    insertLog('Error', 1);
    insertLog('Success', null);
    expect(logsDb.getRollingUsageCounts('google')).toEqual({
      hourlyUsed: 3,
      dailyUsed: 3,
    });
  });

  it('neither adds to nor clears a consecutive error streak', () => {
    insertLog('Error', 1, 0);
    insertLog('Error', 1, 1000);
    insertLog('Cancelled', 1, 2000);
    expect(logsDb.getConsecutiveErrorCount('google')).toBe(2);

    insertLog('Cancelled', 0, 3000);
    expect(logsDb.getConsecutiveErrorCount('google')).toBe(2);
  });
});

describe('v0.7.12 scrape_logs migration', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('adds pageLoads and the Cancelled status, keeping existing rows with no page-load count', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofs-v0712-migration-'));
    tempDirs.push(dir);
    const dbPath = path.join(dir, 'openfarescraper.db');

    // v0.7.11 schema: no pageLoads column and no Cancelled status
    const legacySql = SCHEMA_SQL.replace(
      "'Error', 'Cancelled')",
      "'Error')"
    ).replace(
      '    pageLoads INTEGER CHECK (pageLoads IS NULL OR pageLoads >= 0),\n',
      ''
    );
    expect(legacySql).not.toContain('pageLoads');
    expect(legacySql).not.toContain('Cancelled');

    const legacyDb = new Database(dbPath);
    legacyDb.exec(legacySql);
    legacyDb
      .prepare(
        `INSERT INTO scrape_logs (provider, route, departureDate, cabinClass, fareTier, status, statusCode, durationMs, queriedAt)
         VALUES ('kayak', 'LHR → FLR', '2027-07-10', 'economy', 'Standard', 'Success', 200, 4200, '2026-12-19T10:00:00.000Z')`
      )
      .run();
    expect(detectSchemaDrift(legacyDb).hasDrift).toBe(true);
    legacyDb.close();

    expect(ensureDatabaseMigrated(dbPath).status).toBe('migrated');

    const migratedDb = new Database(dbPath);
    try {
      expect(detectSchemaDrift(migratedDb).hasDrift).toBe(false);
      const row = migratedDb
        .prepare('SELECT status, durationMs, pageLoads FROM scrape_logs')
        .get() as Record<string, unknown>;
      expect(row).toEqual({ status: 'Success', durationMs: 4200, pageLoads: null });

      expect(() =>
        migratedDb
          .prepare(
            `INSERT INTO scrape_logs (provider, route, departureDate, cabinClass, fareTier, status, statusCode, durationMs, pageLoads, queriedAt)
             VALUES ('google', 'DCA → LAX', '2027-07-10', 'economy', 'Standard', 'Cancelled', 499, 10, 0, '2026-12-19T11:00:00.000Z')`
          )
          .run()
      ).not.toThrow();
    } finally {
      migratedDb.close();
    }
  });
});
