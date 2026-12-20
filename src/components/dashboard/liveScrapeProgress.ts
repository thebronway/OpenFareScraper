import type { ScrapeStreamEvent } from '@/services/scrapeStream/scrapeStreamEvents';
import type { RouteItinerary, ScraperProvider } from '@/types';

export interface LiveScrapeProgress {
  detail: string;
  engine: ScraperProvider | null;
  step: number;
  totalSteps: number;
  /** Matching itineraries from the steps that have finished, cheapest first. */
  partialItineraries: RouteItinerary[];
}

export const INITIAL_LIVE_PROGRESS: LiveScrapeProgress = {
  detail: 'Sending search...',
  engine: null,
  step: 0,
  totalSteps: 0,
  partialItineraries: [],
};

const ENGINE_LABELS: Record<ScraperProvider, string> = {
  google: 'Google Flights',
  kayak: 'KAYAK',
};

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function formatSeconds(ms: number): string {
  return `${Math.max(1, Math.round(ms / 1000))}s`;
}

function formatDates(dates: string[]): string {
  if (dates.length === 0) return '';
  if (dates.length === 1) return dates[0];
  return `${dates[0]} – ${dates[dates.length - 1]}`;
}

/** Google steps are days; KAYAK steps are page loads that each cover several days. */
function stepLabel(engine: ScraperProvider, step: number, totalSteps: number): string {
  return engine === 'kayak'
    ? `Page ${step} of ${totalSteps}`
    : `Day ${step} of ${totalSteps}`;
}

function withPartialCount(text: string, partial: RouteItinerary[]): string {
  return partial.length > 0
    ? `${text} · ${partial.length} ${partial.length === 1 ? 'itinerary' : 'itineraries'} so far`
    : text;
}

/** Folds one stream update into the progress shown in Live Test Scrape. */
export function applyLiveScrapeEvent(
  prev: LiveScrapeProgress,
  event: ScrapeStreamEvent
): LiveScrapeProgress {
  switch (event.type) {
    case 'queued':
      return {
        ...prev,
        detail:
          event.position <= 1
            ? 'Next in the queue...'
            : `Waiting in the queue · ${event.position - 1} ahead`,
      };
    case 'engine_started':
      return {
        ...prev,
        engine: event.engine,
        step: 0,
        totalSteps: event.totalSteps,
        detail: withPartialCount(
          `${ENGINE_LABELS[event.engine]} · starting (${plural(
            event.totalSteps,
            event.engine === 'kayak' ? 'page load' : 'day'
          )})${event.connection ? ` via ${event.connection}` : ''}`,
          prev.partialItineraries
        ),
      };
    case 'step':
      return {
        ...prev,
        engine: event.engine,
        step: event.step,
        totalSteps: event.totalSteps,
        detail: withPartialCount(
          `${ENGINE_LABELS[event.engine]} · ${stepLabel(event.engine, event.step, event.totalSteps)} (${formatDates(event.dates)})`,
          prev.partialItineraries
        ),
      };
    case 'waiting': {
      const wait = formatSeconds(event.waitMs);
      const text =
        event.reason === 'between_dates'
          ? `Waiting ${wait} before the next ${event.engine === 'kayak' ? 'page' : 'day'}`
          : event.reason === 'retry'
            ? `Retrying in ${wait}`
            : event.reason === 'return_search'
              ? `Waiting ${wait} before the return-flight search`
              : `Pacing: waiting ${wait} before searching ${ENGINE_LABELS[event.engine]}`;
      return { ...prev, detail: withPartialCount(text, prev.partialItineraries) };
    }
    case 'step_result': {
      const partialItineraries = [...prev.partialItineraries, ...event.itineraries].sort(
        (a, b) => a.price - b.price
      );
      return {
        ...prev,
        partialItineraries,
        detail: withPartialCount(
          `${ENGINE_LABELS[event.engine]} · ${stepLabel(event.engine, event.step, event.totalSteps)} done`,
          partialItineraries
        ),
      };
    }
    case 'connection_switch':
      // The retry searches every day again, so results from the failed attempt are dropped
      return {
        ...prev,
        partialItineraries: [],
        detail: `${ENGINE_LABELS[event.engine]}: ${event.fromConnection} unavailable, retrying via ${event.toConnection}. ${event.detail}`,
      };
    case 'engine_switch':
      return {
        ...prev,
        detail: `Switching to ${ENGINE_LABELS[event.to]}: ${event.reasons[0] ?? `${ENGINE_LABELS[event.from]} unavailable`}`,
      };
    default:
      return prev;
  }
}
