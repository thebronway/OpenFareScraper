import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mergeCrossProviderItineraries } from '@/scraper/itineraryMerger';
import { resetProviderPacingState } from '@/scraper/queueManager';
import { executeOrchestratedScrape, resolveRoutingDecision } from '@/scraper/scrapeOrchestrator';
import type { RouteItinerary, ScrapeExecutionResult, ScrapeRequest, ScraperSettings } from '@/types';

function makeSettings(overrides: Partial<ScraperSettings> = {}): ScraperSettings {
  return {
    id: 1,
    googleMinJitterMs: 4000,
    googleMaxJitterMs: 9000,
    googleSettleDelayMs: 2500,
    googleMaxRequestsPerHour: 20,
    googleMaxRequestsPerDay: 150,
    googleCooldownMinutes: 60,
    browserRecycleScrapes: 100,
    googleCircuitBreakerUntil: null,
    googleCircuitBreakerReason: null,
    scraperRoutingMode: 'us_ca_google_else_kayak',
    googleFailbackToKayak: true,
    kayakAllowMajorOtas: false,
    kayakAllowOtherOtas: false,
    kayakMinJitterMs: 5000,
    kayakMaxJitterMs: 5000,
    kayakSettleDelayMs: 3500,
    kayakMaxRequestsPerHour: 15,
    kayakMaxRequestsPerDay: 100,
    kayakCooldownMinutes: 90,
    kayakCircuitBreakerUntil: null,
    kayakCircuitBreakerReason: null,
    globalPaused: 0,
    globalPausedAt: null,
    connectionMode: 'proxy_when_blocked',
    githubSyncEnabled: 1,
    onboardingCompleted: 1,
    timeFormat: '12h',
    updatedAt: '2026-12-13T00:00:00Z',
    ...overrides,
  };
}

function makeItinerary(overrides: Partial<RouteItinerary> = {}): RouteItinerary {
  return {
    airline: 'UA',
    airlineName: 'United Airlines',
    flightNumber: '219',
    origin: 'DCA',
    destination: 'LAX',
    price: 250,
    totalPrice: 250,
    departureTime: '2027-07-10 08:00',
    arrivalTime: '2027-07-10 11:00',
    duration: '6h',
    durationMinutes: 360,
    stops: 0,
    isNonstop: true,
    layoverAirports: [],
    maxLayoverMinutes: null,
    provider: 'google',
    ...overrides,
  };
}

function makeExecResult(
  provider: 'google' | 'kayak',
  itineraries: RouteItinerary[],
  overrides: Partial<ScrapeExecutionResult['response']> = {},
  httpStatus = 200
): ScrapeExecutionResult {
  const best = itineraries[0] ?? null;
  return {
    httpStatus,
    response: {
      status: best ? 'Success' : 'SoldOut',
      price: best ? best.price : null,
      totalPrice: best ? (best.totalPrice ?? best.price) : null,
      currency: 'USD',
      leadingAirline: best ? best.airline : null,
      leadingFlightNumber: best ? best.flightNumber : null,
      itineraries,
      errorMessage: null,
      meta: {
        durationMs: 1200,
        retryAfter: null,
        rawPayload: null,
        tripType: 'one_way',
        provider,
        failbackUsed: false,
        failbackReasons: [],
        degradedFilters: [],
        warnings: [],
        jitterMs: 1000,
        navigationsRun: 1,
        passengers: 1,
        carryOnBags: 0,
        checkedBags: 0,
        requestedDates: ['2027-07-10'],
        returnDate: null,
      },
      ...overrides,
    },
  };
}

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

describe('v0.6.4 Routing Mode Resolution', () => {
  it('routes US/CA to Google and International to KAYAK in default mode, honoring overrides', () => {
    const defaultSettings = makeSettings();

    expect(resolveRoutingDecision(baseReq, defaultSettings)).toEqual({
      primary: 'google',
      runBoth: false,
      allowFailback: true,
    });

    expect(
      resolveRoutingDecision(
        { ...baseReq, origin: 'JFK', destination: 'LHR' },
        defaultSettings
      )
    ).toEqual({
      primary: 'kayak',
      runBoth: false,
      allowFailback: false,
    });

    expect(
      resolveRoutingDecision({ ...baseReq, provider: 'kayak' }, defaultSettings)
    ).toEqual({
      primary: 'kayak',
      runBoth: false,
      allowFailback: false,
    });

    expect(
      resolveRoutingDecision(baseReq, makeSettings({ scraperRoutingMode: 'both' }))
    ).toEqual({
      primary: 'google',
      runBoth: true,
      allowFailback: false,
    });
  });
});

describe('v0.6.4 Cross-Engine Itinerary Merger', () => {
  it('collapses identical physical flights across Google and KAYAK while preserving codeshares', () => {
    const googleFlight = makeItinerary({
      provider: 'google',
      airline: 'BA',
      flightNumber: '178',
      origin: 'JFK',
      destination: 'LHR',
      price: 550,
    });
    const kayakCheaper = makeItinerary({
      provider: 'kayak',
      airline: 'AA',
      flightNumber: '6190',
      origin: 'JFK',
      destination: 'LHR',
      price: 520,
      bookingProvider: 'American Airlines',
      bookingProviderTier: 'airlines',
    });

    const merged = mergeCrossProviderItineraries([[googleFlight], [kayakCheaper]]);
    expect(merged).toHaveLength(1);
    expect(merged[0].provider).toBe('kayak');
    expect(merged[0].price).toBe(520);
    expect(merged[0].codeshares).toEqual(['BA178']);
  });

  it('merges identical round-trip pairs across engines while keeping different return flights distinct', () => {
    const baseReturn = {
      airline: 'BA',
      airlineName: 'British Airways',
      flightNumber: '117',
      origin: 'LHR',
      destination: 'JFK',
      departureTime: '2027-07-17 08:25',
      arrivalTime: '2027-07-17 11:10',
      duration: '7h 45m',
      durationMinutes: 465,
      stops: 0,
      isNonstop: true,
      layoverAirports: [],
      maxLayoverMinutes: null,
    };

    const googleRt = makeItinerary({
      provider: 'google',
      airline: 'BA',
      flightNumber: '178',
      origin: 'JFK',
      destination: 'LHR',
      price: 840,
      returnSlice: baseReturn,
    });
    const kayakSameRtCodeshare = makeItinerary({
      provider: 'kayak',
      airline: 'AA',
      flightNumber: '6190',
      origin: 'JFK',
      destination: 'LHR',
      price: 810,
      returnSlice: { ...baseReturn, airline: 'AA', flightNumber: '6912' },
    });
    const kayakDifferentReturn = makeItinerary({
      provider: 'kayak',
      airline: 'BA',
      flightNumber: '178',
      origin: 'JFK',
      destination: 'LHR',
      price: 855,
      returnSlice: {
        ...baseReturn,
        flightNumber: '177',
        departureTime: '2027-07-17 13:10',
        arrivalTime: '2027-07-17 16:00',
      },
    });

    const merged = mergeCrossProviderItineraries([
      [googleRt],
      [kayakSameRtCodeshare, kayakDifferentReturn],
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0].price).toBe(810);
    expect(merged[0].codeshares).toEqual(['BA178']);
    expect(merged[0].returnSlice?.codeshares).toEqual(['BA117']);
    expect(merged[1].price).toBe(855);
    expect(merged[1].returnSlice?.flightNumber).toBe('177');
  });
});

describe('v0.6.4 Multi-Provider Orchestrator (Failback & Both Mode)', () => {
  beforeEach(() => {
    resetProviderPacingState();
  });

  const healthyAllowance = () => ({
    allowed: true,
    paused: false,
    reason: null,
    retryAfter: null,
    usage: { hourlyUsed: 0, hourlyLimit: 20, dailyUsed: 0, dailyLimit: 150 },
  });

  it('v0.7.13 reports in meta.connections the connection each engine used, including a switch', async () => {
    const googleBlocked = makeExecResult('google', [], {
      status: 'RateLimited',
      errorMessage: 'Google Flights returned HTTP 429.',
    }, 429);
    googleBlocked.response.meta.connections = [
      { engine: 'google', connection: 'Proxy 1', switchedFrom: 'Direct', switchReason: 'Google Flights returned HTTP 429.' },
    ];
    const kayakOk = makeExecResult('kayak', [makeItinerary({ provider: 'kayak', price: 240 })]);
    kayakOk.response.meta.connections = [
      { engine: 'kayak', connection: 'Direct', switchedFrom: null, switchReason: null },
    ];

    const res = await executeOrchestratedScrape(baseReq, null, {
      getSettings: () => makeSettings(),
      checkAllowance: () => healthyAllowance(),
      runGoogle: vi.fn().mockResolvedValue(googleBlocked),
      runKayak: vi.fn().mockResolvedValue(kayakOk),
      enqueue: async (task) => task(),
      sleep: async () => {},
    });

    expect(res.response.meta.provider).toBe('kayak');
    expect(res.response.meta.connections).toEqual([
      { engine: 'google', connection: 'Proxy 1', switchedFrom: 'Direct', switchReason: 'Google Flights returned HTTP 429.' },
      { engine: 'kayak', connection: 'Direct', switchedFrom: null, switchReason: null },
    ]);

    // No engine ran: the list is empty
    const blocked = await executeOrchestratedScrape(baseReq, null, {
      getSettings: () => makeSettings(),
      checkAllowance: () => ({ ...healthyAllowance(), allowed: false, paused: true, reason: 'Paused' }),
      enqueue: async (task) => task(),
      sleep: async () => {},
    });
    expect(blocked.response.meta.connections).toEqual([]);
  });

  it('fails back to KAYAK immediately when Google is in circuit-breaker cooldown', async () => {
    const runGoogle = vi.fn();
    const runKayak = vi.fn().mockResolvedValue(
      makeExecResult('kayak', [makeItinerary({ provider: 'kayak', price: 240 })])
    );

    const res = await executeOrchestratedScrape(baseReq, null, {
      getSettings: () => makeSettings(),
      checkAllowance: (provider) =>
        provider === 'google'
          ? {
              allowed: false,
              paused: false,
              reason: 'Google 429 cooldown',
              retryAfter: '2027-07-10T01:00:00Z',
              usage: { hourlyUsed: 0, hourlyLimit: 20, dailyUsed: 0, dailyLimit: 150 },
            }
          : healthyAllowance(),
      runGoogle,
      runKayak,
      enqueue: async (task) => task(),
      sleep: async () => {},
    });

    expect(runGoogle).not.toHaveBeenCalled();
    expect(runKayak).toHaveBeenCalledTimes(1);
    expect(res.httpStatus).toBe(200);
    expect(res.response.meta.provider).toBe('kayak');
    expect(res.response.meta.failbackUsed).toBe(true);
    expect(res.response.meta.failbackReasons).toEqual(['Google 429 cooldown']);
  });

  it('fails back from Google to KAYAK with 0ms cross-engine wait when KAYAK was not queried recently, then paces consecutive KAYAK failbacks', async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const runGoogle = vi.fn().mockResolvedValue(
      makeExecResult('google', [makeItinerary({ price: 260 })], {
        meta: {
          durationMs: 1100,
          retryAfter: null,
          rawPayload: null,
          tripType: 'one_way',
          provider: 'google',
          failbackUsed: false,
          failbackReasons: ['Requested checkedBags=1 unavailable on Google route'],
          degradedFilters: ['checked_bags'],
          warnings: [],
          jitterMs: 1200,
          navigationsRun: 1,
          passengers: 1,
          carryOnBags: 0,
          checkedBags: 1,
          requestedDates: ['2027-07-10'],
          returnDate: null,
        },
      })
    );
    const runKayak = vi.fn().mockResolvedValue(
      makeExecResult('kayak', [makeItinerary({ provider: 'kayak', price: 295 })])
    );

    const res = await executeOrchestratedScrape(
      { ...baseReq, checkedBags: 1 },
      null,
      {
        getSettings: () => makeSettings({ kayakMinJitterMs: 5000, kayakMaxJitterMs: 5000 }),
        checkAllowance: healthyAllowance,
        runGoogle,
        runKayak,
        enqueue: async (task) => task(),
        sleep,
      }
    );

    expect(runGoogle).toHaveBeenCalledTimes(1);
    expect(runKayak).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled(); // First KAYAK hit after Google incurs 0ms cross-engine sleep
    expect(res.response.meta.provider).toBe('kayak');
    expect(res.response.meta.failbackUsed).toBe(true);
    expect(res.response.meta.jitterMs).toBe(2200); // 1200 + 0 + 1000
    expect(res.response.meta.navigationsRun).toBe(2);
    expect(res.response.price).toBe(295);

    // Immediate second failback to KAYAK DOES wait for KAYAK pacing
    const res2 = await executeOrchestratedScrape(
      { ...baseReq, checkedBags: 1 },
      null,
      {
        getSettings: () => makeSettings({ kayakMinJitterMs: 5000, kayakMaxJitterMs: 5000 }),
        checkAllowance: healthyAllowance,
        runGoogle,
        runKayak,
        enqueue: async (task) => task(),
        sleep,
      }
    );
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(res2.response.meta.jitterMs).toBeGreaterThan(2200);
  });

  it('executes both engines sequentially without cross-engine sleep on cold KAYAK and merges itineraries in both mode', async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const runGoogle = vi.fn().mockResolvedValue(
      makeExecResult('google', [makeItinerary({ provider: 'google', price: 270 })])
    );
    const runKayak = vi.fn().mockResolvedValue(
      makeExecResult('kayak', [
        makeItinerary({ provider: 'kayak', price: 255 }),
        makeItinerary({
          provider: 'kayak',
          airline: 'DL',
          flightNumber: '405',
          departureTime: '2027-07-10 14:00',
          arrivalTime: '2027-07-10 17:00',
          price: 280,
        }),
      ])
    );

    const res = await executeOrchestratedScrape(
      { ...baseReq, returnDate: '2027-07-17' },
      null,
      {
        getSettings: () =>
          makeSettings({
            scraperRoutingMode: 'both',
            kayakMinJitterMs: 5000,
            kayakMaxJitterMs: 5000,
          }),
        checkAllowance: healthyAllowance,
        runGoogle,
        runKayak,
        enqueue: async (task) => task(),
        sleep,
      }
    );

    expect(sleep).not.toHaveBeenCalled();
    expect(res.httpStatus).toBe(200);
    expect(res.response.meta.tripType).toBe('round_trip');
    expect(res.response.meta.returnDate).toBe('2027-07-17');
    expect(res.response.meta.provider).toBe('both');
    expect(res.response.meta.jitterMs).toBe(2000); // 1000 + 0 + 1000
    expect(res.response.meta.navigationsRun).toBe(2);
    expect(res.response.itineraries).toHaveLength(2);
    expect(res.response.price).toBe(255);
  });

  it('paces KAYAK -> KAYAK and Google -> Google independently with 0ms wait on KAYAK -> Google', async () => {
    const { markProviderCompleted, waitForProviderPacing } = await import(
      '@/scraper/queueManager'
    );
    const sleep = vi.fn().mockResolvedValue(undefined);

    markProviderCompleted('kayak', Date.now());
    // Google has never run, so KAYAK -> Google waits 0ms
    const googleWait = await waitForProviderPacing('google', sleep);
    expect(googleWait).toBe(0);
    expect(sleep).not.toHaveBeenCalled();

    // KAYAK just ran, so KAYAK -> KAYAK waits > 0ms
    const kayakWait = await waitForProviderPacing('kayak', sleep);
    expect(kayakWait).toBeGreaterThan(0);
    expect(sleep).toHaveBeenCalledTimes(1);
  });

  it('propagates degradedFilters in both mode only from engines that contributed itineraries', async () => {
    const runGoogle = vi.fn().mockResolvedValue(
      makeExecResult('google', [makeItinerary({ provider: 'google', price: 270 })], {
        meta: {
          durationMs: 1000,
          retryAfter: null,
          rawPayload: null,
          tripType: 'one_way',
          provider: 'google',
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
      })
    );
    const runKayak = vi.fn().mockResolvedValue(
      makeExecResult('kayak', [makeItinerary({ provider: 'kayak', price: 255 })], {
        meta: {
          durationMs: 1000,
          retryAfter: null,
          rawPayload: null,
          tripType: 'one_way',
          provider: 'kayak',
          failbackUsed: false,
          failbackReasons: [],
          degradedFilters: ['exclude_basic_economy'],
          warnings: [],
          jitterMs: 0,
          navigationsRun: 1,
          passengers: 1,
          carryOnBags: 0,
          checkedBags: 0,
          requestedDates: ['2027-07-10'],
          returnDate: null,
        },
      })
    );

    const res = await executeOrchestratedScrape(baseReq, null, {
      getSettings: () => makeSettings({ scraperRoutingMode: 'both' }),
      checkAllowance: healthyAllowance,
      runGoogle,
      runKayak,
      enqueue: async (task) => task(),
      sleep: async () => {},
    });

    expect(res.response.meta.degradedFilters).toEqual(['exclude_basic_economy']);
  });
});