import type { RouteItinerary, ScraperProvider } from '@/types';

export type ScrapeWaitReason = 'pacing' | 'between_dates' | 'retry' | 'return_search';

/**
 * Progress updates for one search. Each update is optional to consume: a search behaves
 * the same whether or not anyone listens.
 */
export type ScrapeProgressEvent =
  /** Waiting in the serial queue. position 1 = next to run. */
  | { type: 'queued'; position: number }
  /**
   * An engine started. totalSteps = days for Google, date plans (page loads) for KAYAK.
   * connection names the connection in use, e.g. "Direct" or a proxy name.
   */
  | { type: 'engine_started'; engine: ScraperProvider; totalSteps: number; connection?: string }
  /** A step started: one day for Google, or one KAYAK page covering several days. */
  | { type: 'step'; engine: ScraperProvider; step: number; totalSteps: number; dates: string[] }
  /** A wait between searches. */
  | { type: 'waiting'; engine: ScraperProvider; reason: ScrapeWaitReason; waitMs: number }
  /** A step finished. itineraries are already filtered, cheapest first. */
  | {
      type: 'step_result';
      engine: ScraperProvider;
      step: number;
      totalSteps: number;
      dates: string[];
      itineraries: RouteItinerary[];
    }
  /** Google could not be used, so the search continues on KAYAK. */
  | { type: 'engine_switch'; from: ScraperProvider; to: ScraperProvider; reasons: string[] }
  /** The connection was blocked or offline, so the engine retries once on the next connection. */
  | {
      type: 'connection_switch';
      engine: ScraperProvider;
      fromConnection: string;
      toConnection: string;
      detail: string;
    };

export type ScrapeProgressListener = (event: ScrapeProgressEvent) => void;

/** Delivers an update without letting a failing listener affect the search. */
export function emitProgress(
  listener: ScrapeProgressListener | undefined,
  event: ScrapeProgressEvent
): void {
  if (!listener) return;
  try {
    listener(event);
  } catch {
    // A broken or closed listener must never interrupt a running search
  }
}
