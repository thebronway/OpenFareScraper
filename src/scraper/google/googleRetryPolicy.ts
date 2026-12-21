import type { GoogleRetryReason } from './googleScrapeTrace';

/**
 * Pauses before each retry of a day, growing because Google's "more flights" errors come in
 * streaks: a retry straight after a failure usually fails too.
 */
export const GOOGLE_RETRY_BACKOFF_MS = [3_000, 8_000, 15_000] as const;

/** A day stops retrying once another attempt would take it past this. */
export const GOOGLE_DAY_TIME_BUDGET_MS = 45_000;

/**
 * Longest wait, each time, for Google's responses to finish arriving before the page load goes on.
 * One response took 35 seconds on 2026-12-21, which used up the day's whole retry budget.
 */
export const GOOGLE_RESPONSE_READ_MAX_MS = 8_000;

/**
 * Waits until every pending task has finished, including ones added while waiting, or until maxMs
 * has passed. Returns false when it stopped early. Tasks that are still running keep running.
 */
export async function waitForPendingWithin(
  pending: Set<Promise<unknown>>,
  maxMs: number
): Promise<boolean> {
  const deadline = Date.now() + maxMs;
  while (pending.size > 0) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = await Promise.race([
      Promise.allSettled(Array.from(pending)).then(() => false),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(true), remaining);
      }),
    ]);
    clearTimeout(timer);
    if (timedOut) return false;
  }
  return true;
}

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

/** The kept page load has only Google's first results, so the day is reported as incomplete. */
export function isGoogleListIncomplete(reason: GoogleRetryReason | null): boolean {
  return reason === 'more_flights_failed' || reason === 'results_cleared';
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
