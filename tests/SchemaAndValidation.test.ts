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

describe('v0.6.3 Portable JSON Backup Export & Import', () => {
  it('imports legacy v0.6.2 backups cleanly and round-trips v0.6.3 settings', () => {
    const legacyBackup = {
      format: 'openfarescraper-backup',
      schemaVersion: 1,
      appVersion: '0.6.2',
      exportedAt: '2026-12-13T00:00:00Z',
      scopes: { settings: true, secrets: false, apiKeys: false, logs: true },
      settings: {
        minJitterMs: 4500,
        maxJitterMs: 9500,
        settleDelayMs: 2500,
        maxRequestsPerHour: 25,
        maxRequestsPerDay: 160,
        cooldownMinutes: 45,
        browserRecycleScrapes: 90,
        timeFormat: '24h',
      },
      scrapeLogs: [
        {
          route: 'DCA -> LAX',
          flightNumber: 'UA219',
          departureDate: '2027-03-10',
          cabinClass: 'economy',
          fareTier: 'Standard',
          status: 'Success',
          statusCode: 200,
          itineraryCount: 5,
          lowestPrice: 199,
          currency: 'USD',
          errorMessage: null,
          durationMs: 3200,
          queriedAt: '2026-12-13T01:00:00Z',
        },
      ],
    };

    const legacySummary = importBackupJson(legacyBackup);
    expect(legacySummary.settingsUpdated).toBe(true);
    expect(legacySummary.scrapeLogsImported).toBe(1);

    const afterLegacy = getPublicSettings();
    expect(afterLegacy.googleMinJitterMs).toBe(4500);
    expect(afterLegacy.scraperRoutingMode).toBe('us_ca_google_else_kayak');
    expect(afterLegacy.googleFailbackToKayak).toBe(true);
    expect(afterLegacy.kayakAllowMajorOtas).toBe(false);

    const roundTripBackup = {
      ...legacyBackup,
      scrapeLogs: [
        {
          ...legacyBackup.scrapeLogs[0],
          provider: 'kayak',
          returnDate: '2027-03-17',
          queriedAt: '2026-12-13T02:00:00Z',
        },
      ],
    };
    importBackupJson(roundTripBackup);

    const exported = exportBackupJson({
      settings: true,
      secrets: false,
      apiKeys: false,
      logs: true,
    });
    expect(exported.settings?.scraperRoutingMode).toBe('us_ca_google_else_kayak');
    expect(exported.settings?.kayakMinJitterMs).toBe(5000);
    expect(exported.scrapeLogs?.[0]?.provider).toBe('kayak');
    expect(exported.scrapeLogs?.[0]?.returnDate).toBe('2027-03-17');
    expect(exported.scrapeLogs?.[1]?.provider).toBe('google');
    expect(exported.scrapeLogs?.[1]?.returnDate).toBeNull();
    expect(exported.scrapeLogs?.[1]?.passengers).toBe(1);
  });
});