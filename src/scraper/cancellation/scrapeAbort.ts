import type { ScrapeProgressListener } from '../progress/scrapeProgress';

/**
 * Thrown at a safe stopping point after a search has been cancelled.
 */
export class ScrapeCancelledError extends Error {
  constructor() {
    super('Search cancelled.');
    this.name = 'ScrapeCancelledError';
  }
}

/** Per-search controls passed from the API route into the orchestrator and scrapers. */
export interface ScrapeRunControl {
  signal?: AbortSignal;
  /** Called once, when the search leaves the queue and starts running. */
  onStart?: () => void;
  onProgress?: ScrapeProgressListener;
}

export function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new ScrapeCancelledError();
  }
}

/**
 * True when an error should be reported as a cancellation rather than a failure:
 * either a cancellation checkpoint threw, or the search was cancelled before the error.
 */
export function isScrapeCancelled(err: unknown, signal?: AbortSignal): boolean {
  return err instanceof ScrapeCancelledError || Boolean(signal?.aborted);
}

/** Waits for ms, ending early with ScrapeCancelledError if the search is cancelled. */
export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new ScrapeCancelledError());
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ScrapeCancelledError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, Math.max(0, ms));
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
