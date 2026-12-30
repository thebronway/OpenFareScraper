import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RouteItinerary, ScrapeExecutionResult, ScrapeRequest, ScraperSettings } from '@/types';

const mocks = vi.hoisted(() => ({
  openPage: vi.fn(),
  parsePoll: vi.fn(),
  inspectBlock: vi.fn(),
  allowance: vi.fn(),
}));

vi.mock('@/db/logs', () => ({ logsDb: { insert: vi.fn() } }));
vi.mock('@/db/migration/state', () => ({ isMigrationFailed: () => false }));
vi.mock('@/db/settings', () => ({ settingsDb: { get: () => ({ kayakSettleDelayMs: 0 }) } }));
vi.mock('@/scraper/browserManager', () => ({
  openIsolatedKayakPage: mocks.openPage,
  recordBrowserScrape: vi.fn(),
}));
vi.mock('@/scraper/rateLimiter', () => ({
  checkPreScrapeAllowance: mocks.allowance,
  evaluateEngineSoftCooldown: () => ({ tripped: false, retryAfter: null }),
  inspectForKayakUpstreamBlock: mocks.inspectBlock,
}));
vi.mock('@/scraper/queueManager', () => ({
  enqueueScrape: vi.fn(),
  markProviderCompleted: vi.fn(),
  waitForProviderPacing: async () => 0,
}));
vi.mock('@/scraper/google/googleFlightsScraper', () => ({ runGoogleFlightsScrape: vi.fn() }));
vi.mock('@/scraper/kayak/kayakPollParser', () => ({ parseKayakPollPayloads: mocks.parsePoll }));
vi.mock('@/scraper/kayak/kayakSsrExtractor', () => ({
  extractKayakSsrPollPayload: async () => ({ status: 'complete', results: [] }),
}));
vi.mock('@/scraper/kayak/kayakDomParser', () => ({
  inspectKayakDomBagStatus: async () => ({ carryOnConfirmed: true, checkedBagsConfirmed: true }),
  parseKayakItinerariesFromDom: async () => [],
}));

import { resolveKayakWarnings } from '@/scraper/kayak/kayakReturnRoute';
import { runKayakScrape } from '@/scraper/kayak/kayakScraper';
import { buildKayakUrl } from '@/scraper/kayak/kayakUrlBuilder';
import { executeOrchestratedScrape } from '@/scraper/scrapeOrchestrator';
import { buildOpenApiSpec } from '@/utils/openapi';

const WARNING = 'airline_prices_may_be_missing';
const TRIPS_WARNING = 'matching_trips_may_be_missing';
const allowed = { allowed: true, paused: false, reason: null, retryAfter: null };

const roundTrip: ScrapeRequest = {
  origin: 'LHR',
  destination: 'FLR',
  departureDate: '2027-03-10',
  departureDates: ['2027-03-10'],
  returnDate: '2027-03-17',
  cabinClass: 'economy',
  fareTier: 'Basic',
  currency: 'USD',
};
const toLcy: ScrapeRequest = { ...roundTrip, returnDestination: 'LCY' };
const namedAirline: ScrapeRequest = { ...toLcy, includedAirlines: ['BA'] };
const tooManyAirports: ScrapeRequest = {
  ...namedAirline,
  origin: ['LHR', 'LGW', 'STN', 'LTN', 'SEN', 'SOU', 'BRS', 'BHX'],
};

function flight(flightNumber: string, origin: string, destination: string, date: string) {
  return {
    airline: 'BA',
    airlineName: 'British Airways',
    flightNumber,
    origin,
    destination,
    departureTime: `${date} 08:00`,
    arrivalTime: `${date} 11:00`,
    duration: '2h',
    durationMinutes: 120,
    stops: 0,
    isNonstop: true,
    layoverAirports: [],
  };
}

function itinerary(provider: 'google' | 'kayak', price: number): RouteItinerary {
  return {
    ...flight(provider === 'google' ? '520' : '522', 'LHR', 'FLR', '2027-03-10'),
    price,
    totalPrice: price,
    provider,
    returnSlice: flight('3280', 'FLR', 'LCY', '2027-03-17'),
  };
}

function googleResult(
  status: 'Success' | 'SoldOut' | 'Error',
  failbackReasons: string[] = []
): ScrapeExecutionResult {
  const itineraries = status === 'Success' ? [itinerary('google', 270)] : [];
  return {
    httpStatus: status === 'Error' ? 502 : 200,
    response: {
      status,
      price: itineraries[0]?.price ?? null,
      totalPrice: itineraries[0]?.price ?? null,
      currency: 'USD',
      leadingAirline: null,
      leadingFlightNumber: null,
      itineraries,
      errorMessage: status === 'Error' ? 'Google failed' : null,
      meta: {
        durationMs: 1,
        retryAfter: null,
        rawPayload: null,
        tripType: 'round_trip',
        provider: 'google',
        failbackUsed: false,
        failbackReasons,
        degradedFilters: [],
        warnings: [],
        jitterMs: 0,
        navigationsRun: 1,
        passengers: 1,
        carryOnBags: 0,
        checkedBags: 0,
        requestedDates: ['2027-03-10'],
        returnDate: '2027-03-17',
      },
    },
  };
}

function orchestrate(
  mode: ScraperSettings['scraperRoutingMode'],
  google: ScrapeExecutionResult = googleResult('Success')
) {
  return executeOrchestratedScrape(toLcy, null, {
    getSettings: () =>
      ({ scraperRoutingMode: mode, googleFailbackToKayak: true }) as ScraperSettings,
    runGoogle: async () => google,
    enqueue: async (task) => task(),
    sleep: async () => {},
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.allowance.mockReturnValue(allowed);
  mocks.inspectBlock.mockResolvedValue({ blocked: false, reason: null, retryAfter: null });
  mocks.parsePoll.mockReturnValue([itinerary('kayak', 255)]);
  mocks.openPage.mockImplementation(async () => ({
    setDefaultTimeout: vi.fn(),
    setDefaultNavigationTimeout: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    goto: async () => ({ status: () => 200 }),
    waitForTimeout: async () => {},
    close: async () => {},
  }));
});

describe('v0.7.10 missing airline price warning', () => {
  it('warns exactly when the KAYAK address is multi-city', () => {
    const cases: Array<[ScrapeRequest, boolean]> = [
      [toLcy, true],
      [{ ...toLcy, airline: 'BA' }, true],
      [tooManyAirports, true],
      [{ ...tooManyAirports, checkedBags: 1 }, true],
      [namedAirline, false],
      [{ ...toLcy, checkedBags: 1 }, false],
      [{ ...toLcy, carryOnBags: 1 }, false],
      [roundTrip, false],
      [{ ...roundTrip, returnDate: undefined }, false],
    ];
    for (const [req, multiCity] of cases) {
      const path = new URL(buildKayakUrl(req)).pathname;
      expect(/\/2027-03-10\/[A-Z,]+-[A-Z,]+\/2027-03-17\//.test(path)).toBe(multiCity);
      const combined = !multiCity && req.returnDestination !== undefined;
      expect(resolveKayakWarnings(req)).toEqual(
        multiCity ? [WARNING] : combined ? [TRIPS_WARNING] : []
      );
    }
  });

  it('reports it on KAYAK results with and without flights, using one page load', async () => {
    const found = await runKayakScrape(toLcy, null);
    expect(found.response.status).toBe('Success');
    expect(found.response.meta.warnings).toEqual([WARNING]);
    expect(mocks.openPage).toHaveBeenCalledTimes(1);

    mocks.parsePoll.mockReturnValue([]);
    const empty = await runKayakScrape(toLcy, null);
    expect(empty.response.status).toBe('SoldOut');
    expect(empty.response.meta.warnings).toEqual([WARNING]);

    const named = await runKayakScrape(namedAirline, null);
    expect(named.response.meta.warnings).toEqual([TRIPS_WARNING]);
  });

  it('reports bags as not applied only when the search is multi-city', async () => {
    const bags = { carryOnBags: 1, checkedBags: 1 };
    const combined = await runKayakScrape({ ...toLcy, ...bags }, null);
    expect(combined.response.meta.degradedFilters).toEqual([]);
    expect(combined.response.meta.warnings).toEqual([TRIPS_WARNING]);

    const multiCity = await runKayakScrape({ ...tooManyAirports, ...bags }, null);
    expect(multiCity.response.meta.degradedFilters).toEqual(['carry_on_bags', 'checked_bags']);
    expect(multiCity.response.meta.warnings).toEqual([WARNING]);
  });

  it('leaves it out when KAYAK is refused, blocked or fails', async () => {
    mocks.allowance.mockReturnValueOnce({ ...allowed, allowed: false, reason: 'Limit reached' });
    const refused = await runKayakScrape(toLcy, null);
    expect(refused.response.status).toBe('RateLimited');
    expect(refused.response.meta.warnings).toEqual([]);

    mocks.inspectBlock.mockResolvedValueOnce({ blocked: true, reason: 'Blocked', retryAfter: null });
    const blocked = await runKayakScrape(toLcy, null);
    expect(blocked.response.status).toBe('RateLimited');
    expect(blocked.response.meta.warnings).toEqual([]);

    mocks.openPage.mockRejectedValueOnce(new Error('Browser closed'));
    const failed = await runKayakScrape(toLcy, null);
    expect(failed.response.status).toBe('Error');
    expect(failed.response.meta.warnings).toEqual([]);
  });

  it('keeps it through failback and leaves it out of Google-only results', async () => {
    const failback = await orchestrate('google_only', googleResult('Error'));
    expect(failback.response.meta.failbackUsed).toBe(true);
    expect(failback.response.meta.warnings).toEqual([WARNING]);

    const googleOnly = await orchestrate('google_only');
    expect(googleOnly.response.meta.provider).toBe('google');
    expect(googleOnly.response.meta.warnings).toEqual([]);

    mocks.openPage.mockRejectedValueOnce(new Error('Browser closed'));
    const keptGoogle = await orchestrate('google_only', googleResult('Success', ['Bags unavailable']));
    expect(keptGoogle.response.meta.provider).toBe('google');
    expect(keptGoogle.response.meta.warnings).toEqual([]);
  });

  it('merges it only when KAYAK contributed flights or neither engine found any', async () => {
    const merged = await orchestrate('both');
    expect(merged.response.meta.provider).toBe('both');
    expect(merged.response.meta.warnings).toEqual([WARNING]);

    mocks.parsePoll.mockReturnValue([]);
    const googleFlightsOnly = await orchestrate('both');
    expect(googleFlightsOnly.response.status).toBe('Success');
    expect(googleFlightsOnly.response.meta.warnings).toEqual([]);

    const neither = await orchestrate('both', googleResult('SoldOut'));
    expect(neither.response.status).toBe('SoldOut');
    expect(neither.response.meta.warnings).toEqual([WARNING]);
  });

  it('returns an empty list when the request is refused before searching', async () => {
    mocks.allowance.mockReturnValue({ ...allowed, allowed: false, paused: true, reason: 'Paused' });
    const res = await orchestrate('kayak_only');
    expect(res.response.status).toBe('Paused');
    expect(res.response.meta.warnings).toEqual([]);
  });

  it('documents the field and its value', () => {
    const meta = buildOpenApiSpec().components.schemas.ScrapeMeta;
    expect(meta.required).toContain('warnings');
    expect(meta.properties.warnings.items.enum).toContain(WARNING);
    expect(meta.properties.warnings.items.enum).toContain(TRIPS_WARNING);
  });
});
