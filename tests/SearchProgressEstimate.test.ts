import { afterEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { logsDb } from '@/db/logs';
import {
  applyLiveScrapeEvent,
  formatTravelDates,
  INITIAL_LIVE_PROGRESS,
} from '@/components/dashboard/liveScrapeProgress';
import { segmentFraction, startSegment } from '@/components/dashboard/searchProgressBarModel';
import type { ScrapeStreamEvent } from '@/services/scrapeStream/scrapeStreamEvents';
import { settingsDb } from '@/db/settings';
import { DEFAULT_STEP_MS, expectedSearchPlan } from '@/scraper/progress/expectedDuration';
import type { ScrapeRequest } from '@/types';
import { buildOpenApiSpec } from '@/utils/openapi';

const at = '2026-12-20T21:00:00.000Z';

describe('Toast card bars', () => {
  it('fills a pause card exactly over the pause', () => {
    const pause = startSegment(null, 'pause', 0, 6_000);
    expect(segmentFraction(pause, 0)).toBe(0);
    expect(segmentFraction(pause, 3_000)).toBe(0.5);
    expect(segmentFraction(pause, 6_000)).toBe(1);
    expect(segmentFraction(pause, 9_000)).toBe(1);
  });

  it('fills a search card over the usual search time, then creeps instead of stopping', () => {
    const search = startSegment(null, 'search', 0, 10_000);
    expect(segmentFraction(search, 5_000)).toBeCloseTo(0.475);
    expect(segmentFraction(search, 10_000)).toBeCloseTo(0.95);
    const late = segmentFraction(search, 15_000);
    expect(late).toBeGreaterThan(0.95);
    expect(segmentFraction(search, 30_000)).toBeGreaterThan(late);
    expect(segmentFraction(search, 300_000)).toBeLessThanOrEqual(0.99);
  });

  it('numbers each new card', () => {
    const first = startSegment(null, 'pause', 0, 1_000);
    expect(startSegment(first, 'search', 1_000, 7_000).id).toBe(first.id + 1);
  });
});

describe('Live progress text and timing', () => {
  const started: ScrapeStreamEvent = {
    type: 'engine_started',
    engine: 'google',
    totalSteps: 1,
    connection: 'Direct',
    expectedMs: 6_000,
    expectedStepMs: 6_000,
    expectedWaitMs: 0,
    at,
  };

  it('shows a pacing pause as its own card, then a new card for the search', () => {
    let state = applyLiveScrapeEvent(
      INITIAL_LIVE_PROGRESS,
      { type: 'waiting', engine: 'google', reason: 'pacing', waitMs: 6_000, at },
      0
    );
    expect(state.segment).toMatchObject({ kind: 'pause', startedAt: 0, durationMs: 6_000 });
    expect(state.detail).toBe('Pacing: waiting 6s before searching Google Flights');
    const pauseId = state.segment!.id;

    state = applyLiveScrapeEvent(state, { ...started, expectedStepMs: 7_000 }, 6_000);
    expect(state.segment).toMatchObject({ kind: 'search', startedAt: 6_000, durationMs: 7_000 });
    expect(state.segment!.id).toBe(pauseId + 1);

    // The first day keeps the card the engine started
    const searchId = state.segment!.id;
    state = applyLiveScrapeEvent(
      state,
      { type: 'step', engine: 'google', step: 1, totalSteps: 1, dates: ['2027-01-19'], at },
      6_100
    );
    expect(state.segment!.id).toBe(searchId);
  });

  it('gives each day its own search card with a pause card between', () => {
    let state = applyLiveScrapeEvent(
      INITIAL_LIVE_PROGRESS,
      { ...started, totalSteps: 2, expectedStepMs: 7_000 },
      0
    );
    state = applyLiveScrapeEvent(
      state,
      { type: 'step', engine: 'google', step: 1, totalSteps: 2, dates: ['2027-01-20'], at },
      0
    );
    state = applyLiveScrapeEvent(
      state,
      { type: 'waiting', engine: 'google', reason: 'between_dates', waitMs: 4_000, at },
      7_000
    );
    expect(state.segment).toMatchObject({ kind: 'pause', durationMs: 4_000 });
    state = applyLiveScrapeEvent(
      state,
      { type: 'step', engine: 'google', step: 2, totalSteps: 2, dates: ['2027-01-21'], at },
      11_000
    );
    expect(state.segment).toMatchObject({ kind: 'search', startedAt: 11_000, durationMs: 7_000 });
    expect(state.detail).toBe('Searching Google Flights · Day 2 of 2');
  });

  it('shows a retry pause as its own card, then a new card for the retry', () => {
    let state = applyLiveScrapeEvent(INITIAL_LIVE_PROGRESS, started, 0);
    state = applyLiveScrapeEvent(
      state,
      { type: 'waiting', engine: 'google', reason: 'retry', waitMs: 3_000, at },
      4_000
    );
    expect(state.segment).toMatchObject({ kind: 'pause', startedAt: 4_000, durationMs: 3_000 });
    state = applyLiveScrapeEvent(
      state,
      { type: 'stage', engine: 'google', stage: 'loading_results', step: 1, attempt: 2, at },
      7_000
    );
    expect(state.segment).toMatchObject({ kind: 'search', startedAt: 7_000, durationMs: 6_000 });
  });

  it('starts a search card for the return flights after their pause', () => {
    let state = applyLiveScrapeEvent(INITIAL_LIVE_PROGRESS, { ...started, totalSteps: 1 }, 0);
    state = applyLiveScrapeEvent(
      state,
      { type: 'waiting', engine: 'google', reason: 'return_search', waitMs: 5_000, at },
      6_000
    );
    expect(state.segment?.kind).toBe('pause');
    state = applyLiveScrapeEvent(
      state,
      { type: 'stage', engine: 'google', stage: 'loading_return_flights', step: 1, attempt: 1, at },
      11_000
    );
    expect(state.segment).toMatchObject({ kind: 'search', startedAt: 11_000 });
    expect(state.detail).toBe('Searching return flights · Day 1 of 1');
  });

  it('assumes a step time when the server sent none', () => {
    const { expectedMs: _a, expectedStepMs: _b, expectedWaitMs: _c, ...bare } = started as Extract<
      ScrapeStreamEvent,
      { type: 'engine_started' }
    >;
    const next = applyLiveScrapeEvent(INITIAL_LIVE_PROGRESS, bare, 0);
    expect(next.segment?.durationMs).toBe(8_000);
  });

  it('replaces the retry countdown once the page is loading again', () => {
    let state = applyLiveScrapeEvent(INITIAL_LIVE_PROGRESS, started, 0);
    state = applyLiveScrapeEvent(state, {
      type: 'waiting',
      engine: 'google',
      reason: 'retry',
      waitMs: 8_000,
      at,
    });
    expect(state.detail).toBe('Google Flights did not load every flight · trying again in 8s');
    state = applyLiveScrapeEvent(state, {
      type: 'stage',
      engine: 'google',
      stage: 'loading_results',
      step: 1,
      attempt: 2,
      at,
    });
    expect(state.detail).toBe('Searching Google Flights again (attempt 2) · Day 1 of 1');
    // Loading the rest of the list does not change the line
    const after = applyLiveScrapeEvent(state, {
      type: 'stage',
      engine: 'google',
      stage: 'loading_more_flights',
      step: 1,
      attempt: 2,
      at,
    });
    expect(after).toBe(state);
  });

  it('keeps one steady line through a normal page load', () => {
    let state = applyLiveScrapeEvent(INITIAL_LIVE_PROGRESS, started, 0);
    state = applyLiveScrapeEvent(state, {
      type: 'step',
      engine: 'google',
      step: 1,
      totalSteps: 1,
      dates: ['2027-01-19'],
      at,
    });
    const steady = state.detail;
    expect(steady).toBe('Searching Google Flights · Day 1 of 1');
    for (const stage of ['loading_results', 'loading_more_flights'] as const) {
      state = applyLiveScrapeEvent(state, { type: 'stage', engine: 'google', stage, step: 1, attempt: 1, at });
    }
    expect(state.detail).toBe(steady);
  });

  it('describes a connection retry as a connection change', () => {
    let state = applyLiveScrapeEvent(INITIAL_LIVE_PROGRESS, started, 0);
    state = applyLiveScrapeEvent(state, {
      type: 'connection_switch',
      engine: 'google',
      fromConnection: 'Direct',
      toConnection: 'Proxy',
      detail: 'Blocked',
      at,
    });
    state = applyLiveScrapeEvent(state, { type: 'waiting', engine: 'google', reason: 'retry', waitMs: 5_000, at });
    expect(state.detail).toBe('Trying the next connection in 5s');
    // The next engine start ends the switch
    expect(applyLiveScrapeEvent(state, started, 10).switchingConnection).toBe(false);
  });

  it('documents the stage event and expectedMs in the API spec', () => {
    const event = buildOpenApiSpec().components.schemas.ScrapeStreamEvent;
    expect(event.properties.type.enum).toContain('stage');
    expect(event.properties.stage.enum).toEqual(['loading_results', 'loading_more_flights', 'loading_return_flights']);
    expect(event.properties).toHaveProperty('expectedMs');
    expect(event.properties).toHaveProperty('expectedStepMs');
    expect(event.properties).toHaveProperty('expectedWaitMs');
    expect(event.properties).toHaveProperty('attempt');
  });
});

describe('Travel dates in the toast', () => {
  it('spans years in full and keeps each date on one line', () => {
    expect(formatTravelDates(['2026-12-31', '2027-01-02'])).toBe(
      'Thu,\u00a0Dec\u00a031,\u00a02026 – Sat,\u00a0Jan\u00a02,\u00a02027'
    );
    expect(formatTravelDates([])).toBe('');
  });
});

describe('Typical search times in the health endpoint', () => {
  it('documents typicalSearchMs per engine', () => {
    const spec = buildOpenApiSpec();
    const health = spec.components.schemas.HealthResponse;
    expect(health.properties.typicalSearchMs.required).toEqual(['google', 'kayak']);
    expect(spec.components.schemas.EngineSearchTimes.required).toEqual(['oneWayMs', 'roundTripMs']);
  });
});

describe('Typical search duration', () => {
  afterEach(() => {
    db.prepare('DELETE FROM scrape_logs').run();
  });

  function log(params: {
    durationMs: number;
    provider?: 'google' | 'kayak';
    status?: 'Success' | 'Error';
    departureDate?: string;
    returnDate?: string | null;
  }) {
    logsDb.insert({
      apiKeyId: null,
      provider: params.provider ?? 'google',
      route: 'DCA -> LAX',
      flightNumber: null,
      departureDate: params.departureDate ?? '2027-01-19',
      returnDate: params.returnDate ?? null,
      cabinClass: 'economy',
      fareTier: 'Standard',
      passengers: 1,
      carryOnBags: 0,
      checkedBags: 0,
      status: params.status ?? 'Success',
      statusCode: params.status === 'Error' ? 502 : 200,
      itineraryCount: 10,
      lowestPrice: 159,
      currency: 'USD',
      errorMessage: null,
      durationMs: params.durationMs,
      pageLoads: 1,
      queriedAt: new Date().toISOString(),
    });
  }

  it('estimates any number of days from one day plus the usual pauses', () => {
    const settings = settingsDb.get();
    const waitMs = Math.round((settings.googleMinJitterMs + settings.googleMaxJitterMs) / 2);
    // No history yet: the default step time
    expect(expectedSearchPlan('google', { departureDate: '2027-01-19' } as ScrapeRequest, 3)).toEqual({
      expectedMs: 3 * DEFAULT_STEP_MS.google + 2 * waitMs,
      expectedStepMs: DEFAULT_STEP_MS.google,
      expectedWaitMs: waitMs,
    });
    for (const ms of [6_000, 7_000, 8_000]) log({ durationMs: ms });
    expect(expectedSearchPlan('google', { departureDate: '2027-01-19' } as ScrapeRequest, 3).expectedStepMs).toBe(7_000);
  });

  it('is unknown with fewer than 3 similar searches', () => {
    log({ durationMs: 5_000 });
    log({ durationMs: 6_000 });
    expect(logsDb.getTypicalDurationMs({ provider: 'google', dateCount: 1, roundTrip: false })).toBeNull();
  });

  it('uses the median, so one slow search does not skew it', () => {
    for (const ms of [5_000, 6_000, 61_000]) log({ durationMs: ms });
    expect(logsDb.getTypicalDurationMs({ provider: 'google', dateCount: 1, roundTrip: false })).toBe(6_000);
    log({ durationMs: 7_000 });
    expect(logsDb.getTypicalDurationMs({ provider: 'google', dateCount: 1, roundTrip: false })).toBe(6_500);
  });

  it('only counts successful searches on the same engine, date count and trip type', () => {
    for (const ms of [5_000, 5_000, 5_000]) log({ durationMs: ms });
    log({ durationMs: 90_000, status: 'Error' });
    log({ durationMs: 90_000, provider: 'kayak' });
    log({ durationMs: 90_000, departureDate: '2027-01-19,2027-01-20' });
    log({ durationMs: 90_000, returnDate: '2027-01-25' });
    expect(logsDb.getTypicalDurationMs({ provider: 'google', dateCount: 1, roundTrip: false })).toBe(5_000);
    expect(logsDb.getTypicalDurationMs({ provider: 'kayak', dateCount: 1, roundTrip: false })).toBeNull();
  });
});
