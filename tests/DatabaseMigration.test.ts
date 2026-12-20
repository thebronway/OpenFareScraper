import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it } from 'vitest';
import { GET as getV1Health } from '@/app/api/v1/health/route';
import { apiKeysDb } from '@/db/apiKeys';
import { initializeDatabase } from '@/db/init';
import { acquireMigrationLock, capturePreMigrationSnapshot, clearMigrationFailure, detectSchemaDrift, ensureDatabaseMigrated, isMigrationFailed, listPreMigrationSnapshots, resolveSnapshotsDir } from '@/db/migration';
import { checkPreScrapeAllowance } from '@/scraper/rateLimiter';
import { executeOrchestratedScrape } from '@/scraper/scrapeOrchestrator';
import { generateApiKey } from '@/utils/apiKeyAuth';
import { buildUpdateBannerStatus } from '@/utils/updateChecker';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'ofs-migration-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function createLegacyDriftedDb(dbPath: string, encryptedProxyCiphertext: string): void {
  const legacyDb = new Database(dbPath);
  try {
    legacyDb.exec(`
      CREATE TABLE settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        minJitterMs INTEGER NOT NULL DEFAULT 4000,
        maxJitterMs INTEGER NOT NULL DEFAULT 9000,
        settleDelayMs INTEGER NOT NULL DEFAULT 2500,
        maxRequestsPerHour INTEGER NOT NULL DEFAULT 20,
        maxRequestsPerDay INTEGER NOT NULL DEFAULT 150,
        cooldownMinutes INTEGER NOT NULL DEFAULT 60,
        browserRecycleScrapes INTEGER NOT NULL DEFAULT 100,
        globalPaused INTEGER NOT NULL DEFAULT 0,
        globalPausedAt TEXT,
        proxyUrl TEXT,
        updateCheckEnabled INTEGER NOT NULL DEFAULT 1,
        onboardingCompleted INTEGER NOT NULL DEFAULT 1,
        timeFormat TEXT NOT NULL DEFAULT '24h',
        updatedAt TEXT NOT NULL
      );

      CREATE TABLE auth_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        username TEXT NOT NULL DEFAULT 'admin',
        passwordHash TEXT,
        passwordSalt TEXT,
        sessionDurationDays INTEGER NOT NULL DEFAULT 30,
        updatedAt TEXT NOT NULL
      );

      CREATE TABLE api_keys (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        keyPrefix TEXT NOT NULL,
        keyHash TEXT NOT NULL UNIQUE,
        createdAt TEXT NOT NULL,
        lastUsedAt TEXT,
        revokedAt TEXT,
        totalRequests INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE scrape_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        apiKeyId INTEGER,
        route TEXT NOT NULL,
        flightNumber TEXT,
        departureDate TEXT NOT NULL,
        cabinClass TEXT NOT NULL,
        fareTier TEXT NOT NULL,
        status TEXT NOT NULL,
        statusCode INTEGER NOT NULL,
        itineraryCount INTEGER NOT NULL DEFAULT 0,
        lowestPrice REAL,
        currency TEXT,
        errorMessage TEXT,
        durationMs INTEGER NOT NULL,
        queriedAt TEXT NOT NULL
      );
    `);

    const now = '2026-12-01T12:00:00.000Z';
    legacyDb
      .prepare(
        `INSERT INTO settings (
          id, minJitterMs, maxJitterMs, settleDelayMs, maxRequestsPerHour,
          maxRequestsPerDay, cooldownMinutes, browserRecycleScrapes,
          globalPaused, globalPausedAt, proxyUrl, updateCheckEnabled,
          onboardingCompleted, timeFormat, updatedAt
        ) VALUES (1, 4500, 9500, 3000, 25, 180, 45, 80, 0, NULL, ?, 1, 1, '24h', ?)`
      )
      .run(encryptedProxyCiphertext, now);

    legacyDb
      .prepare(
        `INSERT INTO auth_config (id, username, passwordHash, passwordSalt, sessionDurationDays, updatedAt)
         VALUES (1, 'opsadmin', 'hash123', 'salt123', 14, ?)`
      )
      .run(now);

    legacyDb
      .prepare(
        `INSERT INTO api_keys (id, name, keyPrefix, keyHash, createdAt, totalRequests)
         VALUES (7, 'FlightSentry', 'ofs_12345678', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', ?, 42)`
      )
      .run(now);

    // Insert one log linked to valid key #7 and one with an orphaned apiKeyId #999
    legacyDb
      .prepare(
        `INSERT INTO scrape_logs (
          apiKeyId, route, flightNumber, departureDate, cabinClass, fareTier,
          status, statusCode, itineraryCount, lowestPrice, currency, errorMessage, durationMs, queriedAt
        ) VALUES (7, 'DCA -> LAX', 'UA219', '2027-04-10', 'economy', 'Standard', 'Success', 200, 4, 249, 'USD', NULL, 3100, ?)`
      )
      .run(now);

    legacyDb
      .prepare(
        `INSERT INTO scrape_logs (
          apiKeyId, route, flightNumber, departureDate, cabinClass, fareTier,
          status, statusCode, itineraryCount, lowestPrice, currency, errorMessage, durationMs, queriedAt
        ) VALUES (999, 'JFK -> LHR', NULL, '2027-04-12', 'economy', 'Standard', 'SoldOut', 200, 0, NULL, 'USD', NULL, 2800, ?)`
      )
      .run(now);
  } finally {
    legacyDb.close();
  }
}

afterEach(() => {
  clearMigrationFailure();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('v0.7.0 Schema Drift Detection', () => {
  it('reports zero drift on a clean greenfield database and flags altered constraints or missing indexes', () => {
    const memDb = new Database(':memory:');
    try {
      initializeDatabase(memDb);
      const cleanReport = detectSchemaDrift(memDb);
      expect(cleanReport.hasDrift).toBe(false);
      expect(cleanReport.items).toEqual([]);

      memDb.exec('DROP INDEX idx_scrape_logs_provider_queried');
      const driftedReport = detectSchemaDrift(memDb);
      expect(driftedReport.hasDrift).toBe(true);
      expect(driftedReport.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            kind: 'missing_index',
            name: 'idx_scrape_logs_provider_queried',
          }),
        ])
      );
    } finally {
      memDb.close();
    }
  });
});

describe('v0.7.0 Exclusive Migration Lock Guard', () => {
  it('blocks concurrent lock acquisition, releases cleanly, and clears stale locks', () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, 'openfarescraper.db');

    const lock1 = acquireMigrationLock(dbPath, { timeoutMs: 200 });
    expect(fs.existsSync(lock1.lockPath)).toBe(true);

    expect(() =>
      acquireMigrationLock(dbPath, { timeoutMs: 120, pollIntervalMs: 20, staleMs: 60_000 })
    ).toThrow(/Timed out/);

    lock1.release();
    expect(fs.existsSync(lock1.lockPath)).toBe(false);

    // Simulate a crashed process leaving behind a stale lockfile
    fs.writeFileSync(lock1.lockPath, '{"pid":99999}', { mode: 0o600 });
    const pastDate = new Date(Date.now() - 10_000);
    fs.utimesSync(lock1.lockPath, pastDate, pastDate);

    const lock2 = acquireMigrationLock(dbPath, {
      timeoutMs: 200,
      pollIntervalMs: 20,
      staleMs: 1_000,
    });
    expect(fs.existsSync(lock2.lockPath)).toBe(true);
    lock2.release();
  });
});

describe('v0.7.0 Pre-Migration Binary Snapshots & Pruning', () => {
  it('captures consistent VACUUM INTO snapshots with 0600 permissions and retains only the newest 5', () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, 'openfarescraper.db');
    const liveDb = new Database(dbPath);
    try {
      initializeDatabase(liveDb);

      const backupsDir = resolveSnapshotsDir(dbPath);
      const captured: string[] = [];

      const baseMs = Date.now() - 10_000;
      for (let i = 0; i < 7; i++) {
        const snap = capturePreMigrationSnapshot(liveDb, dbPath, 5);
        captured.push(snap.filename);
        // Space mtime deterministically in the past so each new snapshot is always newest
        const filePath = path.join(backupsDir, snap.filename);
        const stamp = new Date(baseMs + i * 1000);
        fs.utimesSync(filePath, stamp, stamp);
      }

      const retained = listPreMigrationSnapshots(backupsDir);
      expect(retained).toHaveLength(5);
      expect(retained.map((s) => s.filename)).toEqual(captured.slice(-5).reverse());

      if (process.platform !== 'win32') {
        const mode = fs.statSync(path.join(backupsDir, retained[0].filename)).mode & 0o777;
        expect(mode).toBe(0o600);
      }
    } finally {
      liveDb.close();
    }
  });
});

describe('v0.7.0 Shadow-Database Migration Engine', () => {
  it('migrates a drifted legacy database atomically, moves the encrypted proxyUrl verbatim into connections, and becomes a clean no-op on reboot', () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, 'openfarescraper.db');
    const rawCiphertext =
      'v1:0123456789abcdef01234567:0123456789abcdef0123456789abcdef:deadbeefcafebabe';

    createLegacyDriftedDb(dbPath, rawCiphertext);

    const firstRun = ensureDatabaseMigrated(dbPath);
    expect(firstRun.status).toBe('migrated');
    expect(firstRun.snapshotFilename).not.toBeNull();
    expect(firstRun.error).toBeNull();
    expect(isMigrationFailed()).toBe(false);

    // Verify migrated schema, mapped legacy columns, preserved ciphertext, and FK integrity
    const migratedDb = new Database(dbPath);
    try {
      expect(detectSchemaDrift(migratedDb).hasDrift).toBe(false);
      expect(migratedDb.pragma('foreign_key_check')).toEqual([]);

      const settings = migratedDb
        .prepare('SELECT * FROM settings WHERE id = 1')
        .get() as Record<string, unknown>;
      expect(settings.googleMinJitterMs).toBe(4500);
      expect(settings.googleMaxJitterMs).toBe(9500);
      expect(settings.googleMaxRequestsPerHour).toBe(25);
      expect(settings.googleMaxRequestsPerDay).toBe(180);
      expect(settings.kayakMinJitterMs).toBe(5000);
      expect(settings.scraperRoutingMode).toBe('us_ca_google_else_kayak');
      expect(settings.timeFormat).toBe('24h');
      // v0.7.13: the single saved proxy becomes Proxy 1, still encrypted, and keeps being used for every search
      expect(settings.proxyUrl).toBeUndefined();
      expect(settings.connectionMode).toBe('always_proxy');
      const connections = migratedDb
        .prepare('SELECT * FROM connections ORDER BY position ASC')
        .all() as Array<Record<string, unknown>>;
      expect(connections).toHaveLength(1);
      expect(connections[0]).toMatchObject({
        kind: 'proxy',
        name: 'Proxy 1',
        proxyUrl: rawCiphertext,
        enabled: 1,
        position: 0,
      });

      const auth = migratedDb
        .prepare('SELECT * FROM auth_config WHERE id = 1')
        .get() as Record<string, unknown>;
      expect(auth.username).toBe('opsadmin');
      expect(auth.passwordHash).toBe('hash123');
      expect(auth.sessionDurationDays).toBe(14);

      const logs = migratedDb
        .prepare('SELECT * FROM scrape_logs ORDER BY id ASC')
        .all() as Array<Record<string, unknown>>;
      expect(logs).toHaveLength(2);
      expect(logs[0].apiKeyId).toBe(7);
      expect(logs[0].provider).toBe('google');
      expect(logs[0].returnDate).toBeNull();
      // Orphaned apiKeyId=999 neutralized to NULL so FK checks pass
      expect(logs[1].apiKeyId).toBeNull();
    } finally {
      migratedDb.close();
    }

    // Second startup is a clean no-op and does not capture another snapshot
    const secondRun = ensureDatabaseMigrated(dbPath);
    expect(secondRun.status).toBe('clean');
    expect(secondRun.snapshotFilename).toBeNull();
    expect(listPreMigrationSnapshots(resolveSnapshotsDir(dbPath))).toHaveLength(1);
  });

  it('migrates a database with no saved proxy to an empty list that uses the direct connection', () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, 'openfarescraper.db');
    createLegacyDriftedDb(dbPath, '');

    expect(ensureDatabaseMigrated(dbPath).status).toBe('migrated');
    const migratedDb = new Database(dbPath);
    try {
      const settings = migratedDb.prepare('SELECT connectionMode FROM settings WHERE id = 1').get() as {
        connectionMode: string;
      };
      expect(settings.connectionMode).toBe('proxy_when_blocked');
      expect(migratedDb.prepare('SELECT COUNT(*) AS n FROM connections').get()).toEqual({ n: 0 });
      // v0.7.13: connection rests table and the connection on each log row
      expect(migratedDb.prepare('SELECT COUNT(*) AS n FROM connection_cooldowns').get()).toEqual({ n: 0 });
      const logColumns = migratedDb.prepare('PRAGMA table_info(scrape_logs)').all() as Array<{ name: string }>;
      expect(logColumns.map((c) => c.name)).toContain('connectionName');
    } finally {
      migratedDb.close();
    }
  });

  it('aborts safely on validation failure without modifying live DB, pauses scrapes (HTTP 503), and exposes recovery banner', async () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, 'openfarescraper.db');
    const rawCiphertext =
      'v1:0123456789abcdef01234567:0123456789abcdef0123456789abcdef:abcd1234';

    // Mint an API key in the :memory: test DB before simulating a migration failure
    const { rawKey, keyPrefix, keyHash } = generateApiKey();
    apiKeysDb.create('Vitest Migration Health Key', keyPrefix, keyHash);

    createLegacyDriftedDb(dbPath, rawCiphertext);
    const liveBytesBefore = fs.readFileSync(dbPath);

    const failedRun = ensureDatabaseMigrated(dbPath, {
      beforeSwapHook: () => {
        throw new Error('Simulated shadow verification failure');
      },
    });

    expect(failedRun.status).toBe('failed');
    expect(failedRun.error).toContain('Simulated shadow verification failure');
    expect(failedRun.snapshotFilename).not.toBeNull();
    expect(isMigrationFailed()).toBe(true);

    // Live DB must be byte-for-byte untouched and shadow artifacts removed
    expect(fs.readFileSync(dbPath).equals(liveBytesBefore)).toBe(true);
    expect(fs.existsSync(`${dbPath}.migrating.db`)).toBe(false);

    // Pre-scrape allowance & orchestrator pause scrapes with HTTP 503
    const allowance = checkPreScrapeAllowance('google');
    expect(allowance.allowed).toBe(false);
    expect(allowance.paused).toBe(true);

    const scrapeResult = await executeOrchestratedScrape(
      {
        origin: 'DCA',
        destination: 'LAX',
        departureDate: '2027-06-10',
        cabinClass: 'economy',
        fareTier: 'Standard',
        currency: 'USD',
      },
      null
    );
    expect(scrapeResult.httpStatus).toBe(503);
    expect(scrapeResult.response.status).toBe('Paused');

    // /api/v1/health reports paused state
    const healthRes = await getV1Health(
      new NextRequest('http://localhost:4001/api/v1/health', {
        headers: { Authorization: `Bearer ${rawKey}` },
      })
    );
    expect(healthRes.status).toBe(200);
    const healthBody = await healthRes.json();
    expect(healthBody.status).toBe('paused');
    expect(healthBody.state).toBe('paused');
    expect(healthBody.paused).toBe(true);

    // Authenticated system banner payload surfaces migrationFailure recovery notice
    const bannerStatus = buildUpdateBannerStatus();
    expect(bannerStatus.migrationFailure).toEqual(
      expect.objectContaining({
        reason: 'Simulated shadow verification failure',
        snapshotFilename: failedRun.snapshotFilename,
      })
    );
  });
});