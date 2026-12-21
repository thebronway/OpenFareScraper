import type { ScrapeStreamEvent } from '@/services/scrapeStream/scrapeStreamEvents';
import type { RouteItinerary, ScraperProvider } from '@/types';
import { formatDateTime } from '@/utils/formatDateTime';
import { type ProgressSegment, startSegment } from './searchProgressBarModel';

export interface LiveScrapeProgress {
  detail: string;
  engine: ScraperProvider | null;
  step: number;
  totalSteps: number;
  /** Matching itineraries from the steps that have finished, cheapest first. */
  partialItineraries: RouteItinerary[];
  /** The toast card being shown: a pause or a search, each with its own bar. Null at first. */
  segment: ProgressSegment | null;
  /** Usual time for one step of the current engine, from engine_started. */
  stepMs: number;
  /** A blocked or offline connection is being swapped for the next one. */
  switchingConnection: boolean;
  /** Departure dates of the current step. */
  dates: string[];
}

export const INITIAL_LIVE_PROGRESS: LiveScrapeProgress = {
  detail: 'Sending search...',
  engine: null,
  step: 0,
  totalSteps: 0,
  partialItineraries: [],
  segment: null,
  stepMs: 8_000,
  switchingConnection: false,
  dates: [],
};

/** Step time to assume when the server sent none. */
const FALLBACK_STEP_MS = 8_000;

/** A new search card for one step, sized to the engine's usual step time. */
function searchCard(prev: LiveScrapeProgress, now: number, stepMs = prev.stepMs): ProgressSegment {
  return startSegment(prev.segment, 'search', now, stepMs);
}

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

/**
 * A travel date (YYYY-MM-DD) as "Tue, Jan 19, 2027". It is a calendar day, so no timezone shifts
 * it. Non-breaking spaces keep a date on one line when the toast wraps.
 */
function formatTravelDate(date: string, withYear = true): string {
  return formatDateTime(
    `${date}T12:00:00Z`,
    {
      timezone: 'UTC',
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      ...(withYear ? { year: 'numeric' } : {}),
    },
    date
  ).replace(/ /g, '\u00a0');
}

/** One date, or a range such as "Mon, Feb 9 – Wed, Feb 11, 2027". */
export function formatTravelDates(dates: string[]): string {
  if (dates.length === 0) return '';
  const first = dates[0];
  const last = dates[dates.length - 1];
  if (dates.length === 1 || first === last) return formatTravelDate(first);
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  return `${formatTravelDate(first, !sameYear)} – ${formatTravelDate(last)}`;
}

/** The toast's second line: the dates being searched and what has been found so far. */
export function liveProgressContext(progress: LiveScrapeProgress): string | null {
  const parts = [formatTravelDates(progress.dates)];
  const found = progress.partialItineraries.length;
  if (found > 0) parts.push(`${found} ${found === 1 ? 'itinerary' : 'itineraries'} so far`);
  const text = parts.filter(Boolean).join(' · ');
  return text || null;
}

/** Google steps are days; KAYAK steps are page loads that each cover several days. */
function stepLabel(engine: ScraperProvider, step: number, totalSteps: number): string {
  return engine === 'kayak'
    ? `Page ${step} of ${totalSteps}`
    : `Day ${step} of ${totalSteps}`;
}

/** Folds one stream update into the progress shown in Live Test Scrape. */
export function applyLiveScrapeEvent(
  prev: LiveScrapeProgress,
  event: ScrapeStreamEvent,
  now: number = Date.now()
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
        ...(() => {
          const stepMs =
            event.expectedStepMs ??
            (event.expectedMs ? event.expectedMs / Math.max(1, event.totalSteps) : FALLBACK_STEP_MS);
          return { stepMs, segment: searchCard(prev, now, stepMs) };
        })(),
        switchingConnection: false,
        detail: `Starting ${ENGINE_LABELS[event.engine]} (${plural(
          event.totalSteps,
          event.engine === 'kayak' ? 'page load' : 'day'
        )})${event.connection ? ` via ${event.connection}` : ''}`,
      };
    case 'step':
      return {
        ...prev,
        engine: event.engine,
        step: event.step,
        totalSteps: event.totalSteps,
        dates: event.dates,
        // The first step keeps the card the engine started; later steps follow a pause card
        segment:
          prev.segment?.kind === 'search' && prev.step === 0 ? prev.segment : searchCard(prev, now),
        detail: `Searching ${ENGINE_LABELS[event.engine]} · ${stepLabel(event.engine, event.step, event.totalSteps)}`,
      };
    case 'stage': {
      const step = stepLabel(event.engine, event.step, prev.totalSteps || event.step);
      // A search after a pause gets a new card; other stages keep the current one
      if (event.stage === 'loading_return_flights') {
        return {
          ...prev,
          segment: searchCard(prev, now),
          detail: `Searching return flights · ${step}`,
        };
      }
      if (event.stage !== 'loading_results' || event.attempt <= 1) return prev;
      return {
        ...prev,
        segment: searchCard(prev, now),
        detail: `Searching ${ENGINE_LABELS[event.engine]} again (attempt ${event.attempt}) · ${step}`,
      };
    }
    case 'waiting': {
      const wait = formatSeconds(event.waitMs);
      const text =
        event.reason === 'between_dates'
          ? `Waiting ${wait} before the next ${event.engine === 'kayak' ? 'page' : 'day'}`
          : event.reason === 'retry'
            ? prev.switchingConnection
              ? `Trying the next connection in ${wait}`
              : `${ENGINE_LABELS[event.engine]} did not load every flight · trying again in ${wait}`
            : event.reason === 'return_search'
              ? `Waiting ${wait} before the return-flight search`
              : `Pacing: waiting ${wait} before searching ${ENGINE_LABELS[event.engine]}`;
      // Every pause gets its own card, with a bar that fills over exactly the pause
      return {
        ...prev,
        detail: text,
        segment: startSegment(prev.segment, 'pause', now, event.waitMs),
      };
    }
    case 'step_result': {
      const partialItineraries = [...prev.partialItineraries, ...event.itineraries].sort(
        (a, b) => a.price - b.price
      );
      return {
        ...prev,
        partialItineraries,
        detail: `${ENGINE_LABELS[event.engine]} · ${stepLabel(event.engine, event.step, event.totalSteps)} done`,
      };
    }
    case 'connection_switch':
      // The retry searches every day again, so results from the failed attempt are dropped
      return {
        ...prev,
        partialItineraries: [],
        switchingConnection: true,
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
