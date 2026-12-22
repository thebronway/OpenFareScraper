import { afterEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { logsDb } from '@/db/logs';
import { summarizeAttempt, summarizeTrace } from '@/components/dashboard/scrapeTraceSummary';
import { googleRetryReason } from '@/scraper/google/googleNavigationAttempt';
import {
  createGoogleScrapeTrace,
  type GoogleAttemptTrace,
  MAX_TRACE_CHARS,
  serializeGoogleTrace,
} from '@/scraper/google/googleScrapeTrace';

function attempt(overrides: Partial<GoogleAttemptTrace> = {}): GoogleAttemptTrace {
  return {
    kind: 'primary',
    number: 1,
    startMs: 0,
    totalMs: 4200,
    freshBrowser: false,
    httpStatus: 200,
    firstResultsMs: 1800,
    navigateMs: 900,
    pageState: 'results',
    cardsInitial: 12,
    cardsFinal: 12,
    moreButtonsAtEnd: 0,
    payloads: { shopping: 1, accepted: 1, errors: 0, errorSample: null, other: 2, embedded: true },
    counts: { embedded: 10, initial: 10, afterFareTier: null, afterBags: null, final: 10 },
    fareTier: { enforced: true, uiActivated: false, domStandard: true },
    bagsUpdated: false,
    expand: { skipped: null, buttonsSeen: 0, clicked: false, requestSent: false, newPayloads: 0, ms: 210 },
    retryReason: null,
    ...overrides,
  };
}

function traceWith(attempts: GoogleAttemptTrace[]) {
  const trace = createGoogleScrapeTrace({
    connection: 'Direct',
    browserActive: true,
    scrapesSinceLaunch: 4,
    settleDelayMs: 2500,
  });
  trace.days.push({
    date: '2027-01-19',
    attempts,
    keptAttempt: attempts.at(-1)?.number ?? null,
    domFallback: false,
    incomplete: false,
    returnSearch: null,
    count: attempts.at(-1)?.counts.final ?? 0,
  });
  return trace;
}

describe('Google search trace', () => {
  it('stores a full trace as JSON when it is small', () => {
    const trace = traceWith([attempt()]);
    const json = serializeGoogleTrace(trace);
    expect(json).not.toBeNull();
    expect(JSON.parse(json as string)).toEqual(trace);
  });

  it('keeps only the used attempt of each day when the trace is too long', () => {
    const many = Array.from({ length: 200 }, (_, i) =>
      attempt({ number: i + 1, kind: i === 0 ? 'primary' : 'retry' })
    );
    const json = serializeGoogleTrace(traceWith(many)) as string;
    expect(json.length).toBeLessThanOrEqual(MAX_TRACE_CHARS);
    const parsed = JSON.parse(json);
    expect(parsed.truncated).toBe(true);
    expect(parsed.days[0].attempts).toHaveLength(1);
    expect(parsed.days[0].attempts[0].number).toBe(200);
  });

  it('stores nothing when there is no trace', () => {
    expect(serializeGoogleTrace(null)).toBeNull();
  });
});

describe('Google retry reasons', () => {
  const base = {
    extractedCount: 10,
    confirmedEmptyResults: false,
    moreXhrFailed: false,
    sawShoppingError: false,
    needsSpecificFlightMatch: false,
    filteredCount: 10,
  };

  it('names why an attempt is retried', () => {
    expect(googleRetryReason({ ...base, extractedCount: 0 })).toBe('no_results');
    expect(googleRetryReason({ ...base, moreXhrFailed: true })).toBe('more_flights_failed');
    expect(googleRetryReason({ ...base, sawShoppingError: true, resultsCleared: true })).toBe('results_cleared');
    expect(
      googleRetryReason({
        ...base,
        needsSpecificFlightMatch: true,
        filteredCount: 0,
        sawShoppingError: true,
      })
    ).toBe('specific_flight_missing');
  });

  it('returns null when the result can be used', () => {
    expect(googleRetryReason(base)).toBeNull();
    expect(googleRetryReason({ ...base, extractedCount: 0, confirmedEmptyResults: true })).toBeNull();
  });
});

describe('Search trace summary', () => {
  it('says when the more flights button appeared too late to be clicked', () => {
    const line = summarizeAttempt(attempt({ moreButtonsAtEnd: 1 }));
    expect(line).toContain('more flights: no button found (1 appeared later)');
    expect(line).toContain('flights 10 → 10');
  });

  it('says when Google showed its full list and no click was needed', () => {
    const expand = { skipped: 'full_list_shown' as const, buttonsSeen: 0, clicked: false, requestSent: false, newPayloads: 0, ms: 350 };
    expect(summarizeAttempt(attempt({ expand }))).toContain(
      'more flights: not needed (Google showed its full list)'
    );
    // A button that appeared after the search looked means the list was not full
    expect(summarizeAttempt(attempt({ expand, moreButtonsAtEnd: 1 }))).toContain(
      'more flights: no button found (1 appeared later)'
    );
  });

  it('describes retries, new browsers and loaded payloads', () => {
    const line = summarizeAttempt(
      attempt({
        kind: 'retry',
        number: 2,
        freshBrowser: true,
        expand: { skipped: null, buttonsSeen: 1, clicked: true, requestSent: true, newPayloads: 1, ms: 3100 },
        retryReason: 'more_flights_failed',
      })
    );
    expect(line).toContain('#2 retry');
    expect(line).toContain('new browser');
    expect(line).toContain('more flights: 1 new payload (3.1s)');
    expect(line).toContain('retried: more flights did not load');
  });

  it('summarizes the search and each day', () => {
    const summary = summarizeTrace(traceWith([attempt()]));
    expect(summary.header).toContain('Direct');
    expect(summary.header).toContain('browser warm (4 earlier searches)');
    expect(summary.days[0].heading).toBe('2027-01-19 · 10 flights · used page load #1');
    expect(summary.days[0].attempts).toHaveLength(1);
  });
});

describe('Scrape log diagnostics storage', () => {
  afterEach(() => {
    db.prepare('DELETE FROM scrape_logs').run();
  });

  function insert(diagnostics: string | null) {
    return logsDb.insert({
      apiKeyId: null,
      provider: 'google',
      route: 'DCA -> LAX',
      flightNumber: null,
      departureDate: '2027-01-19',
      returnDate: null,
      cabinClass: 'economy',
      fareTier: 'Standard',
      passengers: 1,
      carryOnBags: 0,
      checkedBags: 0,
      status: 'Success',
      statusCode: 200,
      itineraryCount: 10,
      lowestPrice: 159,
      currency: 'USD',
      errorMessage: null,
      durationMs: 4200,
      pageLoads: 1,
      diagnostics,
      queriedAt: new Date().toISOString(),
    });
  }

  it('leaves the trace out of log lists but flags that one exists', () => {
    const withTrace = insert(serializeGoogleTrace(traceWith([attempt()])));
    const without = insert(null);
    const rows = logsDb.getRecent(10);
    const traced = rows.find((r) => r.id === withTrace);
    const untraced = rows.find((r) => r.id === without);
    expect(traced?.hasDiagnostics).toBe(true);
    expect(untraced?.hasDiagnostics).toBe(false);
    expect(traced).not.toHaveProperty('diagnostics');
  });

  it('reads one entry trace by id', () => {
    const id = insert(serializeGoogleTrace(traceWith([attempt()])));
    expect(JSON.parse(logsDb.getDiagnostics(id) as string).engine).toBe('google');
    expect(logsDb.getDiagnostics(insert(null))).toBeNull();
    expect(logsDb.getDiagnostics(999_999)).toBeUndefined();
  });
});
