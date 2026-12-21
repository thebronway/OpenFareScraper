import { describe, expect, it } from 'vitest';
import { buildOpenApiSpec } from '@/utils/openapi';
import {
  canStartAnotherGoogleAttempt,
  describeIncompleteGoogleDates,
  GOOGLE_ATTEMPT_ESTIMATE_MS,
  GOOGLE_DAY_TIME_BUDGET_MS,
  googleRetryBackoffMs,
  isGoogleListIncomplete,
  pickBestGoogleAttempt,
  waitForPendingWithin,
  shouldRecycleBrowserBeforeRetry,
} from '@/scraper/google/googleRetryPolicy';

describe('Google retry backoff', () => {
  it('waits longer before each retry', () => {
    const noJitter = () => 0;
    expect(googleRetryBackoffMs(1, noJitter)).toBe(3_000);
    expect(googleRetryBackoffMs(2, noJitter)).toBe(8_000);
    expect(googleRetryBackoffMs(3, noJitter)).toBe(15_000);
    // Later retries keep the longest pause
    expect(googleRetryBackoffMs(9, noJitter)).toBe(15_000);
  });

  it('adds at most 20% random extra', () => {
    expect(googleRetryBackoffMs(1, () => 0.999)).toBeLessThan(3_600);
    expect(googleRetryBackoffMs(1, () => 0.5)).toBe(3_300);
  });
});

describe('Google retry budget', () => {
  it('stops at the attempt cap', () => {
    expect(
      canStartAnotherGoogleAttempt({ attemptsRun: 4, maxAttempts: 4, elapsedMs: 0, backoffMs: 0 })
    ).toBe(false);
    expect(
      canStartAnotherGoogleAttempt({ attemptsRun: 3, maxAttempts: 4, elapsedMs: 0, backoffMs: 0 })
    ).toBe(true);
  });

  it('stops when another attempt would pass the time budget', () => {
    const latestStart = GOOGLE_DAY_TIME_BUDGET_MS - GOOGLE_ATTEMPT_ESTIMATE_MS - 3_000;
    expect(
      canStartAnotherGoogleAttempt({ attemptsRun: 1, maxAttempts: 4, elapsedMs: latestStart, backoffMs: 3_000 })
    ).toBe(true);
    expect(
      canStartAnotherGoogleAttempt({ attemptsRun: 1, maxAttempts: 4, elapsedMs: latestStart + 1, backoffMs: 3_000 })
    ).toBe(false);
  });

  it('fits the slow streak seen on dev (three failed loads) inside the budget', () => {
    // Each load took about 4 to 5 seconds when Google rejected more flights
    let elapsed = 4_500;
    let attempts = 1;
    while (
      canStartAnotherGoogleAttempt({
        attemptsRun: attempts,
        maxAttempts: 4,
        elapsedMs: elapsed,
        backoffMs: googleRetryBackoffMs(attempts, () => 0),
      })
    ) {
      elapsed += googleRetryBackoffMs(attempts, () => 0) + 4_500;
      attempts += 1;
    }
    expect(attempts).toBe(3);
    expect(elapsed).toBeLessThanOrEqual(GOOGLE_DAY_TIME_BUDGET_MS);
  });
});

describe('Google retry browser handling', () => {
  it('starts a new browser only when the page itself failed', () => {
    expect(shouldRecycleBrowserBeforeRetry('no_results')).toBe(true);
    expect(shouldRecycleBrowserBeforeRetry('more_flights_failed')).toBe(false);
    expect(shouldRecycleBrowserBeforeRetry('results_cleared')).toBe(false);
    expect(shouldRecycleBrowserBeforeRetry('specific_flight_missing')).toBe(false);
    expect(shouldRecycleBrowserBeforeRetry(null)).toBe(false);
  });
});

describe('Waiting for Google responses', () => {
  const after = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  it('returns true once every pending response has been read', async () => {
    // As in the scraper, each read removes itself from the set when it finishes
    const pending = new Set<Promise<unknown>>();
    for (const ms of [10, 20]) {
      const read = after(ms);
      pending.add(read);
      void read.then(() => pending.delete(read));
    }
    expect(await waitForPendingWithin(pending, 1000)).toBe(true);
  });

  it('also waits for a response that arrives while waiting', async () => {
    const pending = new Set<Promise<unknown>>();
    const first = after(10).then(() => {
      const second = after(10);
      pending.add(second);
      void second.then(() => pending.delete(second));
    });
    pending.add(first);
    void first.then(() => pending.delete(first));
    expect(await waitForPendingWithin(pending, 1000)).toBe(true);
    expect(pending.size).toBe(0);
  });

  it('stops at the limit when a response is still arriving', async () => {
    const pending = new Set<Promise<unknown>>([after(5000)]);
    const startedAt = Date.now();
    expect(await waitForPendingWithin(pending, 50)).toBe(false);
    expect(Date.now() - startedAt).toBeLessThan(1000);
  });
});

describe('Picking the attempt to keep', () => {
  const attempt = (id: string, count: number) => ({ id, itineraries: Array.from({ length: count }) });

  it('keeps the attempt with the most flights, even when a later one found fewer', () => {
    expect(pickBestGoogleAttempt([attempt('a', 10), attempt('b', 66), attempt('c', 10)]).id).toBe('b');
  });

  it('keeps the later attempt on a tie', () => {
    expect(pickBestGoogleAttempt([attempt('a', 10), attempt('b', 10)]).id).toBe('b');
  });

  it('refuses an empty list', () => {
    expect(() => pickBestGoogleAttempt([])).toThrow();
  });
});

describe('Incomplete results warning', () => {
  it('applies when Google would not load more flights or cleared the results after an error', () => {
    expect(isGoogleListIncomplete('more_flights_failed')).toBe(true);
    expect(isGoogleListIncomplete('results_cleared')).toBe(true);
    expect(isGoogleListIncomplete('no_results')).toBe(false);
    expect(isGoogleListIncomplete('specific_flight_missing')).toBe(false);
    expect(isGoogleListIncomplete(null)).toBe(false);
  });

  it('is documented in the API spec', () => {
    const meta = buildOpenApiSpec().components.schemas.ScrapeMeta;
    expect(meta.properties.warnings.items.enum).toContain('google_results_incomplete');
  });
});

describe('Incomplete results note', () => {
  it('names the dates that only have first results', () => {
    expect(describeIncompleteGoogleDates([])).toBeNull();
    expect(describeIncompleteGoogleDates(['2027-01-19', '2027-01-20'])).toBe(
      'Google Flights did not load its full flight list for 2027-01-19, 2027-01-20, so only its first results are included.'
    );
  });
});
