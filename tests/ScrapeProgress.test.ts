import { beforeEach, describe, expect, it, vi } from 'vitest';
import { settingsDb } from '@/db/settings';
import { ScrapeCancelledError } from '@/scraper/cancellation/scrapeAbort';
import { emitProgress, type ScrapeProgressEvent } from '@/scraper/progress/scrapeProgress';
import { enqueueScrape, markProviderCompleted, resetProviderPacingState } from '@/scraper/queueManager';
import { executeOrchestratedScrape } from '@/scraper/scrapeOrchestrator';
import type { ScrapeExecutionResult, ScrapeRequest } from '@/types';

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

function makeResult(provider: 'google' | 'kayak', status: 'Error' | 'SoldOut'): ScrapeExecutionResult {
  return {
    httpStatus: status === 'Error' ? 502 : 200,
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

function blockQueue(): { release: () => void; done: Promise<void> } {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const done = enqueueScrape(() => gate, 'kayak');
  return { release, done };
}

beforeEach(() => {
  resetProviderPacingState();
});

describe('v0.7.12 Progress delivery', () => {
  it('never lets a failing listener throw into the search', () => {
    const listener = vi.fn(() => {
      throw new Error('stream closed');
    });
    expect(() => emitProgress(listener, { type: 'queued', position: 1 })).not.toThrow();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(() => emitProgress(undefined, { type: 'queued', position: 1 })).not.toThrow();
  });
});

describe('v0.7.12 Queue progress', () => {
  it('reports each waiting search its place in line as the queue changes', async () => {
    const blocker = blockQueue();
    const positionsA: number[] = [];
    const positionsB: number[] = [];
    const controllerA = new AbortController();

    const a = enqueueScrape(async () => 'a', 'google', {
      signal: controllerA.signal,
      onPositionChange: (p) => positionsA.push(p),
    });
    const b = enqueueScrape(async () => 'b', 'google', {
      onPositionChange: (p) => positionsB.push(p),
    });

    controllerA.abort();
    await expect(a).rejects.toBeInstanceOf(ScrapeCancelledError);

    blocker.release();
    await blocker.done;
    await expect(b).resolves.toBe('b');

    expect(positionsA).toEqual([1, 1]);
    // Second in line, then first once A was cancelled
    expect(positionsB).toEqual([2, 1]);
  });

  it('reports the pacing wait before a search starts, and the wait can be cancelled', async () => {
    markProviderCompleted('google', Date.now());
    const controller = new AbortController();
    const task = vi.fn();
    const onPacingWait = vi.fn(() => controller.abort());

    await expect(
      enqueueScrape(task, 'google', { signal: controller.signal, onPacingWait })
    ).rejects.toBeInstanceOf(ScrapeCancelledError);

    const settings = settingsDb.get();
    expect(onPacingWait).toHaveBeenCalledTimes(1);
    const [waitMs] = onPacingWait.mock.calls[0] as unknown as [number];
    expect(waitMs).toBeGreaterThan(0);
    expect(waitMs).toBeLessThanOrEqual(settings.googleMaxJitterMs);
    expect(task).not.toHaveBeenCalled();
  });
});

describe('v0.7.12 Orchestrator progress', () => {
  it('passes the listener to engines and reports the switch to KAYAK with its pacing wait', async () => {
    const events: ScrapeProgressEvent[] = [];
    markProviderCompleted('kayak', Date.now());
    const runGoogle = vi.fn().mockResolvedValue(makeResult('google', 'Error'));
    const runKayak = vi.fn().mockResolvedValue(makeResult('kayak', 'SoldOut'));
    const sleep = vi.fn().mockResolvedValue(undefined);
    const onProgress = (event: ScrapeProgressEvent) => events.push(event);

    const res = await executeOrchestratedScrape(
      baseReq,
      null,
      {
        getSettings: () => ({
          ...settingsDb.get(),
          scraperRoutingMode: 'google_only',
          googleFailbackToKayak: true,
          kayakMinJitterMs: 5000,
          kayakMaxJitterMs: 5000,
        }),
        checkAllowance: healthyAllowance,
        runGoogle,
        runKayak,
        enqueue: async (task) => task(),
        sleep,
      },
      { onProgress }
    );

    expect(res.response.meta.failbackUsed).toBe(true);
    expect(runGoogle.mock.calls[0][2]).toMatchObject({ onProgress });
    expect(runKayak.mock.calls[0][2]).toMatchObject({ onProgress });
    expect(events[0]).toEqual({
      type: 'engine_switch',
      from: 'google',
      to: 'kayak',
      reasons: ['Google Flights encountered an upstream error.'],
    });
    expect(events[1]).toMatchObject({ type: 'waiting', engine: 'kayak', reason: 'pacing' });
    expect(events).toHaveLength(2);
  });
});
