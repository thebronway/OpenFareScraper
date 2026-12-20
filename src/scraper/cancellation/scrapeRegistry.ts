import { randomUUID } from 'node:crypto';

/** Who started a search: an API key ID, or null for the admin's Live Test Scrape. */
export type ScrapeOwner = number | null;

export type ScrapeCancelOutcome = 'cancelled' | 'cancelling' | 'not_found';

interface ActiveScrape {
  owner: ScrapeOwner;
  controller: AbortController;
  running: boolean;
}

// In-memory only: a search exists for the lifetime of its HTTP request in this process.
const activeScrapes = new Map<string, ActiveScrape>();

export function registerScrape(owner: ScrapeOwner): {
  scrapeId: string;
  signal: AbortSignal;
} {
  const scrapeId = randomUUID();
  const controller = new AbortController();
  activeScrapes.set(scrapeId, { owner, controller, running: false });
  return { scrapeId, signal: controller.signal };
}

export function markScrapeRunning(scrapeId: string): void {
  const entry = activeScrapes.get(scrapeId);
  if (entry) entry.running = true;
}

export function finishScrape(scrapeId: string): void {
  activeScrapes.delete(scrapeId);
}

/**
 * Cancels a search owned by the caller. Another owner's search is reported as not found,
 * so callers cannot discover which IDs exist.
 */
export function requestScrapeCancel(
  scrapeId: string,
  owner: ScrapeOwner
): ScrapeCancelOutcome {
  const entry = activeScrapes.get(scrapeId);
  if (!entry || entry.owner !== owner) {
    return 'not_found';
  }
  entry.controller.abort();
  return entry.running ? 'cancelling' : 'cancelled';
}

/** Cancels a search from the server side, for example when the client disconnects. */
export function abortScrape(scrapeId: string): void {
  activeScrapes.get(scrapeId)?.controller.abort();
}

export function getActiveScrapeCount(): number {
  return activeScrapes.size;
}
