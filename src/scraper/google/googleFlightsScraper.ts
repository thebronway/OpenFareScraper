import type { Page } from 'playwright';
import { logsDb } from '@/db/logs';
import { isMigrationFailed } from '@/db/migration/state';
import { settingsDb } from '@/db/settings';
import type { RouteItinerary, ScrapeDegradedFilter, ScrapeExecutionResult, ScrapeRequest, ScrapeResponse, ScrapeWarning } from '@/types';
import { supportsGoogleBasicEconomyExclusion } from '@/utils/northAmericaAirports';
import { formatRouteLabel, resolveReturnAirports } from '@/utils/tripAirports';
import { currentConnection } from '@/services/connections/connectionContext';
import { forceRecycleBrowserContext, getBrowserLaunchCount, getBrowserSessionStats, openIsolatedGooglePage, recordBrowserScrape } from '../browserManager';
import { buildCancelledResult } from '../cancellation/cancelledResult';
import { abortableSleep, isScrapeCancelled, type ScrapeRunControl, throwIfCancelled } from '../cancellation/scrapeAbort';
import { applyScrapeFilters } from '../itineraryFilter';
import { expectedSearchPlan } from '../progress/expectedDuration';
import { emitProgress, type ScrapeStage } from '../progress/scrapeProgress';
import { markProviderCompleted } from '../queueManager';
import { checkPreScrapeAllowance, evaluateEngineSoftCooldown, inspectForGoogleUpstreamBlock } from '../rateLimiter';
import { formatFlightLogLabel, randomBetween, resolveRequestedDates, truncateRawPayload } from '../scrapeHelpers';
import { parseGoogleItinerariesFromDom } from './googleDomParser';
import { isGoogleStandardEconomyActiveInDom } from './googleFareTierGuard';
import { getMaxGoogleNavigationAttempts, HARD_GOOGLE_SCRAPE_TIMEOUT_MS, runGoogleNavigationAttempt, shouldShortCircuitRemainingGoogleDates } from './googleNavigationAttempt';
import { resolveGoogleReturnSlices } from './googleReturnResolver';
import { canStartAnotherGoogleAttempt, describeIncompleteGoogleDates, googleRetryBackoffMs, isGoogleListIncomplete, pickBestGoogleAttempt, shouldRecycleBrowserBeforeRetry } from './googleRetryPolicy';
import { createGoogleScrapeTrace, type GoogleDayTrace, type GoogleScrapeTrace, serializeGoogleTrace } from './googleScrapeTrace';
import { buildGoogleFlightsUrl } from './googleUrlBuilder';

/**
 * Un-queued Google Flights scrape execution. Called inside scrapeOrchestrator's single FIFO queue slot.
 */
export async function runGoogleFlightsScrape(
  req: ScrapeRequest,
  apiKeyId: number | null,
  control?: ScrapeRunControl
): Promise<ScrapeExecutionResult> {
  const startedAt = Date.now();
  const signal = control?.signal;
  const onProgress = control?.onProgress;
  const returnDate = req.returnDate?.trim() || null;
  const tripType = returnDate ? 'round_trip' : 'one_way';
  const routeLabel = formatRouteLabel(req);
  const flightLabel = formatFlightLogLabel(req);
  const { returnOrigin, returnDestination } = resolveReturnAirports(req);
  const tripOrigins = [req.origin, returnDestination].flat();
  const tripDestinations = [req.destination, returnOrigin].flat();
  const requestedDates = resolveRequestedDates(req);
  const dateLogLabel = requestedDates.join(',');
  const passengers = Math.max(1, Math.min(9, Math.round(req.passengers ?? 1)));
  const carryOnBags = Math.max(0, Math.min(1, Math.round(req.carryOnBags ?? 0)));
  const checkedBags = Math.max(0, Math.min(2, Math.round(req.checkedBags ?? 0)));
  // Filled in as the search runs, then stored with the log entry
  let trace: GoogleScrapeTrace | null = null;

  const buildGoogleRateLimitedResult = (
    reason: string | null,
    retryAfter: string | null,
    rawPayloads: string[],
    failbackReasons: string[],
    jitterMs: number,
    navigationsRun: number
  ): ScrapeExecutionResult => {
    const durationMs = Date.now() - startedAt;
    const response: ScrapeResponse = {
      status: 'RateLimited',
      price: null,
      totalPrice: null,
      currency: req.currency,
      leadingAirline: null,
      leadingFlightNumber: null,
      itineraries: [],
      errorMessage: reason,
      meta: {
        durationMs,
        retryAfter,
        rawPayload: req.includeRaw ? truncateRawPayload(rawPayloads) : null,
        tripType,
        provider: 'google',
        failbackUsed: false,
        failbackReasons,
        degradedFilters: [],
        warnings: [],
        jitterMs,
        navigationsRun,
        passengers,
        carryOnBags,
        checkedBags,
        requestedDates,
        returnDate,
      },
    };

    logsDb.insert({
      apiKeyId,
      provider: 'google',
      route: routeLabel,
      flightNumber: flightLabel,
      departureDate: dateLogLabel,
      returnDate,
      cabinClass: req.cabinClass,
      fareTier: req.fareTier,
      passengers,
      carryOnBags,
      checkedBags,
      status: 'RateLimited',
      statusCode: 429,
      itineraryCount: 0,
      lowestPrice: null,
      currency: req.currency,
      errorMessage: reason,
      durationMs,
      pageLoads: navigationsRun,
      diagnostics: serializeGoogleTrace(trace),
      queriedAt: new Date().toISOString(),
    });

    return { httpStatus: 429, response };
  };

  // Re-check global pause, rate limits & circuit breaker immediately before launching a page
  const preCheck = checkPreScrapeAllowance('google');
  if (!preCheck.allowed) {
    const isPaused = preCheck.paused;
    const status = isPaused ? 'Paused' : 'RateLimited';
    const httpStatus = isPaused ? 503 : 429;
    const durationMs = Date.now() - startedAt;
    const response: ScrapeResponse = {
      status,
      price: null,
      totalPrice: null,
      currency: req.currency,
      leadingAirline: null,
      leadingFlightNumber: null,
      itineraries: [],
      errorMessage: preCheck.reason,
      meta: {
        durationMs,
        retryAfter: preCheck.retryAfter,
        rawPayload: null,
        tripType,
        provider: 'google',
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
        provider: 'google',
        route: routeLabel,
        flightNumber: flightLabel,
        departureDate: dateLogLabel,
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
        errorMessage: preCheck.reason,
        durationMs,
        pageLoads: 0,
        queriedAt: new Date().toISOString(),
      });
    }

    return { httpStatus, response };
  }

  const settings = settingsDb.get();
  const requireBasicExclusion =
    req.cabinClass === 'economy' && req.fareTier === 'Standard';
  const interceptedPayloads: string[] = [];
  let totalJitterMs = 0;
  let navigationsRun = 0;
  let page: Page | null = null;

  try {
    const browserBefore = getBrowserSessionStats();
    const searchTrace = createGoogleScrapeTrace({
      connection: currentConnection()?.name ?? null,
      browserActive: browserBefore.active,
      scrapesSinceLaunch: browserBefore.scrapesSinceLaunch,
      settleDelayMs: settings.googleSettleDelayMs,
    });
    trace = searchTrace;
    let launchesSeen = getBrowserLaunchCount();
    /** True when a browser was launched since the last check. */
    const launchedSinceLastCheck = () => {
      const now = getBrowserLaunchCount();
      const launched = now !== launchesSeen;
      launchesSeen = now;
      return launched;
    };
    page = await openIsolatedGooglePage();
    page.setDefaultTimeout(HARD_GOOGLE_SCRAPE_TIMEOUT_MS);
    page.setDefaultNavigationTimeout(HARD_GOOGLE_SCRAPE_TIMEOUT_MS);

    const allItineraries: RouteItinerary[] = [];
    const allFailbackReasons = new Set<string>();
    const allDegradedFilters = new Set<ScrapeDegradedFilter>();
    let anyConfirmedEmpty = false;
    let sawAnyHomepageBounce = false;
    let sawAnyShoppingError = false;
    let totalUnfilteredShoppingCount = 0;
    let domStandardConfirmed = false;
    let attemptsRun = 0;
    const incompleteDates: string[] = [];
    const totalSteps = requestedDates.length;
    emitProgress(onProgress, {
      type: 'engine_started',
      engine: 'google',
      totalSteps,
      connection: currentConnection()?.name,
      ...expectedSearchPlan('google', req, totalSteps),
    });

    for (let dateIdx = 0; dateIdx < requestedDates.length; dateIdx++) {
      const targetDate = requestedDates[dateIdx];
      // Safe stopping point: no page is loading between days
      throwIfCancelled(signal);
      if (dateIdx > 0) {
        const waitMs = randomBetween(
          settings.googleMinJitterMs,
          settings.googleMaxJitterMs
        );
        totalJitterMs += waitMs;
        emitProgress(onProgress, {
          type: 'waiting',
          engine: 'google',
          reason: 'between_dates',
          waitMs,
        });
        await abortableSleep(waitMs, signal);
      }
      emitProgress(onProgress, {
        type: 'step',
        engine: 'google',
        step: dateIdx + 1,
        totalSteps,
        dates: [targetDate],
      });
      const dayTrace: GoogleDayTrace = {
        date: targetDate,
        attempts: [],
        keptAttempt: null,
        domFallback: false,
        incomplete: false,
        returnSearch: null,
        count: 0,
      };
      searchTrace.days.push(dayTrace);

      const dateReq: ScrapeRequest = {
        ...req,
        departureDate: targetDate,
        departureDates: [targetDate],
      };
      const targetUrl = buildGoogleFlightsUrl(dateReq, {
        excludeBasicEconomy: requireBasicExclusion,
        departureDateOverride: targetDate,
      });

      let dateAttemptsRun = 1;
      const dayStartedAt = Date.now();
      const emitStage = (stage: ScrapeStage, attemptNumber: number) =>
        emitProgress(onProgress, {
          type: 'stage',
          engine: 'google',
          stage,
          step: dateIdx + 1,
          attempt: attemptNumber,
        });
      navigationsRun += 1;
      emitStage('loading_results', 1);
      let primaryAttempt = await runGoogleNavigationAttempt({
        activePage: page,
        navigationUrl: targetUrl,
        enforceBasicExclusion: requireBasicExclusion,
        dateReq,
        targetDate,
        googleSettleDelayMs: settings.googleSettleDelayMs,
        onLoadingMoreFlights: () => emitStage('loading_more_flights', 1),
        traceContext: {
          kind: 'primary',
          number: 1,
          searchStartedAt: startedAt,
          freshBrowser: launchedSinceLastCheck(),
        },
      });
      dayTrace.attempts.push(primaryAttempt.trace);
      let sawDateHomepageBounce = primaryAttempt.homepageBounce;
      const dayAttempts = [primaryAttempt];

      while (
        primaryAttempt.shouldRetry &&
        primaryAttempt.httpStatus !== 429 &&
        primaryAttempt.httpStatus !== 403
      ) {
        const retryBackoffMs = googleRetryBackoffMs(dateAttemptsRun);
        if (
          !canStartAnotherGoogleAttempt({
            attemptsRun: dateAttemptsRun,
            maxAttempts: getMaxGoogleNavigationAttempts(sawDateHomepageBounce),
            elapsedMs: Date.now() - dayStartedAt,
            backoffMs: retryBackoffMs,
          })
        ) {
          break;
        }
        const attempt = dateAttemptsRun + 1;

        await page.close().catch(() => null);
        page = null;

        if (shouldRecycleBrowserBeforeRetry(primaryAttempt.trace.retryReason)) {
          await forceRecycleBrowserContext();
        }

        totalJitterMs += retryBackoffMs;
        emitProgress(onProgress, {
          type: 'waiting',
          engine: 'google',
          reason: 'retry',
          waitMs: retryBackoffMs,
        });
        await abortableSleep(retryBackoffMs, signal);

        page = await openIsolatedGooglePage();
        page.setDefaultTimeout(HARD_GOOGLE_SCRAPE_TIMEOUT_MS);
        page.setDefaultNavigationTimeout(HARD_GOOGLE_SCRAPE_TIMEOUT_MS);

        dateAttemptsRun = attempt;
        navigationsRun += 1;
        emitStage('loading_results', attempt);
        primaryAttempt = await runGoogleNavigationAttempt({
          activePage: page,
          navigationUrl: targetUrl,
          enforceBasicExclusion: requireBasicExclusion,
          dateReq,
          targetDate,
          googleSettleDelayMs: settings.googleSettleDelayMs,
          onLoadingMoreFlights: () => emitStage('loading_more_flights', attempt),
          traceContext: {
            kind: 'retry',
            number: attempt,
            searchStartedAt: startedAt,
            freshBrowser: launchedSinceLastCheck(),
          },
        });
        dayTrace.attempts.push(primaryAttempt.trace);
        if (primaryAttempt.homepageBounce) {
          sawDateHomepageBounce = true;
        }
        dayAttempts.push(primaryAttempt);
      }

      // A later retry can load fewer flights than an earlier one, so keep the fullest result
      primaryAttempt = pickBestGoogleAttempt(dayAttempts);

      let dateItineraries = primaryAttempt.itineraries;
      dayTrace.keptAttempt = primaryAttempt.trace.number;
      // Even the best page load could not load more flights: only the first results are here
      if (isGoogleListIncomplete(primaryAttempt.trace.retryReason)) {
        dayTrace.incomplete = true;
        incompleteDates.push(targetDate);
      }
      interceptedPayloads.push(...primaryAttempt.rawPayloads);
      for (const reason of primaryAttempt.capabilities.failbackReasons) {
        allFailbackReasons.add(reason);
      }
      for (const filter of primaryAttempt.capabilities.degradedFilters) {
        allDegradedFilters.add(filter);
      }
      if (primaryAttempt.confirmedEmptyResults) anyConfirmedEmpty = true;
      if (primaryAttempt.homepageBounce) sawAnyHomepageBounce = true;
      if (primaryAttempt.sawShoppingError) sawAnyShoppingError = true;
      totalUnfilteredShoppingCount += primaryAttempt.unfilteredShoppingCount;
      if (primaryAttempt.domStandard) domStandardConfirmed = true;
      attemptsRun += dateAttemptsRun;

      if (dateItineraries.length === 0) {
        const domAllowed =
          !requireBasicExclusion ||
          primaryAttempt.domStandard ||
          (await isGoogleStandardEconomyActiveInDom(page));
        if (domAllowed) {
          dateItineraries = await parseGoogleItinerariesFromDom(
            page,
            dateReq,
            targetDate
          );
          dayTrace.domFallback = true;
        }
      }

      const blockCheck = await inspectForGoogleUpstreamBlock(
        page,
        primaryAttempt.httpStatus,
        dateItineraries.length > 0
      );

      if (blockCheck.blocked) {
        return buildGoogleRateLimitedResult(
          blockCheck.reason,
          blockCheck.retryAfter,
          interceptedPayloads,
          Array.from(allFailbackReasons),
          totalJitterMs,
          navigationsRun
        );
      }

      if (
        shouldShortCircuitRemainingGoogleDates({
          dateItineraryCount: dateItineraries.length,
          homepageBounce: sawDateHomepageBounce,
        })
      ) {
        break;
      }

      // Google Flights natively supports "Economy (exclude Basic)" on US, US-territory, and Canadian routes.
      // Only run a fallback navigation on routes outside US/US-territories/Canada where Google does not
      // support excludeBasicEconomy and returned 0 results on the primary attempt.
      if (
        dateItineraries.length === 0 &&
        req.cabinClass === 'economy' &&
        req.fareTier === 'Standard' &&
        !supportsGoogleBasicEconomyExclusion(tripOrigins, tripDestinations)
      ) {
        const fallbackUrl = buildGoogleFlightsUrl(dateReq, {
          excludeBasicEconomy: false,
          departureDateOverride: targetDate,
        });
        throwIfCancelled(signal);
        navigationsRun += 1;
        const fallbackAttempt = await runGoogleNavigationAttempt({
          activePage: page,
          navigationUrl: fallbackUrl,
          enforceBasicExclusion: false,
          dateReq,
          targetDate,
          googleSettleDelayMs: settings.googleSettleDelayMs,
          traceContext: {
            kind: 'basic_fallback',
            number: dayTrace.attempts.length + 1,
            searchStartedAt: startedAt,
            freshBrowser: launchedSinceLastCheck(),
          },
        });
        dayTrace.attempts.push(fallbackAttempt.trace);
        dayTrace.keptAttempt = fallbackAttempt.trace.number;
        allDegradedFilters.add('exclude_basic_economy');
        dateItineraries = fallbackAttempt.itineraries;
        interceptedPayloads.push(...fallbackAttempt.rawPayloads);
        if (fallbackAttempt.confirmedEmptyResults) anyConfirmedEmpty = true;
        if (fallbackAttempt.homepageBounce) sawAnyHomepageBounce = true;
        if (fallbackAttempt.sawShoppingError) sawAnyShoppingError = true;
        totalUnfilteredShoppingCount += fallbackAttempt.unfilteredShoppingCount;
        if (fallbackAttempt.domStandard) domStandardConfirmed = true;
        attemptsRun += 1;

        const fallbackBlockCheck = await inspectForGoogleUpstreamBlock(
          page,
          fallbackAttempt.httpStatus,
          dateItineraries.length > 0
        );

        if (fallbackBlockCheck.blocked) {
          return buildGoogleRateLimitedResult(
            fallbackBlockCheck.reason,
            fallbackBlockCheck.retryAfter,
            interceptedPayloads,
            Array.from(allFailbackReasons),
            totalJitterMs,
            navigationsRun
          );
        }
      }

      // Step 2 Returning Flights Resolution for round-trip queries
      if (
        returnDate &&
        dateItineraries.length > 0 &&
        allFailbackReasons.size === 0
      ) {
        const returnRes = await resolveGoogleReturnSlices({
          page,
          req,
          dateReq,
          targetDate,
          returnDate,
          outboundItineraries: dateItineraries,
          requireBasicExclusion,
          settings,
          signal,
          searchStartedAt: startedAt,
          onSearchStart: () => emitStage('loading_return_flights', 1),
          onWait: (waitMs) =>
            emitProgress(onProgress, {
              type: 'waiting',
              engine: 'google',
              reason: 'return_search',
              waitMs,
            }),
        });
        navigationsRun += returnRes.navigationsRun;
        attemptsRun += returnRes.navigationsRun;
        totalJitterMs += returnRes.jitterMs;
        interceptedPayloads.push(...returnRes.rawPayloads);
        // The resolver stops early on cancel, so its partial pairing must not be reported
        throwIfCancelled(signal);

        if (returnRes.blocked) {
          return buildGoogleRateLimitedResult(
            returnRes.blockReason,
            returnRes.retryAfter,
            interceptedPayloads,
            Array.from(allFailbackReasons),
            totalJitterMs,
            navigationsRun
          );
        }
        dateItineraries = returnRes.itineraries;
        dayTrace.returnSearch = {
          pageLoads: returnRes.navigationsRun,
          count: returnRes.itineraries.length,
          attempts: returnRes.attemptTraces,
        };
      }

      dayTrace.count = dateItineraries.length;
      allItineraries.push(...dateItineraries);
      if (onProgress) {
        emitProgress(onProgress, {
          type: 'step_result',
          engine: 'google',
          step: dateIdx + 1,
          totalSteps,
          dates: [targetDate],
          itineraries: applyScrapeFilters(dateItineraries, {
            ...req,
            departureDates: requestedDates,
          }),
        });
      }
    }

    const rawItineraryCount = allItineraries.length;
    const filtered = applyScrapeFilters(allItineraries, {
      ...req,
      departureDates: requestedDates,
    });
    const durationMs = Date.now() - startedAt;
    const failbackReasonsList = Array.from(allFailbackReasons);
    const degradedFiltersList = Array.from(allDegradedFilters);
    const incompleteWarnings: ScrapeWarning[] =
      incompleteDates.length > 0 ? ['google_results_incomplete'] : [];
    const incompleteNote = describeIncompleteGoogleDates(incompleteDates);

    if (filtered.length === 0) {
      if (rawItineraryCount === 0 && !anyConfirmedEmpty) {
        const emptyDiagnostic = `Google Flights returned 0 parseable itineraries across ${attemptsRun} attempt(s) without an empty-results notice (shoppingError=${sawAnyShoppingError}, unfilteredXhrs=${totalUnfilteredShoppingCount}, domStandard=${domStandardConfirmed}, homepageBounce=${sawAnyHomepageBounce}).`;
        const response: ScrapeResponse = {
          status: 'Error',
          price: null,
          totalPrice: null,
          currency: req.currency,
          leadingAirline: null,
          leadingFlightNumber: null,
          itineraries: [],
          errorMessage: emptyDiagnostic,
          meta: {
            durationMs,
            retryAfter: null,
            rawPayload: req.includeRaw
              ? truncateRawPayload(interceptedPayloads)
              : null,
            tripType,
            provider: 'google',
            failbackUsed: false,
            failbackReasons: failbackReasonsList,
            degradedFilters: degradedFiltersList,
            warnings: [],
            jitterMs: totalJitterMs,
            navigationsRun,
            passengers,
            carryOnBags,
            checkedBags,
            requestedDates,
            returnDate,
          },
        };

        logsDb.insert({
          apiKeyId,
          provider: 'google',
          route: routeLabel,
          flightNumber: flightLabel,
          departureDate: dateLogLabel,
          returnDate,
          cabinClass: req.cabinClass,
          fareTier: req.fareTier,
          passengers,
          carryOnBags,
          checkedBags,
          status: 'Error',
          statusCode: 502,
          itineraryCount: 0,
          lowestPrice: null,
          currency: req.currency,
          errorMessage: emptyDiagnostic,
          durationMs,
          pageLoads: navigationsRun,
          diagnostics: serializeGoogleTrace(trace),
          queriedAt: new Date().toISOString(),
        });

        const softCooldown = evaluateEngineSoftCooldown('google', emptyDiagnostic);
        if (softCooldown.tripped) {
          response.meta.retryAfter = softCooldown.retryAfter;
        }

        return { httpStatus: 502, response };
      }

      const soldOutDiagnostic =
        rawItineraryCount > 0
          ? `0 of ${rawItineraryCount} Google Flights itineraries matched request filters.`
          : 'Google Flights confirmed no matching flights for route/date.';

      const response: ScrapeResponse = {
        status: 'SoldOut',
        price: null,
        totalPrice: null,
        currency: req.currency,
        leadingAirline: null,
        leadingFlightNumber: null,
        itineraries: [],
        errorMessage: null,
        meta: {
          durationMs,
          retryAfter: null,
          rawPayload: req.includeRaw
            ? truncateRawPayload(interceptedPayloads)
            : null,
          tripType,
          provider: 'google',
          failbackUsed: false,
          failbackReasons: failbackReasonsList,
          degradedFilters: degradedFiltersList,
          warnings: incompleteWarnings,
          jitterMs: totalJitterMs,
          navigationsRun,
          passengers,
          carryOnBags,
          checkedBags,
          requestedDates,
          returnDate,
        },
      };

      logsDb.insert({
        apiKeyId,
        provider: 'google',
        route: routeLabel,
        flightNumber: flightLabel,
        departureDate: dateLogLabel,
        returnDate,
        cabinClass: req.cabinClass,
        fareTier: req.fareTier,
        passengers,
        carryOnBags,
        checkedBags,
        status: 'SoldOut',
        statusCode: 200,
        itineraryCount: 0,
        lowestPrice: null,
        currency: req.currency,
        errorMessage: incompleteNote ? `${soldOutDiagnostic} ${incompleteNote}` : soldOutDiagnostic,
        durationMs,
        pageLoads: navigationsRun,
        diagnostics: serializeGoogleTrace(trace),
        queriedAt: new Date().toISOString(),
      });

      return { httpStatus: 200, response };
    }

    const best = filtered[0];
    const bestTotalPrice =
      best.totalPrice ?? Math.round(best.price * passengers * 100) / 100;
    const response: ScrapeResponse = {
      status: 'Success',
      price: best.price,
      totalPrice: bestTotalPrice,
      currency: req.currency,
      leadingAirline: best.airline,
      leadingFlightNumber: best.flightNumber || null,
      itineraries: filtered,
      errorMessage: null,
      meta: {
        durationMs,
        retryAfter: null,
        rawPayload: req.includeRaw
          ? truncateRawPayload(interceptedPayloads)
          : null,
        tripType,
        provider: 'google',
        failbackUsed: false,
        failbackReasons: failbackReasonsList,
        degradedFilters: degradedFiltersList,
        warnings: incompleteWarnings,
        jitterMs: totalJitterMs,
        navigationsRun,
        passengers,
        carryOnBags,
        checkedBags,
        requestedDates,
        returnDate,
      },
    };

    logsDb.insert({
      apiKeyId,
      provider: 'google',
      route: routeLabel,
      flightNumber: flightLabel,
      departureDate: dateLogLabel,
      returnDate,
      cabinClass: req.cabinClass,
      fareTier: req.fareTier,
      passengers,
      carryOnBags,
      checkedBags,
      status: 'Success',
      statusCode: 200,
      itineraryCount: filtered.length,
      lowestPrice: best.price,
      currency: req.currency,
      errorMessage: incompleteNote,
      durationMs,
      pageLoads: navigationsRun,
      diagnostics: serializeGoogleTrace(trace),
      queriedAt: new Date().toISOString(),
    });

    return { httpStatus: 200, response };
  } catch (err) {
    if (isScrapeCancelled(err, signal)) {
      return buildCancelledResult({
        req,
        apiKeyId,
        provider: 'google',
        startedAt,
        pageLoads: navigationsRun,
        jitterMs: totalJitterMs,
        rawPayloads: interceptedPayloads,
      });
    }

    const durationMs = Date.now() - startedAt;
    const message =
      err instanceof Error ? err.message : 'Unexpected Google Flights Playwright failure.';
    const isTimeout = /timeout/i.test(message);
    const httpStatus = isTimeout ? 504 : 502;

    const response: ScrapeResponse = {
      status: 'Error',
      price: null,
      totalPrice: null,
      currency: req.currency,
      leadingAirline: null,
      leadingFlightNumber: null,
      itineraries: [],
      errorMessage: message,
      meta: {
        durationMs,
        retryAfter: null,
        rawPayload: req.includeRaw
          ? truncateRawPayload(interceptedPayloads)
          : null,
        tripType,
        provider: 'google',
        failbackUsed: false,
        failbackReasons: [],
        degradedFilters: [],
        warnings: [],
        jitterMs: totalJitterMs,
        navigationsRun,
        passengers,
        carryOnBags,
        checkedBags,
        requestedDates,
        returnDate,
      },
    };

    logsDb.insert({
      apiKeyId,
      provider: 'google',
      route: routeLabel,
      flightNumber: flightLabel,
      departureDate: dateLogLabel,
      returnDate,
      cabinClass: req.cabinClass,
      fareTier: req.fareTier,
      passengers,
      carryOnBags,
      checkedBags,
      status: 'Error',
      statusCode: httpStatus,
      itineraryCount: 0,
      lowestPrice: null,
      currency: req.currency,
      errorMessage: message,
      durationMs,
      pageLoads: navigationsRun,
      diagnostics: serializeGoogleTrace(trace),
      queriedAt: new Date().toISOString(),
    });

    const softCooldown = evaluateEngineSoftCooldown('google', message);
    if (softCooldown.tripped) {
      response.meta.retryAfter = softCooldown.retryAfter;
    }

    return { httpStatus, response };
  } finally {
    if (page) {
      await page.close().catch(() => null);
      recordBrowserScrape();
      markProviderCompleted('google');
    }
  }
}