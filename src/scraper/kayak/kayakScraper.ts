import type { Page, Response } from 'playwright';
import { logsDb } from '@/db/logs';
import { isMigrationFailed } from '@/db/migration/state';
import { settingsDb } from '@/db/settings';
import type { RouteItinerary, ScrapeDegradedFilter, ScrapeExecutionResult, ScrapeRequest, ScrapeResponse } from '@/types';
import { formatRouteLabel } from '@/utils/tripAirports';
import { currentConnection } from '@/services/connections/connectionContext';
import { openIsolatedKayakPage, recordBrowserScrape } from '../browserManager';
import { buildCancelledResult } from '../cancellation/cancelledResult';
import { abortableSleep, isScrapeCancelled, type ScrapeRunControl, throwIfCancelled } from '../cancellation/scrapeAbort';
import { applyScrapeFilters } from '../itineraryFilter';
import { expectedSearchPlan } from '../progress/expectedDuration';
import { emitProgress } from '../progress/scrapeProgress';
import { markProviderCompleted } from '../queueManager';
import { checkPreScrapeAllowance, evaluateEngineSoftCooldown, inspectForKayakUpstreamBlock } from '../rateLimiter';
import { formatFlightLogLabel, randomBetween, resolveRequestedDates, truncateRawPayload } from '../scrapeHelpers';
import { inspectKayakDomBagStatus, parseKayakItinerariesFromDom, type KayakDomBagStatus } from './kayakDomParser';
import { parseKayakPollPayloads } from './kayakPollParser';
import { getEnabledKayakTiers } from './kayakProviderClassifier';
import { isKayakMultiCitySearch, resolveKayakWarnings } from './kayakReturnRoute';
import { extractKayakSsrPollPayload } from './kayakSsrExtractor';
import { buildKayakDatePlans, buildKayakUrl, type KayakDatePlan } from './kayakUrlBuilder';

const HARD_KAYAK_TIMEOUT_MS = 40_000;
const POLL_WAIT_DEADLINE_MS = 28_000;

async function runSingleKayakPlan(
  req: ScrapeRequest,
  plan: KayakDatePlan,
  settleDelayMs: number,
  enabledTiers: ReturnType<typeof getEnabledKayakTiers>
): Promise<{
  httpStatus: number | null;
  itineraries: RouteItinerary[];
  rawSnippet: string | null;
  domBagStatus: KayakDomBagStatus;
  blocked: boolean;
  blockReason: string | null;
  retryAfter: string | null;
}> {
  const url = buildKayakUrl(req, { dateSegmentOverride: plan.dateSegment });
  const allowedDates = new Set(plan.targetDates);
  const pollPayloads: Array<Record<string, unknown>> = [];
  const pendingReads = new Set<Promise<void>>();
  let pollCompleteSeen = false;
  let lastPollReceivedAt = 0;
  let lastPollStatus: string | null = null;
  let page: Page | null = null;

  try {
    page = await openIsolatedKayakPage();
    page.setDefaultTimeout(HARD_KAYAK_TIMEOUT_MS);
    page.setDefaultNavigationTimeout(HARD_KAYAK_TIMEOUT_MS);

    const onResponse = (res: Response) => {
      const rUrl = res.url();
      const ct = (res.headers()['content-type'] || '').toLowerCase();
      if (!ct.includes('json')) return;
      if (!/\/flights\/poll|\/search\/dynamic\/flights|\/search\/.*flights/i.test(rUrl)) {
        return;
      }

      const task = (async () => {
        try {
          const json = (await res.json()) as unknown;
          if (json && typeof json === 'object' && !Array.isArray(json)) {
            const obj = json as Record<string, unknown>;
            const hasFlightData =
              obj.results !== undefined ||
              obj.legs !== undefined ||
              obj.segments !== undefined ||
              obj.providers !== undefined;
            if (!hasFlightData) {
              return;
            }
            pollPayloads.push(obj);
            lastPollReceivedAt = Date.now();
            if (typeof obj.status === 'string') {
              lastPollStatus = obj.status;
            }
            const statusStr = String(obj.status ?? '').toLowerCase();
            if (
              statusStr === 'complete' ||
              statusStr === 'finished' ||
              obj.isComplete === true
            ) {
              pollCompleteSeen = true;
            }
          }
        } catch {
          // Ignore non-JSON or aborted poll responses
        }
      })();

      pendingReads.add(task);
      task.finally(() => pendingReads.delete(task));
    };

    const flushPendingReads = async () => {
      while (pendingReads.size > 0) {
        await Promise.allSettled(Array.from(pendingReads));
      }
    };

    page.on('response', onResponse);

    try {
      const navRes = await page.goto(url, {
        waitUntil: 'domcontentloaded',
        timeout: HARD_KAYAK_TIMEOUT_MS,
      });
      const httpStatus = navRes ? navRes.status() : null;

      // Check whether KAYAK hydrated a cached search directly inside #jsonData_R9DataStorage
      const initialSsrPayload = await extractKayakSsrPollPayload(page);
      if (initialSsrPayload) {
        pollPayloads.push(initialSsrPayload);
        lastPollReceivedAt = Date.now();
        if (typeof initialSsrPayload.status === 'string') {
          lastPollStatus = initialSsrPayload.status;
        }
        const ssrStatus = String(initialSsrPayload.status ?? '').toLowerCase();
        if (
          ssrStatus === 'complete' ||
          ssrStatus === 'finished' ||
          initialSsrPayload.isComplete === true
        ) {
          pollCompleteSeen = true;
        }
      }

      // Wait for KAYAK's multi-stage /flights/poll stream to complete, settle, or render cached SSR results
      const deadline = Date.now() + POLL_WAIT_DEADLINE_MS;
      const startedLoopAt = Date.now();
      while (Date.now() < deadline && !pollCompleteSeen) {
        await page.waitForTimeout(750);
        const quietMs =
          lastPollReceivedAt > 0 ? Date.now() - lastPollReceivedAt : 0;
        if (
          pollPayloads.length >= 2 &&
          lastPollStatus &&
          lastPollStatus !== 'first-phase' &&
          quietMs >= 3500
        ) {
          break;
        }
        if (pollPayloads.length >= 4 && quietMs >= 5500) {
          break;
        }
        // When KAYAK serves a cached search without /flights/poll XHRs, wait for priced cards in DOM
        if (pollPayloads.length === 0 && Date.now() - startedLoopAt >= 6000) {
          const pricedCardCount = await page
            .evaluate(() => {
              const nodes = Array.from(
                document.querySelectorAll('[data-resultid], div.nrc6')
              );
              return nodes.filter((el) =>
                /(?:\$|€|£|USD|EUR|GBP|CAD|AUD)\s*[\d,]+/i.test(
                  el instanceof HTMLElement ? el.innerText : ''
                )
              ).length;
            })
            .catch(() => 0);
          if (pricedCardCount > 0) {
            break;
          }
        }
      }

      await page.waitForTimeout(Math.min(settleDelayMs, 2000));
      await flushPendingReads();

      if (pollPayloads.length === 0) {
        const lateSsrPayload = await extractKayakSsrPollPayload(page);
        if (lateSsrPayload) {
          pollPayloads.push(lateSsrPayload);
        }
      }

      const planReq: ScrapeRequest = {
        ...req,
        departureDate: plan.targetDates[0],
        departureDates: plan.targetDates,
      };

      let itineraries = parseKayakPollPayloads(pollPayloads, planReq, {
        enabledTiers,
        allowedDates,
        allowedReturnDate: req.returnDate ?? null,
      });

      if (itineraries.length === 0 && plan.targetDates.length === 1) {
        itineraries = await parseKayakItinerariesFromDom(
          page,
          planReq,
          plan.targetDates[0],
          enabledTiers
        );
      }

      const domBagStatus = await inspectKayakDomBagStatus(
        page,
        Math.max(0, Math.min(1, Math.round(req.carryOnBags ?? 0))),
        Math.max(0, Math.min(2, Math.round(req.checkedBags ?? 0)))
      );

      const blockCheck = await inspectForKayakUpstreamBlock(
        page,
        httpStatus,
        itineraries.length > 0
      );

      const lastNonEmptyPoll =
        [...pollPayloads].reverse().find((p) => {
          const r = p.results;
          if (Array.isArray(r)) return r.length > 0;
          if (r && typeof r === 'object') return Object.keys(r).length > 0;
          return false;
        }) ??
        pollPayloads[pollPayloads.length - 1] ??
        null;
      const rawSnippet =
        req.includeRaw && lastNonEmptyPoll
          ? JSON.stringify(lastNonEmptyPoll)
          : null;

      return {
        httpStatus,
        itineraries,
        rawSnippet,
        domBagStatus,
        blocked: blockCheck.blocked,
        blockReason: blockCheck.reason,
        retryAfter: blockCheck.retryAfter,
      };
    } finally {
      page.off('response', onResponse);
    }
  } finally {
    if (page) {
      await page.close().catch(() => null);
      recordBrowserScrape();
      markProviderCompleted('kayak');
    }
  }
}

/**
 * Un-queued KAYAK scrape execution. Called inside scrapeOrchestrator's single FIFO queue slot.
 */
export async function runKayakScrape(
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
  const requestedDates = resolveRequestedDates(req);
  const dateLogLabel = requestedDates.join(',');
  const passengers = Math.max(1, Math.min(9, Math.round(req.passengers ?? 1)));
  const carryOnBags = Math.max(0, Math.min(1, Math.round(req.carryOnBags ?? 0)));
  const checkedBags = Math.max(0, Math.min(2, Math.round(req.checkedBags ?? 0)));

  const preCheck = checkPreScrapeAllowance('kayak');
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
        provider: 'kayak',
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
        provider: 'kayak',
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
  const enabledTiers = getEnabledKayakTiers({
    allowMajorOtas: Boolean(settings.kayakAllowMajorOtas),
    allowOtherOtas: Boolean(settings.kayakAllowOtherOtas),
  });
  const datePlans = buildKayakDatePlans(requestedDates);
  // KAYAK natively enforces carry-on (cfc) and checked bags (bfc) in URL,
  // but does not have a native "Exclude Basic Economy" toggle.
  const kayakDegradedFilters: ScrapeDegradedFilter[] =
    req.cabinClass === 'economy' && req.fareTier === 'Standard'
      ? ['exclude_basic_economy']
      : [];
  const kayakWarnings = resolveKayakWarnings(req);
  // KAYAK ignores bags on multi-city searches, whatever its page shows
  const bagsIgnored = isKayakMultiCitySearch(req);

  const allItineraries: RouteItinerary[] = [];
  const rawChunks: string[] = [];
  let totalJitterMs = 0;
  let navigationsRun = 0;

  try {
    // One KAYAK page covers every day in a date plan, so steps are page loads, not days
    const totalSteps = datePlans.length;
    emitProgress(onProgress, {
      type: 'engine_started',
      engine: 'kayak',
      totalSteps,
      connection: currentConnection()?.name,
      ...expectedSearchPlan('kayak', req, totalSteps),
    });

    for (let i = 0; i < datePlans.length; i++) {
      // Safe stopping point: no page is loading between date plans
      throwIfCancelled(signal);
      if (i > 0) {
        const waitMs = randomBetween(
          settings.kayakMinJitterMs,
          settings.kayakMaxJitterMs
        );
        totalJitterMs += waitMs;
        emitProgress(onProgress, {
          type: 'waiting',
          engine: 'kayak',
          reason: 'between_dates',
          waitMs,
        });
        await abortableSleep(waitMs, signal);
      }
      emitProgress(onProgress, {
        type: 'step',
        engine: 'kayak',
        step: i + 1,
        totalSteps,
        dates: datePlans[i].targetDates,
      });

      navigationsRun += 1;
      const planResult = await runSingleKayakPlan(
        req,
        datePlans[i],
        settings.kayakSettleDelayMs,
        enabledTiers
      );

      if (planResult.rawSnippet) {
        rawChunks.push(planResult.rawSnippet);
      }
      if (carryOnBags > 0 && (bagsIgnored || !planResult.domBagStatus.carryOnConfirmed)) {
        if (!kayakDegradedFilters.includes('carry_on_bags')) {
          kayakDegradedFilters.push('carry_on_bags');
        }
      }
      if (checkedBags > 0 && (bagsIgnored || !planResult.domBagStatus.checkedBagsConfirmed)) {
        if (!kayakDegradedFilters.includes('checked_bags')) {
          kayakDegradedFilters.push('checked_bags');
        }
      }

      if (planResult.blocked) {
        const durationMs = Date.now() - startedAt;
        const response: ScrapeResponse = {
          status: 'RateLimited',
          price: null,
          totalPrice: null,
          currency: req.currency,
          leadingAirline: null,
          leadingFlightNumber: null,
          itineraries: [],
          errorMessage: planResult.blockReason,
          meta: {
            durationMs,
            retryAfter: planResult.retryAfter,
            rawPayload: req.includeRaw ? truncateRawPayload(rawChunks) : null,
            tripType,
            provider: 'kayak',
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
          provider: 'kayak',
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
          errorMessage: planResult.blockReason,
          durationMs,
          pageLoads: navigationsRun,
          queriedAt: new Date().toISOString(),
        });

        return { httpStatus: 429, response };
      }

      allItineraries.push(...planResult.itineraries);
      if (onProgress) {
        emitProgress(onProgress, {
          type: 'step_result',
          engine: 'kayak',
          step: i + 1,
          totalSteps,
          dates: datePlans[i].targetDates,
          itineraries: applyScrapeFilters(planResult.itineraries, {
            ...req,
            departureDates: requestedDates,
          }),
        });
      }
    }

    const filtered = applyScrapeFilters(allItineraries, {
      ...req,
      departureDates: requestedDates,
    });
    const durationMs = Date.now() - startedAt;

    if (filtered.length === 0) {
      const soldOutReason =
        allItineraries.length > 0
          ? `0 of ${allItineraries.length} KAYAK itineraries matched request filters.`
          : 'KAYAK returned 0 matching itineraries for route/date.';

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
          rawPayload: req.includeRaw ? truncateRawPayload(rawChunks) : null,
          tripType,
          provider: 'kayak',
          failbackUsed: false,
          failbackReasons: [],
          degradedFilters: kayakDegradedFilters,
          warnings: kayakWarnings,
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
        provider: 'kayak',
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
        errorMessage: soldOutReason,
        durationMs,
        pageLoads: navigationsRun,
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
        rawPayload: req.includeRaw ? truncateRawPayload(rawChunks) : null,
        tripType,
        provider: 'kayak',
        failbackUsed: false,
        failbackReasons: [],
        degradedFilters: kayakDegradedFilters,
        warnings: kayakWarnings,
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
      provider: 'kayak',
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
      errorMessage: null,
      durationMs,
      pageLoads: navigationsRun,
      queriedAt: new Date().toISOString(),
    });

    return { httpStatus: 200, response };
  } catch (err) {
    if (isScrapeCancelled(err, signal)) {
      return buildCancelledResult({
        req,
        apiKeyId,
        provider: 'kayak',
        startedAt,
        pageLoads: navigationsRun,
        jitterMs: totalJitterMs,
        rawPayloads: rawChunks,
      });
    }

    const durationMs = Date.now() - startedAt;
    const message =
      err instanceof Error ? err.message : 'Unexpected KAYAK Playwright failure.';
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
        rawPayload: req.includeRaw ? truncateRawPayload(rawChunks) : null,
        tripType,
        provider: 'kayak',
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
      provider: 'kayak',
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
      queriedAt: new Date().toISOString(),
    });

    const softCooldown = evaluateEngineSoftCooldown('kayak', message);
    if (softCooldown.tripped) {
      response.meta.retryAfter = softCooldown.retryAfter;
    }

    return { httpStatus, response };
  }
}