import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { initializeDatabase } from '@/db/init';
import { getPublicSettings } from '@/db/settings';
import { exportBackupJson } from '@/services/backup/exportBackup';
import { importBackupJson } from '@/services/backup/importBackup';
import { scrapeRequestSchema, updateSettingsSchema } from '@/utils/validation';

describe('v0.6.3 Greenfield SQLite Schema & Constraints', () => {
  it('seeds unified routing & KAYAK guardrail defaults and enforces CHECK constraints', () => {
    const memDb = new Database(':memory:');
    try {
      initializeDatabase(memDb);

      const settings = memDb
        .prepare('SELECT * FROM settings WHERE id = 1')
        .get() as Record<string, unknown>;

      expect(settings.scraperRoutingMode).toBe('us_ca_google_else_kayak');
      expect(settings.googleFailbackToKayak).toBe(1);
      expect(settings.kayakAllowMajorOtas).toBe(0);
      expect(settings.kayakAllowOtherOtas).toBe(0);
      expect(settings.kayakMinJitterMs).toBe(5000);
      expect(settings.kayakMaxJitterMs).toBe(12000);
      expect(settings.kayakSettleDelayMs).toBe(3500);
      expect(settings.kayakMaxRequestsPerHour).toBe(15);
      expect(settings.kayakMaxRequestsPerDay).toBe(100);
      expect(settings.kayakCooldownMinutes).toBe(90);

      expect(() => {
        memDb
          .prepare("UPDATE settings SET scraperRoutingMode = 'invalid' WHERE id = 1")
          .run();
      }).toThrow();

      expect(() => {
        memDb
          .prepare('UPDATE settings SET kayakMinJitterMs = 15000, kayakMaxJitterMs = 8000 WHERE id = 1')
          .run();
      }).toThrow();

      expect(() => {
        memDb
          .prepare(
            `INSERT INTO scrape_logs (provider, route, departureDate, cabinClass, fareTier, passengers, carryOnBags, checkedBags, status, statusCode, durationMs, queriedAt)
             VALUES ('invalid', 'DCA -> LAX', '2027-03-01', 'economy', 'Standard', 1, 0, 0, 'Success', 200, 1000, '2026-12-13T00:00:00Z')`
          )
          .run();
      }).toThrow();

      expect(() => {
        memDb
          .prepare(
            `INSERT INTO scrape_logs (provider, route, departureDate, cabinClass, fareTier, passengers, carryOnBags, checkedBags, status, statusCode, durationMs, queriedAt)
             VALUES ('google', 'DCA -> LAX', '2027-03-01', 'economy', 'Standard', 10, 0, 0, 'Success', 200, 1000, '2026-12-13T00:00:00Z')`
          )
          .run();
      }).toThrow();
    } finally {
      memDb.close();
    }
  });
});

describe('v0.6.3 Zod Validation (scrapeRequestSchema & updateSettingsSchema)', () => {
  it('validates passengers, bags, single departureDate, and multi-date departureDates[]', () => {
    const single = scrapeRequestSchema.parse({
      origin: 'DCA',
      destination: 'LAX',
      departureDate: '2027-03-10',
    });
    expect(single.passengers).toBe(1);
    expect(single.carryOnBags).toBe(0);
    expect(single.checkedBags).toBe(0);
    expect(single.departureDate).toBe('2027-03-10');
    expect(single.departureDates).toEqual(['2027-03-10']);

    const multi = scrapeRequestSchema.parse({
      origin: ['DCA', 'IAD'],
      destination: 'LAX',
      departureDates: ['2027-03-12', '2027-03-10', '2027-03-12'],
      passengers: 3,
      carryOnBags: 1,
      checkedBags: 2,
    });
    expect(multi.departureDate).toBe('2027-03-10');
    expect(multi.departureDates).toEqual(['2027-03-10', '2027-03-12']);
    expect(multi.passengers).toBe(3);
    expect(multi.carryOnBags).toBe(1);
    expect(multi.checkedBags).toBe(2);

    expect(
      scrapeRequestSchema.safeParse({
        origin: 'DCA',
        destination: 'LAX',
      }).success
    ).toBe(false);

    expect(
      scrapeRequestSchema.safeParse({
        origin: 'DCA',
        destination: 'LAX',
        departureDates: [
          '2027-03-01',
          '2027-03-02',
          '2027-03-03',
          '2027-03-04',
          '2027-03-05',
          '2027-03-06',
          '2027-03-07',
          '2027-03-08',
        ],
      }).success
    ).toBe(false);

    expect(
      scrapeRequestSchema.safeParse({
        origin: 'DCA',
        destination: 'LAX',
        departureDate: '2027-03-10',
        passengers: 0,
      }).success
    ).toBe(false);

    expect(
      scrapeRequestSchema.safeParse({
        origin: 'DCA',
        destination: 'LAX',
        departureDate: '2027-03-10',
        carryOnBags: 2,
      }).success
    ).toBe(false);

    expect(
      scrapeRequestSchema.safeParse({
        origin: 'DCA',
        destination: 'LAX',
        departureDate: '2027-03-10',
        checkedBags: 3,
      }).success
    ).toBe(false);
  });

  it('validates Option B: one-way ±3 day (7-day span) windows & departureFlexDays, and exact single dates on round-trip', () => {
    // One-way departureFlexDays: 2 expands anchor ±2 days (5 dates)
    const flexOneWay = scrapeRequestSchema.parse({
      origin: 'JFK',
      destination: 'LHR',
      departureDate: '2027-05-10',
      departureFlexDays: 2,
    });
    expect(flexOneWay.departureDates).toEqual([
      '2027-05-08',
      '2027-05-09',
      '2027-05-10',
      '2027-05-11',
      '2027-05-12',
    ]);

    // Reject one-way departureDates[] spanning more than 7 calendar days (diff > 6)
    expect(
      scrapeRequestSchema.safeParse({
        origin: 'JFK',
        destination: 'LHR',
        departureDates: ['2027-05-10', '2027-05-17'],
      }).success
    ).toBe(false);

    // Valid exact round-trip
    const validRoundTrip = scrapeRequestSchema.parse({
      origin: ['DCA', 'IAD'],
      destination: 'LAX',
      departureDate: '2027-04-10',
      returnDate: '2027-04-17',
      airline: 'AA',
      flightNumber: 'AA3283',
      returnLegs: [
        { airline: 'AA', flightNumber: '2766', origin: 'LAX', destination: 'DFW' },
        { airline: 'AA', flightNumber: '1978', origin: 'DFW', destination: 'DCA' },
      ],
    });
    expect(validRoundTrip.returnDate).toBe('2027-04-17');
    expect(validRoundTrip.returnLegs).toHaveLength(2);

    // Reject returnDate earlier than departureDate
    expect(
      scrapeRequestSchema.safeParse({
        origin: 'DCA',
        destination: 'LAX',
        departureDate: '2027-04-10',
        returnDate: '2027-04-08',
      }).success
    ).toBe(false);

    // Reject multiple departureDates or departureFlexDays > 0 on round-trip requests (Option B)
    expect(
      scrapeRequestSchema.safeParse({
        origin: 'DCA',
        destination: 'LAX',
        departureDates: ['2027-04-10', '2027-04-11'],
        returnDate: '2027-04-20',
      }).success
    ).toBe(false);

    expect(
      scrapeRequestSchema.safeParse({
        origin: 'DCA',
        destination: 'LAX',
        departureDate: '2027-04-10',
        departureFlexDays: 1,
        returnDate: '2027-04-20',
      }).success
    ).toBe(false);

    // Reject returnFlightNumber when returnDate is omitted
    expect(
      scrapeRequestSchema.safeParse({
        origin: 'DCA',
        destination: 'LAX',
        departureDate: '2027-04-10',
        returnFlightNumber: 'AA2971',
      }).success
    ).toBe(false);

    // Reject returnLegs whose endpoints are not destination -> origin
    expect(
      scrapeRequestSchema.safeParse({
        origin: 'DCA',
        destination: 'LAX',
        departureDate: '2027-04-10',
        returnDate: '2027-04-17',
        returnLegs: [
          { airline: 'AA', flightNumber: '100', origin: 'DCA', destination: 'DFW' },
          { airline: 'AA', flightNumber: '200', origin: 'DFW', destination: 'LAX' },
        ],
      }).success
    ).toBe(false);
  });

  it('validates KAYAK routing and guardrail bounds in updateSettingsSchema', () => {
    expect(
      updateSettingsSchema.safeParse({
        scraperRoutingMode: 'both',
        googleFailbackToKayak: true,
        kayakAllowMajorOtas: true,
        kayakAllowOtherOtas: false,
        kayakMinJitterMs: 6000,
        kayakMaxJitterMs: 14000,
        kayakMaxRequestsPerHour: 12,
        kayakMaxRequestsPerDay: 80,
      }).success
    ).toBe(true);

    expect(
      updateSettingsSchema.safeParse({
        kayakMinJitterMs: 12000,
        kayakMaxJitterMs: 6000,
      }).success
    ).toBe(false);

    expect(
      updateSettingsSchema.safeParse({
        kayakMaxRequestsPerHour: 50,
        kayakMaxRequestsPerDay: 20,
      }).success
    ).toBe(false);
  });
});

describe('v0.7.1 Portable JSON Backup Export & Import', () => {
  it('strips deprecated pre-v0.6.3 unprefixed keys and round-trips canonical v0.7.1 backups cleanly', () => {
    const legacyBackup = {
      format: 'openfarescraper-backup',
      schemaVersion: 1,
      appVersion: '0.6.2',
      exportedAt: '2026-12-13T00:00:00Z',
      scopes: { settings: true, secrets: false, apiKeys: false, logs: false },
      settings: {
        minJitterMs: 4500,
        maxJitterMs: 9500,
        settleDelayMs: 2500,
        maxRequestsPerHour: 25,
        maxRequestsPerDay: 160,
        cooldownMinutes: 45,
        updateCheckEnabled: false,
        sessionTtlDays: 7,
        browserRecycleScrapes: 90,
      },
    };

    const legacySummary = importBackupJson(legacyBackup);
    expect(legacySummary.settingsUpdated).toBe(true);
    expect(legacySummary.strippedUnknownFields).toBe(8);

    const afterLegacy = getPublicSettings();
    // Unprefixed legacy keys were stripped rather than remapped
    expect(afterLegacy.googleMinJitterMs).toBe(4000);
    expect(afterLegacy.browserRecycleScrapes).toBe(90);

    const canonicalBackup = {
      format: 'openfarescraper-backup',
      schemaVersion: 1,
      appVersion: '0.7.1',
      exportedAt: '2026-12-17T00:00:00Z',
      scopes: { settings: true, secrets: false, apiKeys: false, logs: true },
      settings: {
        googleMinJitterMs: 4500,
        googleMaxJitterMs: 9500,
        googleSettleDelayMs: 2500,
        googleMaxRequestsPerHour: 25,
        googleMaxRequestsPerDay: 160,
        googleCooldownMinutes: 45,
        browserRecycleScrapes: 85,
        scraperRoutingMode: 'us_ca_google_else_kayak',
        googleFailbackToKayak: true,
        kayakAllowMajorOtas: false,
        kayakAllowOtherOtas: false,
        kayakMinJitterMs: 5500,
        kayakMaxJitterMs: 12500,
        kayakSettleDelayMs: 3500,
        kayakMaxRequestsPerHour: 15,
        kayakMaxRequestsPerDay: 100,
        kayakCooldownMinutes: 90,
        sessionDurationDays: 14,
        githubSyncEnabled: true,
        timeFormat: '24h',
      },
      scrapeLogs: [
        {
          provider: 'kayak',
          route: 'DCA <-> LAX',
          flightNumber: 'UA219',
          departureDate: '2027-03-10',
          returnDate: '2027-03-17',
          cabinClass: 'economy',
          fareTier: 'Standard',
          passengers: 2,
          carryOnBags: 1,
          checkedBags: 0,
          status: 'Success',
          statusCode: 200,
          itineraryCount: 5,
          lowestPrice: 199,
          currency: 'USD',
          errorMessage: null,
          durationMs: 3200,
          queriedAt: '2026-12-17T02:00:00Z',
        },
      ],
    };

    const canonicalSummary = importBackupJson(canonicalBackup);
    expect(canonicalSummary.settingsUpdated).toBe(true);
    expect(canonicalSummary.strippedUnknownFields).toBe(0);
    expect(canonicalSummary.scrapeLogsImported).toBe(1);

    const exported = exportBackupJson({
      settings: true,
      secrets: false,
      apiKeys: false,
      logs: true,
    });
    expect(exported.settings?.googleMinJitterMs).toBe(4500);
    expect(exported.settings?.kayakMinJitterMs).toBe(5500);
    expect(exported.settings?.sessionDurationDays).toBe(14);
    expect(exported.settings?.timeFormat).toBe('24h');
    expect(exported.scrapeLogs?.[0]?.provider).toBe('kayak');
    expect(exported.scrapeLogs?.[0]?.returnDate).toBe('2027-03-17');
    expect(exported.scrapeLogs?.[0]?.passengers).toBe(2);
  });
});