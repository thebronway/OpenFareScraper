import type { Page, Response } from 'playwright';
import { insertScrapeLog } from '@/db/logs';
import { getSettings } from '@/db/settings';
import type { RouteItinerary, ScrapeRequest, ScrapeResponse } from '@/types';
import { formatLocationDisplay } from '@/utils/coLocations';
import { openIsolatedKayakPage, recordBrowserScrape } from '../browserManager';
import { applyScrapeFilters } from '../flightParser';
import type { ScrapeExecutionResult } from '../googleFlightsScraper';
import { markProviderCompleted } from '../queueManager';
import { checkPreScrapeAllowance, inspectForKayakUpstreamBlock } from '../rateLimiter';
import { parseKayakItinerariesFromDom } from './kayakDomParser';
import { parseKayakPollPayloads } from './kayakPollParser';
import { getEnabledKayakTiers } from './kayakProviderClassifier';
import { buildKayakDatePlans, buildKayakUrl, type KayakDatePlan } from './kayakUrlBuilder';

const HARD_KAYAK_TIMEOUT_MS = 40_000;
const POLL_WAIT_DEADLINE_MS = 28_000;
const MAX_RAW_PAYLOAD_BYTES = 50 * 1024; // 50 KB cap

function truncateRawPayload(chunks: string[]): string | null {
  if (chunks.length === 0) return null;
  const joined = chunks.join('\n---CHUNK---\n');
  if (Buffer.byteLength(joined, 'utf8') <= MAX_RAW_PAYLOAD_BYTES) {
    return joined;
  }
  return joined.slice(0, MAX_RAW_PAYLOAD_BYTES) + '\n...[TRUNCATED_50KB]';
}

function formatFlightLogLabel(req: ScrapeRequest): string | null {
  const outboundPart =
    req.legs && req.legs.length > 0
      ? req.legs.map((leg) => `${leg.airline}${leg.flightNumber}`).join('/')
      : req.airline || req.flightNumber
        ? `${req.airline ?? ''}${req.flightNumber ?? ''}`
        : null;

  const returnPart =
    req.returnLegs && req.returnLegs.length > 0
      ? req.returnLegs.map((leg) => `${leg.airline}${leg.flightNumber}`).join('/')
      : req.returnAirline || req.returnFlightNumber
        ? `${req.returnAirline ?? ''}${req.returnFlightNumber ?? ''}`
        : null;

  if (outboundPart && returnPart) {
    return `${outboundPart} <-> ${returnPart}`;
  }
  return outboundPart ?? returnPart ?? null;
}

function resolveRequestedDates(req: ScrapeRequest): string[] {
  const list =
    Array.isArray(req.departureDates) && req.departureDates.length > 0
      ? req.departureDates
      : [req.departureDate];
  return Array.from(new Set(list.map((d) => d.trim()).filter(Boolean))).sort();
}

function randomBetween(minMs: number, maxMs: number): number {
  const safeMin = Math.max(0, Math.floor(minMs));
  const safeMax = Math.max(safeMin, Math.floor(maxMs));
  if (safeMax === safeMin) return safeMin;
  return safeMin + Math.floor(Math.random() * (safeMax - safeMin + 1));
}

async function runSingleKayakPlan(
  req: ScrapeRequest,
  plan: KayakDatePlan,
  settleDelayMs: number,
  enabledTiers: ReturnType<typeof getEnabledKayakTiers>
): Promise<{
  httpStatus: number | null;
  itineraries: RouteItinerary[];
  rawSnippet: string | null;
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
      if (!/\/flights\/poll|\/search\/.*flights|\/i\/api\/|graphql/i.test(rUrl)) {
        return;
      }

      const task = (async () => {
        try {
          const json = (await res.json()) as unknown;
          if (json && typeof json === 'object' && !Array.isArray(json)) {
            const obj = json as Record<string, unknown>;
            pollPayloads.push(obj);
            if (obj.results !== undefined || obj.legs !== undefined) {
              lastPollReceivedAt = Date.now();
              if (typeof obj.status === 'string') {
                lastPollStatus = obj.status;
              }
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

      // Wait for KAYAK's multi-stage /flights/poll stream to complete or settle past 'first-phase'
      const deadline = Date.now() + POLL_WAIT_DEADLINE_MS;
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
      }

      await page.waitForTimeout(Math.min(settleDelayMs, 2000));
      await flushPendingReads();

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

      const blockCheck = await inspectForKayakUpstreamBlock(
        page,
        httpStatus,
        itineraries.length > 0
      );

      const lastPoll = pollPayloads[pollPayloads.length - 1] ?? null;
      const rawSnippet =
        req.includeRaw && lastPoll ? JSON.stringify(lastPoll) : null;

      return {
        httpStatus,
        itineraries,
        rawSnippet,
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
  apiKeyId: number | null
): Promise<ScrapeExecutionResult> {
  const startedAt = Date.now();
  const returnDate = req.returnDate?.trim() || null;
  const tripType = returnDate ? 'round_trip' : 'one_way';
  const arrow = returnDate ? '<->' : '->';
  const routeLabel = `${formatLocationDisplay(req.origin)} ${arrow} ${formatLocationDisplay(req.destination)}`;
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
        jitterMs: 0,
        navigationsRun: 0,
        passengers,
        carryOnBags,
        checkedBags,
        requestedDates,
        returnDate,
      },
    };

    insertScrapeLog({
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
      queriedAt: new Date().toISOString(),
    });

    return { httpStatus, response };
  }

  const settings = getSettings();
  const enabledTiers = getEnabledKayakTiers({
    allowMajorOtas: Boolean(settings.kayakAllowMajorOtas),
    allowOtherOtas: Boolean(settings.kayakAllowOtherOtas),
  });
  const datePlans = buildKayakDatePlans(requestedDates);

  const allItineraries: RouteItinerary[] = [];
  const rawChunks: string[] = [];
  let totalJitterMs = 0;
  let navigationsRun = 0;

  try {
    for (let i = 0; i < datePlans.length; i++) {
      if (i > 0) {
        const waitMs = randomBetween(
          settings.kayakMinJitterMs,
          settings.kayakMaxJitterMs
        );
        totalJitterMs += waitMs;
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }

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
            jitterMs: totalJitterMs,
            navigationsRun,
            passengers,
            carryOnBags,
            checkedBags,
            requestedDates,
            returnDate,
          },
        };

        insertScrapeLog({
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
          queriedAt: new Date().toISOString(),
        });

        return { httpStatus: 429, response };
      }

      allItineraries.push(...planResult.itineraries);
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
          jitterMs: totalJitterMs,
          navigationsRun,
          passengers,
          carryOnBags,
          checkedBags,
          requestedDates,
          returnDate,
        },
      };

      insertScrapeLog({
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
        jitterMs: totalJitterMs,
        navigationsRun,
        passengers,
        carryOnBags,
        checkedBags,
        requestedDates,
        returnDate,
      },
    };

    insertScrapeLog({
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
      queriedAt: new Date().toISOString(),
    });

    return { httpStatus: 200, response };
  } catch (err) {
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
        jitterMs: totalJitterMs,
        navigationsRun,
        passengers,
        carryOnBags,
        checkedBags,
        requestedDates,
        returnDate,
      },
    };

    insertScrapeLog({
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
      queriedAt: new Date().toISOString(),
    });

    return { httpStatus, response };
  }
}