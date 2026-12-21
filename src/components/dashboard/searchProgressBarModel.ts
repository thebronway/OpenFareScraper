/**
 * The Live Test Scrape toast shows one card per stage of a search: a pause card for every wait
 * (pacing, between days, before a retry or a return search) and a search card for every search.
 * Each card has its own bar for its own duration.
 */

export interface ProgressSegment {
  kind: 'pause' | 'search';
  /** Counts up with each new card, so the toast can show it as a new card. */
  id: number;
  /** When the card started, in this browser's clock. */
  startedAt: number;
  /** Exact for a pause; the usual time for a search. */
  durationMs: number;
}

/** A search card reaches this on time, then creeps toward MAX_SEARCH_FRACTION if it runs long. */
const ON_TIME_SEARCH_FRACTION = 0.95;
const MAX_SEARCH_FRACTION = 0.99;
const OVERRUN_CREEP_RATE = 1.5;

/** A new card, numbered after the previous one. */
export function startSegment(
  prev: ProgressSegment | null,
  kind: ProgressSegment['kind'],
  now: number,
  durationMs: number
): ProgressSegment {
  return { kind, id: (prev?.id ?? 0) + 1, startedAt: now, durationMs: Math.max(0, durationMs) };
}

/**
 * How full a card's bar is. A pause fills exactly over its length. A search fills toward its usual
 * time, and when it runs long it keeps creeping instead of stopping, since only its result ends it.
 */
export function segmentFraction(segment: ProgressSegment, now: number): number {
  const elapsed = Math.max(0, now - segment.startedAt);
  if (segment.durationMs <= 0) return segment.kind === 'pause' ? 1 : MAX_SEARCH_FRACTION;
  const x = elapsed / segment.durationMs;
  if (segment.kind === 'pause') return Math.min(1, x);
  if (x <= 1) return ON_TIME_SEARCH_FRACTION * x;
  return (
    ON_TIME_SEARCH_FRACTION +
    (MAX_SEARCH_FRACTION - ON_TIME_SEARCH_FRACTION) * (1 - Math.exp(-(x - 1) * OVERRUN_CREEP_RATE))
  );
}
