import { describe, expect, it, vi } from 'vitest';
import type { ScrapeRunControl } from '@/scraper/cancellation/scrapeAbort';
import { getActiveScrapeCount } from '@/scraper/cancellation/scrapeRegistry';
import { respondToScrape } from '@/services/scrapeStream/respondToScrape';
import { wantsScrapeStream } from '@/services/scrapeStream/scrapeStreamEvents';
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

function makeResult(status: ScrapeStatus, httpStatus: number): ScrapeExecutionResult {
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
      errorMessage: null,
      meta: {
        durationMs: 0,
        retryAfter: status === 'RateLimited' ? '2027-07-10T01:00:00Z' : null,
        rawPayload: null,
        tripType: 'one_way',
        provider: 'google',
        failbackUsed: false,
        failbackReasons: [],
        degradedFilters: [],
        warnings: [],
        jitterMs: 0,
        navigationsRun: 0,
        passengers: 1,
        carryOnBags: 0,
        checkedBags: 0,
        requestedDates: ['2027-07-10'],
        returnDate: null,
      },
    },
  };
}

async function readLines(res: Response): Promise<Array<Record<string, unknown>>> {
  const text = await res.text();
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line) as Record<string, unknown>);
}

describe('v0.7.12 Stream opt-in', () => {
  it('streams only when Accept names application/x-ndjson', () => {
    expect(wantsScrapeStream(null)).toBe(false);
    expect(wantsScrapeStream('application/json')).toBe(false);
    expect(wantsScrapeStream('*/*')).toBe(false);
    expect(wantsScrapeStream('application/x-ndjson')).toBe(true);
    expect(wantsScrapeStream('application/json, Application/X-NDJSON; q=0.9')).toBe(true);
  });
});

describe('v0.7.12 Streamed scrape reply', () => {
  it('returns the plain JSON reply when streaming was not requested', async () => {
    const execute = vi.fn(async (_req, _key, control: ScrapeRunControl) => {
      expect(control.onProgress).toBeUndefined();
      return makeResult('SoldOut', 200);
    });
    const res = await respondToScrape({ scrapeRequest: baseReq, owner: 1, stream: false, execute });

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expect(((await res.json()) as { status: string }).status).toBe('SoldOut');
    expect(getActiveScrapeCount()).toBe(0);
  });

  it('keeps the real status code and Retry-After for searches refused before queueing', async () => {
    const execute = vi.fn(async () => makeResult('RateLimited', 429));
    const res = await respondToScrape({ scrapeRequest: baseReq, owner: 1, stream: true, execute });

    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('2027-07-10T01:00:00Z');
    expect(res.headers.get('content-type')).toContain('application/json');
  });

  it('streams accepted, held and live updates, then the result, with anti-buffering headers', async () => {
    const execute = vi.fn(async (_req, _key, control: ScrapeRunControl) => {
      control.onProgress?.({ type: 'queued', position: 1 });
      control.onStart?.();
      await new Promise((resolve) => setTimeout(resolve, 5));
      control.onProgress?.({ type: 'engine_started', engine: 'google', totalSteps: 1 });
      return makeResult('SoldOut', 200);
    });
    const res = await respondToScrape({ scrapeRequest: baseReq, owner: 1, stream: true, execute });

    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/x-ndjson; charset=utf-8');
    expect(res.headers.get('x-accel-buffering')).toBe('no');
    expect(res.headers.get('cache-control')).toContain('no-transform');

    const lines = await readLines(res);
    expect(lines.map((l) => l.type)).toEqual(['accepted', 'queued', 'engine_started', 'result']);
    expect(lines[0].scrapeId).toBe(res.headers.get('x-scrape-id'));
    expect(lines.every((l) => typeof l.at === 'string')).toBe(true);
    expect(lines[3]).toMatchObject({ httpStatus: 200, response: { status: 'SoldOut' } });
    expect(getActiveScrapeCount()).toBe(0);
  });

  it('sends heartbeats while the search runs', async () => {
    const execute = vi.fn(async (_req, _key, control: ScrapeRunControl) => {
      control.onProgress?.({ type: 'queued', position: 1 });
      await new Promise((resolve) => setTimeout(resolve, 60));
      return makeResult('SoldOut', 200);
    });
    const res = await respondToScrape({
      scrapeRequest: baseReq,
      owner: 1,
      stream: true,
      heartbeatMs: 10,
      execute,
    });

    const types = (await readLines(res)).map((l) => l.type);
    expect(types.filter((t) => t === 'heartbeat').length).toBeGreaterThanOrEqual(2);
    expect(types[types.length - 1]).toBe('result');
  });

  it('cancels the search when the client stops reading the stream', async () => {
    let seenSignal: AbortSignal | undefined;
    const execute = vi.fn(async (_req, _key, control: ScrapeRunControl) => {
      seenSignal = control.signal;
      control.onProgress?.({ type: 'queued', position: 1 });
      await new Promise<void>((resolve) => control.signal?.addEventListener('abort', () => resolve()));
      return makeResult('Cancelled', 499);
    });
    const res = await respondToScrape({ scrapeRequest: baseReq, owner: 1, stream: true, execute });

    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    expect(seenSignal?.aborted).toBe(true);
  });

  it('cancels a plain JSON search when the client disconnects', async () => {
    const client = new AbortController();
    let seenSignal: AbortSignal | undefined;
    const execute = vi.fn(async (_req, _key, control: ScrapeRunControl) => {
      seenSignal = control.signal;
      await new Promise<void>((resolve) => control.signal?.addEventListener('abort', () => resolve()));
      return makeResult('Cancelled', 499);
    });
    const pending = respondToScrape({
      scrapeRequest: baseReq,
      owner: 1,
      stream: false,
      clientSignal: client.signal,
      execute,
    });
    client.abort();
    const res = await pending;

    expect(seenSignal?.aborted).toBe(true);
    expect(res.status).toBe(499);
  });
});
