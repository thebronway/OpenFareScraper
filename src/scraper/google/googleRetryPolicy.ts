import type { GoogleRetryReason } from './googleScrapeTrace';

/**
 * Pauses before each retry of a day, growing because Google's "more flights" errors come in
 * streaks: a retry straight after a failure usually fails too.
 */
export const GOOGLE_RETRY_BACKOFF_MS = [3_000, 8_000, 15_000] as const;

/** A day stops retrying once another attempt would take it past this. */
export const GOOGLE_DAY_TIME_BUDGET_MS = 45_000;

/** Time to allow for one page load when deciding whether another fits in the budget. */
export const GOOGLE_ATTEMPT_ESTIMATE_MS = 8_000;

/** The pause before retry number retryNumber (from 1), with up to 20% random extra. */
export function googleRetryBackoffMs(retryNumber: number, random: () => number = Math.random): number {
  const index = Math.min(Math.max(retryNumber, 1), GOOGLE_RETRY_BACKOFF_MS.length) - 1;
  const base = GOOGLE_RETRY_BACKOFF_MS[index];
  return base + Math.floor(random() * base * 0.2);
}

/** Whether another page load for the day fits within the attempt cap and the time budget. */
export function canStartAnotherGoogleAttempt(params: {
  attemptsRun: number;
  maxAttempts: number;
  elapsedMs: number;
  backoffMs: number;
}): boolean {
  if (params.attemptsRun >= params.maxAttempts) return false;
  return params.elapsedMs + params.backoffMs + GOOGLE_ATTEMPT_ESTIMATE_MS <= GOOGLE_DAY_TIME_BUDGET_MS;
}

/**
 * A new browser only helps when the page itself did not load. When Google rejects the
 * "more flights" request, the page is reloaded in the same browser.
 */
export function shouldRecycleBrowserBeforeRetry(reason: GoogleRetryReason | null): boolean {
  return reason === 'no_results';
}

/** The attempt with the most flights. On a tie, the later one, which is the most recent page. */
export function pickBestGoogleAttempt<T extends { itineraries: unknown[] }>(attempts: T[]): T {
  if (attempts.length === 0) throw new Error('pickBestGoogleAttempt needs at least one attempt.');
  return attempts.reduce((best, current) =>
    current.itineraries.length >= best.itineraries.length ? current : best
  );
}

/** The scrape log note for days where Google never loaded its full flight list. */
export function describeIncompleteGoogleDates(dates: string[]): string | null {
  if (dates.length === 0) return null;
  return `Google Flights did not load its full flight list for ${dates.join(', ')}, so only its first results are included.`;
}
