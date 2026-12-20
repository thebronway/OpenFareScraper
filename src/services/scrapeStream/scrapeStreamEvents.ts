import type { ScrapeProgressEvent } from '@/scraper/progress/scrapeProgress';
import type { ScrapeResponse } from '@/types';

export const SCRAPE_STREAM_CONTENT_TYPE = 'application/x-ndjson';
export const SCRAPE_STREAM_HEARTBEAT_MS = 15_000;

/**
 * One line of a streamed POST /api/v1/scrape reply. Every line has `type` and `at` (ISO time).
 * The first line is `accepted` and the last is `result` or `error`.
 */
export type ScrapeStreamEvent = (
  | { type: 'accepted'; scrapeId: string }
  | ScrapeProgressEvent
  | { type: 'heartbeat' }
  | { type: 'result'; httpStatus: number; response: ScrapeResponse }
  | { type: 'error'; message: string }
) & { at: string };

/** True when the client asked for the streamed reply with Accept: application/x-ndjson. */
export function wantsScrapeStream(acceptHeader: string | null): boolean {
  if (!acceptHeader) return false;
  return acceptHeader
    .split(',')
    .some((part) => part.split(';')[0].trim().toLowerCase() === SCRAPE_STREAM_CONTENT_TYPE);
}
