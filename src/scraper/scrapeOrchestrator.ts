import { logsDb } from '@/db/logs';
import { isMigrationFailed } from '@/db/migration/state';
import { settingsDb } from '@/db/settings';
import type { ScrapeConnectionUse, ScrapeDegradedFilter, ScrapeExecutionResult, ScrapeRequest, ScrapeResponse, ScraperProvider, ScraperSettings } from '@/types';
import { supportsGoogleBasicEconomyExclusion } from '@/utils/northAmericaAirports';
import { formatRouteLabel, resolveReturnAirports } from '@/utils/tripAirports';
import { buildCancelledResult } from './cancellation/cancelledResult';
import { withConnectionFailover } from './connectionFailover';
import { abortableSleep, isScrapeCancelled, type ScrapeRunControl, throwIfCancelled } from './cancellation/scrapeAbort';
import { runGoogleFlightsScrape } from './google/googleFlightsScraper';
import { mergeCrossProviderItineraries } from './itineraryMerger';
import { runKayakScrape } from './kayak/kayakScraper';
import { emitProgress } from './progress/scrapeProgress';
import { enqueueScrape, type EnqueueOptions, markProviderCompleted, waitForProviderPacing } from './queueManager';
import { checkPreScrapeAllowance, type RateCheckResult } from './rateLimiter';
import { formatFlightLogLabel, resolveRequestedDates } from './scrapeHelpers';

export interface RoutingDecision {
  primary: ScraperProvider;
  runBoth: boolean;
  allowFailback: boolean;
}

export interface OrchestratorDeps {
  getSettings: () => ScraperSettings;
  checkAllowance: (provider: ScraperProvider) => RateCheckResult;
  runGoogle: (
    req: ScrapeRequest,
    apiKeyId: number | null,
    control?: ScrapeRunControl
  ) => Promise<ScrapeExecutionResult>;
  runKayak: (
    req: ScrapeRequest,
    apiKeyId: number | null,
    control?: ScrapeRunControl
  ) => Promise<ScrapeExecutionResult>;
  enqueue: <T>(
    task: () => Promise<T>,
    provider: ScraperProvider,
    options?: EnqueueOptions
  ) => Promise<T>;
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
}

const defaultDeps: OrchestratorDeps = {
  getSettings: () => settingsDb.get(),
  checkAllowance: checkPreScrapeAllowance,
  runGoogle: withConnectionFailover('google', runGoogleFlightsScrape),
  runKayak: withConnectionFailover('kayak', runKayakScrape),
  enqueue: enqueueScrape,
  sleep: abortableSleep,
};

export function resolveRoutingDecision(
  req: ScrapeRequest,
  settings: Pick<ScraperSettings, 'scraperRoutingMode' | 'googleFailbackToKayak'>
): RoutingDecision {
  if (req.provider === 'google') {
    return { primary: 'google', runBoth: false, allowFailback: false };
  }
  if (req.provider === 'kayak') {
    return { primary: 'kayak', runBoth: false, allowFailback: false };
  }

  const failbackEnabled = Boolean(settings.googleFailbackToKayak);

  switch (settings.scraperRoutingMode) {
    case 'google_only':
      return {
        primary: 'google',
        runBoth: false,
        allowFailback: failbackEnabled,
      };
    case 'kayak_only':
      return { primary: 'kayak', runBoth: false, allowFailback: false };
    case 'both':
      return { primary: 'google', runBoth: true, allowFailback: false };
    case 'us_ca_google_else_kayak':
    default: {
      const { returnOrigin, returnDestination } = resolveReturnAirports(req);
      const isNorthAmericaSupported = supportsGoogleBasicEconomyExclusion(
        [req.origin, returnDestination].flat(),
        [req.destination, returnOrigin].flat()
      );
      if (isNorthAmericaSupported) {
        return {
          primary: 'google',
          runBoth: false,
          allowFailback: failbackEnabled,
        };
      }
      return { primary: 'kayak', runBoth: false, allowFailback: false };
    }
  }
}

function buildBlockedResult(
  req: ScrapeRequest,
  apiKeyId: number | null,
  provider: ScraperProvider,
  check: RateCheckResult
): ScrapeExecutionResult {
  const isPaused = check.paused;
  const status = isPaused ? 'Paused' : 'RateLimited';
  const httpStatus = isPaused ? 503 : 429;
  const returnDate = req.returnDate?.trim() || null;
  const tripType = returnDate ? 'round_trip' : 'one_way';
  const requestedDates = resolveRequestedDates(req);
  const passengers = Math.max(1, Math.min(9, Math.round(req.passengers ?? 1)));
  const carryOnBags = Math.max(0, Math.min(1, Math.round(req.carryOnBags ?? 0)));
  const checkedBags = Math.max(0, Math.min(2, Math.round(req.checkedBags ?? 0)));
  const routeLabel = formatRouteLabel(req);
  const flightLabel = formatFlightLogLabel(req);

  const response: ScrapeResponse = {
    status,
    price: null,
    totalPrice: null,
    currency: req.currency,
    leadingAirline: null,
    leadingFlightNumber: null,
    itineraries: [],
    errorMessage: check.reason,
    meta: {
      durationMs: 0,
      retryAfter: check.retryAfter,
      rawPayload: null,
      tripType,
      provider,
      failbackUsed: false,
      failbackReasons: [],
      degradedFilters: [],
      warnings: [],
      jitterMs: 0,
      navigationsRun: 0,
      passengers,
      carryOnBags,
      checkedBags,
      requestedDates,
      returnDate,
    },
  };

  if (!isMigrationFailed()) {
    logsDb.insert({
      apiKeyId,
      provider,
      route: routeLabel,
      flightNumber: flightLabel,
      departureDate: requestedDates.join(','),
      returnDate,
      cabinClass: req.cabinClass,
      fareTier: req.fareTier,
      passengers,
      carryOnBags,
      checkedBags,
      status,
      statusCode: httpStatus,
      itineraryCount: 0,
      lowestPrice: null,
      currency: req.currency,
      errorMessage: check.reason,
      durationMs: 0,
      pageLoads: 0,
      queriedAt: new Date().toISOString(),
    });
  }

  return { httpStatus, response };
}

function collectGoogleFailbackReasons(
  googleResult: ScrapeExecutionResult
): string[] {
  const reasons = new Set<string>(
    googleResult.response.meta.failbackReasons ?? []
  );
  if (googleResult.response.status === 'RateLimited') {
    reasons.add(
      googleResult.response.errorMessage ||
        'Google Flights rate-limited or tripped circuit breaker.'
    );
  } else if (googleResult.response.status === 'Error') {
    reasons.add(
      googleResult.response.errorMessage ||
        'Google Flights encountered an upstream error.'
    );
  }
  return Array.from(reasons);
}

function combineRawPayloads(a: string | null, b: string | null): string | null {
  if (a && b) return `${a}\n---ENGINE---\n${b}`;
  return a ?? b ?? null;
}

/**
 * Runs a search through the queue and engines, and reports in meta.connections which
 * connection each engine that ran used.
 */
export async function executeOrchestratedScrape(
  req: ScrapeRequest,
  apiKeyId: number | null,
  overrides?: Partial<OrchestratorDeps>,
  control?: ScrapeRunControl
): Promise<ScrapeExecutionResult> {
  const connectionsUsed: ScrapeConnectionUse[] = [];
  const result = await runOrchestratedScrape(req, apiKeyId, connectionsUsed, overrides, control);
  return {
    ...result,
    response: {
      ...result.response,
      meta: { ...result.response.meta, connections: connectionsUsed },
    },
  };
}

async function runOrchestratedScrape(
  req: ScrapeRequest,
  apiKeyId: number | null,
  connectionsUsed: ScrapeConnectionUse[],
  overrides?: Partial<OrchestratorDeps>,
  control?: ScrapeRunControl
): Promise<ScrapeExecutionResult> {
  const deps: OrchestratorDeps = { ...defaultDeps, ...overrides };
  const signal = control?.signal;
  const onProgress = control?.onProgress;
  const engineControl: ScrapeRunControl = { signal, onProgress };

  // Fast-fail before reading settings or queueing if globally paused or migration-paused
  const googleImmediate = deps.checkAllowance('google');
  if (googleImmediate.paused) {
    return buildBlockedResult(req, apiKeyId, req.provider ?? 'google', googleImmediate);
  }

  const settings = deps.getSettings();
  const decision = resolveRoutingDecision(req, settings);

  const kayakImmediate = deps.checkAllowance('kayak');
  if (decision.runBoth) {
    if (!googleImmediate.allowed && !kayakImmediate.allowed) {
      return buildBlockedResult(req, apiKeyId, 'google', googleImmediate);
    }
  } else if (decision.primary === 'kayak') {
    if (!kayakImmediate.allowed) {
      return buildBlockedResult(req, apiKeyId, 'kayak', kayakImmediate);
    }
  } else {
    if (!googleImmediate.allowed && (!decision.allowFailback || !kayakImmediate.allowed)) {
      return buildBlockedResult(req, apiKeyId, 'google', googleImmediate);
    }
  }

  const queuedAt = Date.now();
  // Set once an engine has finished and logged its own row, so a later cancel adds no second row
  let completedEngine: ScrapeExecutionResult | null = null;

  const runEngine = async (
    provider: ScraperProvider
  ): Promise<ScrapeExecutionResult> => {
    throwIfCancelled(signal);
    const result =
      provider === 'google'
        ? await deps.runGoogle(req, apiKeyId, engineControl)
        : await deps.runKayak(req, apiKeyId, engineControl);
    connectionsUsed.push(...(result.response.meta.connections ?? []));
    completedEngine = result;
    return result;
  };

  const pace = async (provider: ScraperProvider): Promise<number> => {
    const waitMs = await waitForProviderPacing(provider, (ms) => {
      emitProgress(onProgress, { type: 'waiting', engine: provider, reason: 'pacing', waitMs: ms });
      return deps.sleep(ms, signal);
    });
    throwIfCancelled(signal);
    return waitMs;
  };

  const runQueued = async (): Promise<ScrapeExecutionResult> => {
    control?.onStart?.();
    const startedAt = Date.now();
    const returnDate = req.returnDate?.trim() || null;
    const tripType = returnDate ? 'round_trip' : 'one_way';
    const requestedDates = resolveRequestedDates(req);
    const passengers = Math.max(1, Math.min(9, Math.round(req.passengers ?? 1)));
    const carryOnBags = Math.max(0, Math.min(1, Math.round(req.carryOnBags ?? 0)));
    const checkedBags = Math.max(0, Math.min(2, Math.round(req.checkedBags ?? 0)));

    // 1. Direct KAYAK route
    if (decision.primary === 'kayak' && !decision.runBoth) {
      return runEngine('kayak');
    }

    // 2. Both engines sequentially (per-provider pacing only — 0ms cross-engine wait unless KAYAK itself was queried recently)
    if (decision.runBoth) {
      const googleCheck = deps.checkAllowance('google');
      const kayakCheck = deps.checkAllowance('kayak');

      let googleRes: ScrapeExecutionResult | null = null;
      let kayakRes: ScrapeExecutionResult | null = null;
      let kayakPacingWaitMs = 0;

      if (googleCheck.allowed) {
        googleRes = await runEngine('google');
        markProviderCompleted('google');
      }

      if (kayakCheck.allowed) {
        kayakPacingWaitMs = await pace('kayak');
        kayakRes = await runEngine('kayak');
        markProviderCompleted('kayak');
      }

      if (!googleRes && !kayakRes) {
        return buildBlockedResult(req, apiKeyId, 'google', googleCheck);
      }
      if (googleRes && !kayakRes) {
        return googleRes;
      }
      if (!googleRes && kayakRes) {
        return kayakRes;
      }

      const gRes = googleRes!;
      const kRes = kayakRes!;
      const mergedItineraries = mergeCrossProviderItineraries([
        gRes.response.itineraries,
        kRes.response.itineraries,
      ]);

      const mergedDegradedSet = new Set<ScrapeDegradedFilter>();
      const includeGoogleDegraded =
        gRes.response.itineraries.length > 0 || mergedItineraries.length === 0;
      const includeKayakDegraded =
        kRes.response.itineraries.length > 0 || mergedItineraries.length === 0;
      if (includeGoogleDegraded) {
        for (const f of gRes.response.meta.degradedFilters ?? []) {
          mergedDegradedSet.add(f);
        }
      }
      if (includeKayakDegraded) {
        for (const f of kRes.response.meta.degradedFilters ?? []) {
          mergedDegradedSet.add(f);
        }
      }
      const mergedDegradedFilters = Array.from(mergedDegradedSet);
      const mergedWarnings = Array.from(
        new Set([
          ...(includeGoogleDegraded ? gRes.response.meta.warnings : []),
          ...(includeKayakDegraded ? kRes.response.meta.warnings : []),
        ])
      );

      const totalJitterMs =
        (gRes.response.meta.jitterMs ?? 0) +
        kayakPacingWaitMs +
        (kRes.response.meta.jitterMs ?? 0);
      const totalNavigations =
        (gRes.response.meta.navigationsRun ?? 0) +
        (kRes.response.meta.navigationsRun ?? 0);
      const durationMs = Date.now() - startedAt;

      if (mergedItineraries.length > 0) {
        const best = mergedItineraries[0];
        const bestTotalPrice =
          best.totalPrice ?? Math.round(best.price * passengers * 100) / 100;

        return {
          httpStatus: 200,
          response: {
            status: 'Success',
            price: best.price,
            totalPrice: bestTotalPrice,
            currency: req.currency,
            leadingAirline: best.airline,
            leadingFlightNumber: best.flightNumber || null,
            itineraries: mergedItineraries,
            errorMessage: null,
            meta: {
              durationMs,
              retryAfter: null,
              rawPayload: combineRawPayloads(
                gRes.response.meta.rawPayload,
                kRes.response.meta.rawPayload
              ),
              tripType,
              provider: 'both',
              failbackUsed: false,
              failbackReasons: [],
              degradedFilters: mergedDegradedFilters,
              warnings: mergedWarnings,
              jitterMs: totalJitterMs,
              navigationsRun: totalNavigations,
              passengers,
              carryOnBags,
              checkedBags,
              requestedDates,
              returnDate,
            },
          },
        };
      }

      const bothSoldOut =
        gRes.response.status === 'SoldOut' || kRes.response.status === 'SoldOut';
      const combinedError = [
        gRes.response.errorMessage,
        kRes.response.errorMessage,
      ]
        .filter(Boolean)
        .join(' | ');

      return {
        httpStatus: bothSoldOut ? 200 : Math.max(gRes.httpStatus, kRes.httpStatus),
        response: {
          status: bothSoldOut ? 'SoldOut' : kRes.response.status,
          price: null,
          totalPrice: null,
          currency: req.currency,
          leadingAirline: null,
          leadingFlightNumber: null,
          itineraries: [],
          errorMessage: bothSoldOut ? null : combinedError || null,
          meta: {
            durationMs,
            retryAfter:
              kRes.response.meta.retryAfter ?? gRes.response.meta.retryAfter,
            rawPayload: combineRawPayloads(
              gRes.response.meta.rawPayload,
              kRes.response.meta.rawPayload
            ),
            tripType,
            provider: 'both',
            failbackUsed: false,
            failbackReasons: [],
            degradedFilters: mergedDegradedFilters,
            warnings: mergedWarnings,
            jitterMs: totalJitterMs,
            navigationsRun: totalNavigations,
            passengers,
            carryOnBags,
            checkedBags,
            requestedDates,
            returnDate,
          },
        },
      };
    }

    // 3. Google Primary with optional Unified Capability & Cooldown Failback to KAYAK
    const googleCheck = deps.checkAllowance('google');
    if (!googleCheck.allowed) {
      if (
        !googleCheck.paused &&
        decision.allowFailback &&
        deps.checkAllowance('kayak').allowed
      ) {
        const failbackReason =
          googleCheck.reason || 'Google Flights unavailable (cooldown/quota).';
        emitProgress(onProgress, {
          type: 'engine_switch',
          from: 'google',
          to: 'kayak',
          reasons: [failbackReason],
        });
        const kayakPacingWaitMs = await pace('kayak');
        const kayakRes = await runEngine('kayak');
        markProviderCompleted('kayak');
        return {
          httpStatus: kayakRes.httpStatus,
          response: {
            ...kayakRes.response,
            meta: {
              ...kayakRes.response.meta,
              tripType,
              provider: 'kayak',
              failbackUsed: true,
              failbackReasons: [failbackReason],
              jitterMs: (kayakRes.response.meta.jitterMs ?? 0) + kayakPacingWaitMs,
              returnDate,
            },
          },
        };
      }
      return buildBlockedResult(req, apiKeyId, 'google', googleCheck);
    }

    const googleRes = await runEngine('google');
    markProviderCompleted('google');
    const failbackReasons = collectGoogleFailbackReasons(googleRes);

    if (
      decision.allowFailback &&
      failbackReasons.length > 0 &&
      deps.checkAllowance('kayak').allowed
    ) {
      emitProgress(onProgress, {
        type: 'engine_switch',
        from: 'google',
        to: 'kayak',
        reasons: failbackReasons,
      });
      const failbackJitterMs = await pace('kayak');

      const kayakRes = await runEngine('kayak');
      markProviderCompleted('kayak');
      const totalJitterMs =
        (googleRes.response.meta.jitterMs ?? 0) +
        failbackJitterMs +
        (kayakRes.response.meta.jitterMs ?? 0);
      const totalNavigations =
        (googleRes.response.meta.navigationsRun ?? 0) +
        (kayakRes.response.meta.navigationsRun ?? 0);
      const totalDurationMs = Date.now() - startedAt;

      const kayakSucceeded =
        kayakRes.response.status === 'Success' ||
        kayakRes.response.status === 'SoldOut';

      if (kayakSucceeded || googleRes.response.itineraries.length === 0) {
        return {
          httpStatus: kayakRes.httpStatus,
          response: {
            ...kayakRes.response,
            meta: {
              ...kayakRes.response.meta,
              durationMs: totalDurationMs,
              provider: 'kayak',
              failbackUsed: true,
              failbackReasons,
              jitterMs: totalJitterMs,
              navigationsRun: totalNavigations,
            },
          },
        };
      }

      // KAYAK failed/blocked while Google had usable itineraries: return Google with telemetry
      return {
        httpStatus: googleRes.httpStatus,
        response: {
          ...googleRes.response,
          meta: {
            ...googleRes.response.meta,
            durationMs: totalDurationMs,
            failbackUsed: false,
            failbackReasons,
            jitterMs: totalJitterMs,
            navigationsRun: totalNavigations,
          },
        },
      };
    }

    return googleRes;
  };

  try {
    return await deps.enqueue(async () => {
      try {
        return await runQueued();
      } catch (err) {
        if (!isScrapeCancelled(err, signal)) throw err;
        return buildCancelledAfterStart(completedEngine);
      }
    }, decision.primary, {
      signal,
      onPositionChange: (position) =>
        emitProgress(onProgress, { type: 'queued', position }),
      onPacingWait: (waitMs) =>
        emitProgress(onProgress, {
          type: 'waiting',
          engine: decision.primary,
          reason: 'pacing',
          waitMs,
        }),
    });
  } catch (err) {
    if (!isScrapeCancelled(err, signal) || completedEngine) throw err;
    // Cancelled while waiting in the queue: nothing ran and no page was loaded
    return buildCancelledResult({
      req,
      apiKeyId,
      provider: decision.primary,
      startedAt: queuedAt,
      pageLoads: 0,
    });
  }

  function buildCancelledAfterStart(
    engineResult: ScrapeExecutionResult | null
  ): ScrapeExecutionResult {
    if (engineResult?.response.status === 'Cancelled') {
      return engineResult;
    }
    // Cancelled between engines: the finished engine already logged its row
    return buildCancelledResult({
      req,
      apiKeyId,
      provider: engineResult?.response.meta.provider === 'kayak' ? 'kayak' : decision.primary,
      startedAt: queuedAt,
      pageLoads: engineResult?.response.meta.navigationsRun ?? 0,
      jitterMs: engineResult?.response.meta.jitterMs ?? 0,
      itineraries: engineResult?.response.itineraries ?? [],
      writeLog: engineResult === null,
    });
  }
}