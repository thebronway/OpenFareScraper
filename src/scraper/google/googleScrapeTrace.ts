/**
 * A record of what one Google Flights search did, stored with its scrape log entry.
 * It exists to explain differences between runs (how many flights were found, how long it took),
 * so it records counts and timings only: never itineraries, prices or page contents.
 */

export const GOOGLE_TRACE_VERSION = 1;

/** Traces longer than this are shortened before they are stored. */
export const MAX_TRACE_CHARS = 32_000;

export type GoogleRetryReason = 'no_results' | 'more_flights_failed' | 'specific_flight_missing';

/** What the page was showing when the attempt finished. */
export type GooglePageState = 'results' | 'empty_notice' | 'homepage' | 'consent' | 'other';

export interface GoogleExpandTrace {
  /** Why loading more flights was not tried. Null when it was tried. */
  skipped: 'nonstop_only' | 'no_results' | null;
  /** "More flights" buttons on the page when the scraper looked for one. */
  buttonsSeen: number;
  clicked: boolean;
  /** Google sent a request for more flights after the click. */
  requestSent: boolean;
  /** New usable flight payloads that arrived after the click. */
  newPayloads: number;
  ms: number;
}

export interface GoogleAttemptTrace {
  kind: 'primary' | 'retry' | 'basic_fallback' | 'return';
  /** Page load number within the day, from 1. Return-flight loads are numbered separately. */
  number: number;
  /** When the attempt started, measured from the start of the search. */
  startMs: number;
  totalMs: number;
  /** The browser was launched for this attempt (first search, connection change or recycle). */
  freshBrowser: boolean;
  httpStatus: number | null;
  /** Time until result cards or an empty-results notice appeared. Null when none appeared. */
  firstResultsMs: number | null;
  navigateMs: number;
  pageState: GooglePageState;
  /** Result cards on the page before and after loading more flights. */
  cardsInitial: number;
  cardsFinal: number;
  /** "More flights" buttons still on the page at the end of the attempt. */
  moreButtonsAtEnd: number;
  payloads: {
    shopping: number;
    /** Shopping payloads accepted after the Basic Economy check. */
    accepted: number;
    errors: number;
    /** Start of the first error response, to tell kinds of Google errors apart. */
    errorSample: string | null;
    other: number;
    embedded: boolean;
  };
  /** Flights parsed at each stage, before the request's own filters. Null when the stage did not run. */
  counts: {
    embedded: number;
    initial: number;
    afterFareTier: number | null;
    afterBags: number | null;
    final: number;
  };
  fareTier: { enforced: boolean; uiActivated: boolean; domStandard: boolean };
  bagsUpdated: boolean;
  expand: GoogleExpandTrace;
  retryReason: GoogleRetryReason | null;
}

export interface GoogleDayTrace {
  date: string;
  attempts: GoogleAttemptTrace[];
  /** The attempt number whose flights were used for this day. */
  keptAttempt: number | null;
  /** Flights were read from the page itself because no payload could be parsed. */
  domFallback: boolean;
  /** Even the best page load could not load more flights, so only the first results were kept. */
  incomplete: boolean;
  returnSearch: { pageLoads: number; count: number; attempts: GoogleAttemptTrace[] } | null;
  /** Flights found for this day, before the request's own filters. */
  count: number;
}

export interface GoogleScrapeTrace {
  v: typeof GOOGLE_TRACE_VERSION;
  engine: 'google';
  connection: string | null;
  /** The browser was already running before this search, and how many searches it had done. */
  browser: { warm: boolean; scrapesSinceLaunch: number };
  settleDelayMs: number;
  days: GoogleDayTrace[];
  /** Set when attempt details were dropped to keep the trace under MAX_TRACE_CHARS. */
  truncated?: true;
}

export function createGoogleScrapeTrace(params: {
  connection: string | null;
  browserActive: boolean;
  scrapesSinceLaunch: number;
  settleDelayMs: number;
}): GoogleScrapeTrace {
  return {
    v: GOOGLE_TRACE_VERSION,
    engine: 'google',
    connection: params.connection,
    browser: { warm: params.browserActive, scrapesSinceLaunch: params.scrapesSinceLaunch },
    settleDelayMs: params.settleDelayMs,
    days: [],
  };
}

/** Converts a trace to the JSON stored in the log, shortening it when it is too long. */
export function serializeGoogleTrace(trace: GoogleScrapeTrace | null): string | null {
  if (!trace) return null;
  const full = JSON.stringify(trace);
  if (full.length <= MAX_TRACE_CHARS) return full;

  // Keep each day's summary and only the attempt whose flights were used
  const shortened: GoogleScrapeTrace = {
    ...trace,
    truncated: true,
    days: trace.days.map((day) => ({
      ...day,
      attempts: day.attempts.filter((a) => a.number === day.keptAttempt).slice(0, 1),
    })),
  };
  const short = JSON.stringify(shortened);
  return short.length <= MAX_TRACE_CHARS ? short : null;
}
