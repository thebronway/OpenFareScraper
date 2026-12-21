import { logsDb } from '@/db/logs';
import { settingsDb } from '@/db/settings';
import type { EngineSearchTimes, ScrapeRequest, ScraperProvider } from '@/types';

/** Used until an engine has at least 3 similar successful searches to measure. */
export const DEFAULT_STEP_MS: Record<ScraperProvider, number> = {
  google: 8_000,
  kayak: 12_000,
};

export interface ExpectedSearchPlan {
  /** The whole engine run: every step plus the pauses between them. */
  expectedMs: number;
  /** One step: a day for Google, a page load for KAYAK. */
  expectedStepMs: number;
  /** The usual pause between steps. */
  expectedWaitMs: number;
}

/**
 * How long a search like this should take on this engine, for progress bars: the usual time for
 * one step times the number of steps, plus the usual pause between steps.
 */
export function expectedSearchPlan(
  engine: ScraperProvider,
  req: ScrapeRequest,
  totalSteps: number
): ExpectedSearchPlan {
  let stepMs: number | null = null;
  let waitMs = 0;
  try {
    stepMs = logsDb.getTypicalDurationMs({
      provider: engine,
      dateCount: 1,
      roundTrip: Boolean(req.returnDate?.trim()),
    });
    const settings = settingsDb.get();
    waitMs =
      engine === 'kayak'
        ? Math.round((settings.kayakMinJitterMs + settings.kayakMaxJitterMs) / 2)
        : Math.round((settings.googleMinJitterMs + settings.googleMaxJitterMs) / 2);
  } catch {
    // An estimate is optional: never let it stop a search
  }
  const expectedStepMs = stepMs ?? DEFAULT_STEP_MS[engine];
  const steps = Math.max(1, totalSteps);
  return {
    expectedMs: steps * expectedStepMs + (steps - 1) * waitMs,
    expectedStepMs,
    expectedWaitMs: waitMs,
  };
}

/** Usual single-date search times on an engine, for the health endpoint. */
export function typicalSearchTimes(engine: ScraperProvider): EngineSearchTimes {
  const read = (roundTrip: boolean) => {
    try {
      return logsDb.getTypicalDurationMs({ provider: engine, dateCount: 1, roundTrip });
    } catch {
      return null;
    }
  };
  return { oneWayMs: read(false), roundTripMs: read(true) };
}
