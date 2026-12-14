import type { Page } from 'playwright';
import { insertScrapeLog } from '@/db/logs';
import { getSettings } from '@/db/settings';
import type { GoogleBaggageCapabilities, ReturnFlightSlice, RouteItinerary, ScrapeRequest, ScrapeResponse } from '@/types';
import { formatLocationDisplay } from '@/utils/coLocations';
import { supportsBasicEconomyExclusion } from '@/utils/northAmericaAirports';
import { forceRecycleBrowserContext, openIsolatedGooglePage, recordBrowserScrape } from './browserManager';
import { applyScrapeFilters, extractDs1JsonFromHtml, parseItinerariesFromDom, parseStructuredPayload } from './flightParser';
import { ensureStandardEconomyFilterActive, isStandardEconomyActiveInDom } from './fareTierGuard';
import { inspectAndEnsureGoogleBaggageAndCapabilities } from './googleBaggageGuard';
import { enqueueScrape, markProviderCompleted } from './queueManager';
import { checkPreScrapeAllowance, inspectForUpstreamBlock } from './rateLimiter';
import { inspectShoppingResponse } from './shoppingTokenInspector';
import { buildGoogleFlightsUrl, type SelectedGoogleLegInput } from './urlBuilder';

const HARD_SCRAPE_TIMEOUT_MS = 30_000;
const MAX_RAW_PAYLOAD_BYTES = 50 * 1024; // 50 KB cap

export interface ScrapeExecutionResult {
  httpStatus: number;
  response: ScrapeResponse;
}

function truncateRawPayload(chunks: string[]): string | null {
  if (chunks.length === 0) return null;
  const joined = chunks.join('\n---CHUNK---\n');
  if (Buffer.byteLength(joined, 'utf8') <= MAX_RAW_PAYLOAD_BYTES) {
    return joined;
  }
  return joined.slice(0, MAX_RAW_PAYLOAD_BYTES) + '\n...[TRUNCATED_50KB]';
}

async function dismissConsentIfPresent(page: Page): Promise<void> {
  if (!page.url().includes('consent.google.com')) {
    return;
  }

  const acceptSelectors = [
    'button[aria-label*="Accept all" i]',
    'button:has-text("Accept all")',
    'button:has-text("I agree")',
    'form[action*="consent"] button',
  ];

  for (const selector of acceptSelectors) {
    const btn = page.locator(selector).first();
    const visible = await btn.isVisible().catch(() => false);
    if (visible) {
      await Promise.all([
        page
          .waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 8000 })
          .catch(() => null),
        btn.click({ timeout: 4000 }).catch(() => null),
      ]);
      break;
    }
  }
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

function buildSelectedOutboundLegsFromItinerary(
  item: RouteItinerary,
  fallbackDate: string
): SelectedGoogleLegInput[] {
  if (item.legs && item.legs.length > 0) {
    return item.legs
      .filter((leg) => Boolean(leg.airline && leg.flightNumber))
      .map((leg) => ({
        origin: leg.origin,
        destination: leg.destination,
        date: /^\d{4}-\d{2}-\d{2}/.test(leg.departureTime)
          ? leg.departureTime.slice(0, 10)
          : fallbackDate,
        airline: leg.airline,
        flightNumber: leg.flightNumber,
      }));
  }

  if (item.airline && item.flightNumber) {
    return [
      {
        origin: item.origin,
        destination: item.destination,
        date: /^\d{4}-\d{2}-\d{2}/.test(item.departureTime)
          ? item.departureTime.slice(0, 10)
          : fallbackDate,
        airline: item.airline,
        flightNumber: item.flightNumber,
      },
    ];
  }

  return [];
}

function toReturnFlightSlice(retItem: RouteItinerary): ReturnFlightSlice {
  return {
    airline: retItem.airline,
    airlineName: retItem.airlineName,
    flightNumber: retItem.flightNumber,
    origin: retItem.origin,
    destination: retItem.destination,
    departureTime: retItem.departureTime,
    arrivalTime: retItem.arrivalTime,
    duration: retItem.duration,
    durationMinutes: retItem.durationMinutes,
    stops: retItem.stops,
    isNonstop: retItem.isNonstop,
    layoverAirports: retItem.layoverAirports,
    maxLayoverMinutes: retItem.maxLayoverMinutes,
    ...(retItem.legs ? { legs: retItem.legs } : {}),
    ...(retItem.codeshares ? { codeshares: retItem.codeshares } : {}),
  };
}

async function expandMoreFlightsIfPresent(page: Page): Promise<boolean> {
  try {
    await page
      .evaluate(() => {
        window.scrollTo(0, document.body.scrollHeight);
      })
      .catch(() => null);
    await page.waitForTimeout(200);

    const selectorList = [
      'button[aria-label*="more flights" i]',
      'button:has-text("View more flights")',
      'button:has-text("More flights")',
    ];

    for (const selector of selectorList) {
      const candidates = page.locator(selector);
      const count = await candidates.count().catch(() => 0);

      for (let i = 0; i < count; i++) {
        const btn = candidates.nth(i);
        const visible = await btn.isVisible().catch(() => false);
        const enabled = visible ? await btn.isEnabled().catch(() => false) : false;
        const box = enabled ? await btn.boundingBox().catch(() => null) : null;
        if (enabled && box && box.width > 0 && box.height > 0) {
          await btn.scrollIntoViewIfNeeded().catch(() => null);
          await page.waitForTimeout(150);
          await btn.click({ timeout: 4000 }).catch(() => null);
          return true;
        }
      }
    }
  } catch {
    // Best-effort expansion of collapsed "Other flights" section
  }
  return false;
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

async function performBrowserScrape(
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

  // Re-check global pause, rate limits & circuit breaker immediately before launching a page
  const preCheck = checkPreScrapeAllowance();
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
      queriedAt: new Date().toISOString(),
    });

    return { httpStatus, response };
  }

  const settings = getSettings();
  const requireBasicExclusion =
    req.cabinClass === 'economy' && req.fareTier === 'Standard';
  let interceptedPayloads: string[] = [];
  let totalJitterMs = 0;
  let navigationsRun = 0;
  let page: Page | null = null;

  const runNavigationAttempt = async (
    activePage: Page,
    navigationUrl: string,
    enforceBasicExclusion: boolean,
    dateReq: ScrapeRequest,
    targetDate: string
  ) => {
    navigationsRun += 1;
    const postFilterShoppingPayloads: string[] = [];
    const allShoppingPayloads: string[] = [];
    const otherDataPayloads: string[] = [];
    const pendingShoppingReads = new Set<Promise<void>>();
    let sawUnfilteredShopping = false;
    let sawShoppingError = false;
    let moreXhrFailed = false;
    let expandingMoreFlights = false;

    const onResponse = (res: import('playwright').Response) => {
      const resUrl = res.url();
      const isShoppingRpc = resUrl.includes('GetShoppingResults');
      const isFrontendDataRpc = resUrl.includes('/_/FlightsFrontendUi/data/');
      if (!isShoppingRpc && !isFrontendDataRpc) {
        return;
      }

      // Ignore non-itinerary background RPCs (calendar price graphs, price insights, explore teasers)
      if (
        /GetCalendar|PriceInsights|Explore|Autocomplete|Location/i.test(resUrl)
      ) {
        return;
      }

      const readTask = (async () => {
        try {
          const bodyText = await res.text();
          if (!bodyText || bodyText.length <= 100) {
            return;
          }

          if (!isShoppingRpc) {
            otherDataPayloads.push(bodyText);
            return;
          }

          if (bodyText.includes('ErrorResponse')) {
            sawShoppingError = true;
            return;
          }

          allShoppingPayloads.push(bodyText);

          if (!enforceBasicExclusion) {
            postFilterShoppingPayloads.push(bodyText);
            return;
          }

          const postData = res.request().postData();
          const inspection = inspectShoppingResponse(bodyText, postData);

          if (inspection.hasExplicitExclusion || expandingMoreFlights) {
            postFilterShoppingPayloads.push(bodyText);
            return;
          }

          // Reject any GetShoppingResults payload that does not explicitly confirm
          // Basic Economy exclusion (including baseline unfiltered responses).
          sawUnfilteredShopping = true;
        } catch {
          // Ignore streaming or aborted responses
        }
      })();

      pendingShoppingReads.add(readTask);
      readTask.finally(() => pendingShoppingReads.delete(readTask));
    };

    const flushPendingShoppingReads = async () => {
      while (pendingShoppingReads.size > 0) {
        await Promise.allSettled(Array.from(pendingShoppingReads));
      }
    };

    activePage.on('response', onResponse);

    try {
      const navResponse = await activePage.goto(navigationUrl, {
        waitUntil: 'domcontentloaded',
        timeout: HARD_SCRAPE_TIMEOUT_MS,
      });
      const httpStatus = navResponse ? navResponse.status() : null;

      await dismissConsentIfPresent(activePage);

      // Wait deterministically for either flight result cards or an explicit empty-state banner
      // to render in the main view instead of guessing with fixed timeouts.
      await activePage
        .waitForFunction(
          () => {
            const main = document.querySelector('div[role="main"]');
            if (!main) return false;
            if (main.querySelector('ul.Rk10dc > li')) return true;
            const text = (main as HTMLElement).innerText || '';
            return /no\s+(?:matching\s+)?(?:flights|results)\s+found|no\s+options\s+match/i.test(
              text
            );
          },
          { timeout: HARD_SCRAPE_TIMEOUT_MS }
        )
        .catch(() => null);

      await activePage.waitForTimeout(settings.googleSettleDelayMs);
      await flushPendingShoppingReads();

      let html = await activePage.content();
      let ds1Payload = extractDs1JsonFromHtml(html);

      // Merge all verified GetShoppingResults chunks alongside ds:1 so both
      // "Best flights" and "Other flights" (2-stop / 3-stop layovers) are retained.
      const buildCandidates = (
        filteredXhrs: string[],
        currentDs1: string | null,
        domConfirmedStandard = false
      ) => {
        if (enforceBasicExclusion) {
          const acceptedXhrs =
            filteredXhrs.length > 0
              ? filteredXhrs
              : domConfirmedStandard
                ? allShoppingPayloads
                : [];

          if (acceptedXhrs.length > 0) {
            const structured: string[] = [...acceptedXhrs];
            if (currentDs1) {
              structured.push(currentDs1);
            }
            return {
              structured,
              diagnostic: [...acceptedXhrs],
            };
          }
          const structured: string[] = [];
          if (currentDs1) {
            structured.push(currentDs1);
          }
          structured.push(...otherDataPayloads);
          return {
            structured,
            diagnostic: [
              ...structured,
              ...allShoppingPayloads,
            ],
          };
        }

        if (allShoppingPayloads.length > 0) {
          const structured: string[] = [...allShoppingPayloads];
          if (currentDs1) {
            structured.push(currentDs1);
          }
          return {
            structured,
            diagnostic: [...allShoppingPayloads],
          };
        }
        const structured: string[] = [];
        if (currentDs1) {
          structured.push(currentDs1);
        }
        structured.push(...otherDataPayloads);
        return { structured, diagnostic: [...structured] };
      };

      const initialDomStandard =
        enforceBasicExclusion && postFilterShoppingPayloads.length === 0
          ? await isStandardEconomyActiveInDom(activePage)
          : false;

      let { structured: structuredCandidates, diagnostic: rawDiagnosticPayloads } =
        buildCandidates(postFilterShoppingPayloads, ds1Payload, initialDomStandard);

      let extracted = parseStructuredPayload(
        structuredCandidates,
        dateReq,
        targetDate
      );

      // UI filter recovery: only if initial extraction yielded 0 itineraries and no verified
      // post-filter XHR arrived, verify/activate the UI filter and await its response.
      if (
        enforceBasicExclusion &&
        extracted.length === 0 &&
        postFilterShoppingPayloads.length === 0
      ) {
        const filterResponsePromise = activePage
          .waitForResponse(
            (res) =>
              res.url().includes('GetShoppingResults') && res.status() === 200,
            { timeout: Math.max(settings.googleSettleDelayMs * 2, 5000) }
          )
          .catch(() => null);
        const uiActivated =
          await ensureStandardEconomyFilterActive(activePage);
        if (sawUnfilteredShopping || uiActivated) {
          await filterResponsePromise;
          await flushPendingShoppingReads();
          html = await activePage.content();
          ds1Payload = extractDs1JsonFromHtml(html);
          const rebuilt = buildCandidates(
            postFilterShoppingPayloads,
            ds1Payload,
            uiActivated
          );
          structuredCandidates = rebuilt.structured;
          rawDiagnosticPayloads = rebuilt.diagnostic;
          extracted = parseStructuredPayload(
            structuredCandidates,
            dateReq,
            targetDate
          );
        }
      }

      // Inspect/apply Google Flights hydrated "Bags" popover and emit deterministic capability flags
      const preBagAllLen = allShoppingPayloads.length;
      const preBagFilteredLen = postFilterShoppingPayloads.length;
      const capabilities: GoogleBaggageCapabilities =
        await inspectAndEnsureGoogleBaggageAndCapabilities(
          activePage,
          dateReq,
          { enforceBasicExclusion }
        );

      if (capabilities.triggeredUiBagUpdate) {
        await activePage
          .waitForResponse(
            (res) =>
              res.url().includes('GetShoppingResults') && res.status() === 200,
            { timeout: Math.max(settings.googleSettleDelayMs * 2, 6000) }
          )
          .catch(() => null);
        await activePage.waitForTimeout(settings.googleSettleDelayMs);
        await flushPendingShoppingReads();

        const postBagFiltered = postFilterShoppingPayloads.slice(preBagFilteredLen);
        const postBagAll = allShoppingPayloads.slice(preBagAllLen);
        const postBagCandidates =
          enforceBasicExclusion && postBagFiltered.length > 0
            ? postBagFiltered
            : postBagAll;

        if (postBagCandidates.length > 0) {
          structuredCandidates = postBagCandidates;
          rawDiagnosticPayloads = postBagCandidates;
          extracted = parseStructuredPayload(
            structuredCandidates,
            dateReq,
            targetDate
          );
        }
      }

      // Expand collapsed "View more flights" ("Other flights") whenever layovers are allowed
      // so 2-stop (3-leg) and 3-stop (4-leg) itineraries are included in route and leg searches.
      const needsSpecificFlightMatch = Boolean(
        (dateReq.legs && dateReq.legs.length >= 2) || dateReq.flightNumber
      );
      if (
        dateReq.maxStops !== 0 &&
        (extracted.length > 0 || needsSpecificFlightMatch)
      ) {
        const prevShoppingCount = allShoppingPayloads.length;
        const prevValidCount = enforceBasicExclusion
          ? postFilterShoppingPayloads.length
          : allShoppingPayloads.length;
        const expandTimeoutMs = Math.max(settings.googleSettleDelayMs * 2, 10000);
        const moreRequestPromise = activePage
          .waitForRequest(
            (r) => r.url().includes('GetShoppingResults'),
            { timeout: 3000 }
          )
          .catch(() => null);
        const moreResponsePromise = activePage
          .waitForResponse(
            (res) =>
              res.url().includes('GetShoppingResults') && res.status() === 200,
            { timeout: expandTimeoutMs }
          )
          .catch(() => null);

        expandingMoreFlights = true;
        try {
          const expanded = await expandMoreFlightsIfPresent(activePage);
          if (expanded) {
            const dispatchedMoreRequest = await moreRequestPromise;
            if (dispatchedMoreRequest) {
              await moreResponsePromise;
              await activePage
                .waitForLoadState('networkidle', { timeout: 5000 })
                .catch(() => null);
            }
            await flushPendingShoppingReads();
            const postValidCount = enforceBasicExclusion
              ? postFilterShoppingPayloads.length
              : allShoppingPayloads.length;
            if (dispatchedMoreRequest && postValidCount <= prevValidCount) {
              moreXhrFailed = true;
            }
            if (allShoppingPayloads.length > prevShoppingCount) {
              const domStandardAfterExpand = enforceBasicExclusion
                ? await isStandardEconomyActiveInDom(activePage)
                : false;
              const rebuiltAfterExpand = buildCandidates(
                postFilterShoppingPayloads,
                ds1Payload,
                domStandardAfterExpand
              );
              structuredCandidates = capabilities.triggeredUiBagUpdate
                ? rebuiltAfterExpand.structured.filter((chunk) => chunk !== ds1Payload)
                : rebuiltAfterExpand.structured;
              rawDiagnosticPayloads = rebuiltAfterExpand.diagnostic;
              extracted = parseStructuredPayload(
                structuredCandidates,
                dateReq,
                targetDate
              );
            }
          }
        } finally {
          expandingMoreFlights = false;
        }
      }

      const confirmedEmptyResults = await activePage
        .evaluate(() => {
          const main = document.querySelector('div[role="main"]');
          if (!main) return false;
          if (main.querySelector('ul.Rk10dc > li')) return false;
          const text = (main as HTMLElement).innerText || '';
          return /no\s+(?:matching\s+)?(?:flights|results)\s+found|no\s+options\s+match/i.test(
            text
          );
        })
        .catch(() => false);

      const domStandard = enforceBasicExclusion
        ? await isStandardEconomyActiveInDom(activePage)
        : false;

      const missingSpecificTarget =
        needsSpecificFlightMatch &&
        applyScrapeFilters(extracted, dateReq).length === 0 &&
        (moreXhrFailed || sawShoppingError);

      const shouldRetry =
        (extracted.length === 0 && !confirmedEmptyResults) ||
        missingSpecificTarget;

      return {
        httpStatus,
        itineraries: extracted,
        rawPayloads: rawDiagnosticPayloads,
        shouldRetry,
        confirmedEmptyResults,
        sawShoppingError,
        unfilteredShoppingCount: Math.max(
          0,
          allShoppingPayloads.length - postFilterShoppingPayloads.length
        ),
        domStandard,
        capabilities,
      };
    } finally {
      activePage.off('response', onResponse);
    }
  };

  try {
    page = await openIsolatedGooglePage();
    page.setDefaultTimeout(HARD_SCRAPE_TIMEOUT_MS);
    page.setDefaultNavigationTimeout(HARD_SCRAPE_TIMEOUT_MS);

    const allItineraries: RouteItinerary[] = [];
    const allFailbackReasons = new Set<string>();
    let anyConfirmedEmpty = false;
    let sawAnyShoppingError = false;
    let totalUnfilteredShoppingCount = 0;
    let domStandardConfirmed = false;
    let attemptsRun = 0;

    for (let dateIdx = 0; dateIdx < requestedDates.length; dateIdx++) {
      const targetDate = requestedDates[dateIdx];
      if (dateIdx > 0) {
        const waitMs = randomBetween(
          settings.googleMinJitterMs,
          settings.googleMaxJitterMs
        );
        totalJitterMs += waitMs;
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }

      const dateReq: ScrapeRequest = {
        ...req,
        departureDate: targetDate,
        departureDates: [targetDate],
      };
      const targetUrl = buildGoogleFlightsUrl(dateReq, {
        excludeBasicEconomy: requireBasicExclusion,
        departureDateOverride: targetDate,
      });

      const maxNavigationAttempts = 3;
      let dateAttemptsRun = 1;
      let primaryAttempt = await runNavigationAttempt(
        page,
        targetUrl,
        requireBasicExclusion,
        dateReq,
        targetDate
      );
      let bestNonEmptyAttempt =
        primaryAttempt.itineraries.length > 0 ? primaryAttempt : null;

      for (
        let attempt = 2;
        attempt <= maxNavigationAttempts &&
        primaryAttempt.shouldRetry &&
        primaryAttempt.httpStatus !== 429 &&
        primaryAttempt.httpStatus !== 403;
        attempt++
      ) {
        await page.close().catch(() => null);
        page = null;

        if (
          primaryAttempt.sawShoppingError ||
          primaryAttempt.itineraries.length === 0
        ) {
          await forceRecycleBrowserContext();
        }

        const retryBackoffMs = 1500 + Math.floor(Math.random() * 1000);
        totalJitterMs += retryBackoffMs;
        await new Promise((resolve) => setTimeout(resolve, retryBackoffMs));

        page = await openIsolatedGooglePage();
        page.setDefaultTimeout(HARD_SCRAPE_TIMEOUT_MS);
        page.setDefaultNavigationTimeout(HARD_SCRAPE_TIMEOUT_MS);

        dateAttemptsRun = attempt;
        primaryAttempt = await runNavigationAttempt(
          page,
          targetUrl,
          requireBasicExclusion,
          dateReq,
          targetDate
        );
        if (
          primaryAttempt.itineraries.length >
          (bestNonEmptyAttempt?.itineraries.length ?? 0)
        ) {
          bestNonEmptyAttempt = primaryAttempt;
        }
      }

      if (primaryAttempt.itineraries.length === 0 && bestNonEmptyAttempt) {
        primaryAttempt = bestNonEmptyAttempt;
      }

      let dateItineraries = primaryAttempt.itineraries;
      interceptedPayloads.push(...primaryAttempt.rawPayloads);
      for (const reason of primaryAttempt.capabilities.failbackReasons) {
        allFailbackReasons.add(reason);
      }
      if (primaryAttempt.confirmedEmptyResults) anyConfirmedEmpty = true;
      if (primaryAttempt.sawShoppingError) sawAnyShoppingError = true;
      totalUnfilteredShoppingCount += primaryAttempt.unfilteredShoppingCount;
      if (primaryAttempt.domStandard) domStandardConfirmed = true;
      attemptsRun += dateAttemptsRun;

      if (dateItineraries.length === 0) {
        const domAllowed =
          !requireBasicExclusion ||
          primaryAttempt.domStandard ||
          (await isStandardEconomyActiveInDom(page));
        if (domAllowed) {
          dateItineraries = await parseItinerariesFromDom(
            page,
            dateReq,
            targetDate
          );
        }
      }

      const blockCheck = await inspectForUpstreamBlock(
        page,
        primaryAttempt.httpStatus,
        dateItineraries.length > 0
      );

      if (blockCheck.blocked) {
        const durationMs = Date.now() - startedAt;
        const response: ScrapeResponse = {
          status: 'RateLimited',
          price: null,
          totalPrice: null,
          currency: req.currency,
          leadingAirline: null,
          leadingFlightNumber: null,
          itineraries: [],
          errorMessage: blockCheck.reason,
          meta: {
            durationMs,
            retryAfter: blockCheck.retryAfter,
            rawPayload: req.includeRaw
              ? truncateRawPayload(interceptedPayloads)
              : null,
            tripType,
            provider: 'google',
            failbackUsed: false,
            failbackReasons: Array.from(allFailbackReasons),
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
          errorMessage: blockCheck.reason,
          durationMs,
          queriedAt: new Date().toISOString(),
        });

        return { httpStatus: 429, response };
      }

      // Google Flights natively supports "Economy (exclude Basic)" on US, US-territory, and Canadian routes.
      // Only run a fallback navigation on routes outside US/US-territories/Canada where Google does not
      // support excludeBasicEconomy and returned 0 results on the primary attempt.
      if (
        dateItineraries.length === 0 &&
        req.cabinClass === 'economy' &&
        req.fareTier === 'Standard' &&
        !supportsBasicEconomyExclusion(req.origin, req.destination)
      ) {
        const fallbackUrl = buildGoogleFlightsUrl(dateReq, {
          excludeBasicEconomy: false,
          departureDateOverride: targetDate,
        });
        const fallbackAttempt = await runNavigationAttempt(
          page,
          fallbackUrl,
          false,
          dateReq,
          targetDate
        );
        dateItineraries = fallbackAttempt.itineraries;
        interceptedPayloads.push(...fallbackAttempt.rawPayloads);
        if (fallbackAttempt.confirmedEmptyResults) anyConfirmedEmpty = true;
        if (fallbackAttempt.sawShoppingError) sawAnyShoppingError = true;
        totalUnfilteredShoppingCount += fallbackAttempt.unfilteredShoppingCount;
        if (fallbackAttempt.domStandard) domStandardConfirmed = true;
        attemptsRun += 1;

        const fallbackBlockCheck = await inspectForUpstreamBlock(
          page,
          fallbackAttempt.httpStatus,
          dateItineraries.length > 0
        );

        if (fallbackBlockCheck.blocked) {
          const durationMs = Date.now() - startedAt;
          const response: ScrapeResponse = {
            status: 'RateLimited',
            price: null,
            totalPrice: null,
            currency: req.currency,
            leadingAirline: null,
            leadingFlightNumber: null,
            itineraries: [],
            errorMessage: fallbackBlockCheck.reason,
            meta: {
              durationMs,
              retryAfter: fallbackBlockCheck.retryAfter,
              rawPayload: req.includeRaw
                ? truncateRawPayload(interceptedPayloads)
                : null,
              tripType,
              provider: 'google',
              failbackUsed: false,
              failbackReasons: Array.from(allFailbackReasons),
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
            errorMessage: fallbackBlockCheck.reason,
            durationMs,
            queriedAt: new Date().toISOString(),
          });

          return { httpStatus: 429, response };
        }
      }

      // Step 2 Returning Flights Resolution (Direct tfs field 4 SelectedLeg — Zero DOM clicking):
      // When round-trip returnDate is present and we didn't trigger failback, resolve paired returnSlice
      // for specific requested return flights (up to 3 matching outbounds) or the top cheapest outbound.
      const hasReturnSpecificFilter = Boolean(
        req.returnAirline ||
          req.returnFlightNumber ||
          (req.returnLegs && req.returnLegs.length > 0)
      );
      if (
        returnDate &&
        dateItineraries.length > 0 &&
        allFailbackReasons.size === 0
      ) {
        const outboundOnlyReq: ScrapeRequest = {
          ...dateReq,
          returnAirline: undefined,
          returnFlightNumber: undefined,
          returnLegs: undefined,
        };
        const matchingOutbounds = applyScrapeFilters(
          dateItineraries,
          outboundOnlyReq
        );
        const maxOutboundsToResolve = hasReturnSpecificFilter ? 3 : 1;
        const candidatesToResolve = matchingOutbounds.slice(
          0,
          maxOutboundsToResolve
        );

        const pairedForDate: RouteItinerary[] = [];

        for (const outboundCandidate of candidatesToResolve) {
          const selectedLegs = buildSelectedOutboundLegsFromItinerary(
            outboundCandidate,
            targetDate
          );
          if (selectedLegs.length === 0) continue;

          const step2WaitMs = randomBetween(
            Math.min(1500, settings.googleMinJitterMs),
            Math.min(3000, settings.googleMaxJitterMs)
          );
          totalJitterMs += step2WaitMs;
          await new Promise((resolve) => setTimeout(resolve, step2WaitMs));

          const returnParseReq: ScrapeRequest = {
            origin: req.destination,
            destination: req.origin,
            departureDate: returnDate,
            departureDates: [returnDate],
            cabinClass: req.cabinClass,
            fareTier: req.fareTier,
            currency: req.currency,
            passengers: req.passengers,
            carryOnBags: req.carryOnBags,
            checkedBags: req.checkedBags,
            maxStops: req.maxStops,
            includedAirlines: req.includedAirlines,
            excludedAirlines: req.excludedAirlines,
            airline: req.returnAirline,
            flightNumber: req.returnFlightNumber,
            legs: req.returnLegs,
          };

          const step2Url = buildGoogleFlightsUrl(dateReq, {
            excludeBasicEconomy: requireBasicExclusion,
            departureDateOverride: targetDate,
            returnDateOverride: returnDate,
            selectedOutboundLegs: selectedLegs,
          });

          const step2Attempt = await runNavigationAttempt(
            page,
            step2Url,
            requireBasicExclusion,
            returnParseReq,
            returnDate
          );
          attemptsRun += 1;
          interceptedPayloads.push(...step2Attempt.rawPayloads);

          let returnOptions = step2Attempt.itineraries;
          if (returnOptions.length === 0) {
            const domAllowed =
              !requireBasicExclusion ||
              step2Attempt.domStandard ||
              (await isStandardEconomyActiveInDom(page));
            if (domAllowed) {
              returnOptions = await parseItinerariesFromDom(
                page,
                returnParseReq,
                returnDate
              );
            }
          }

          const step2Block = await inspectForUpstreamBlock(
            page,
            step2Attempt.httpStatus,
            returnOptions.length > 0
          );
          if (step2Block.blocked) {
            const durationMs = Date.now() - startedAt;
            const response: ScrapeResponse = {
              status: 'RateLimited',
              price: null,
              totalPrice: null,
              currency: req.currency,
              leadingAirline: null,
              leadingFlightNumber: null,
              itineraries: [],
              errorMessage: step2Block.reason,
              meta: {
                durationMs,
                retryAfter: step2Block.retryAfter,
                rawPayload: req.includeRaw
                  ? truncateRawPayload(interceptedPayloads)
                  : null,
                tripType,
                provider: 'google',
                failbackUsed: false,
                failbackReasons: Array.from(allFailbackReasons),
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
              errorMessage: step2Block.reason,
              durationMs,
              queriedAt: new Date().toISOString(),
            });

            return { httpStatus: 429, response };
          }

          const filteredReturns = applyScrapeFilters(
            returnOptions,
            returnParseReq
          );
          for (const retOpt of filteredReturns) {
            pairedForDate.push({
              ...outboundCandidate,
              price: retOpt.price,
              totalPrice: retOpt.totalPrice,
              returnSlice: toReturnFlightSlice(retOpt),
            });
          }
        }

        if (hasReturnSpecificFilter) {
          dateItineraries = pairedForDate;
        } else if (pairedForDate.length > 0) {
          const resolvedOutKey = [
            candidatesToResolve[0].airline,
            candidatesToResolve[0].flightNumber,
            candidatesToResolve[0].departureTime,
          ].join('|');
          const remainingOutbounds = dateItineraries.filter(
            (it) =>
              [it.airline, it.flightNumber, it.departureTime].join('|') !==
              resolvedOutKey
          );
          dateItineraries = [...pairedForDate, ...remainingOutbounds];
        }
      }

      allItineraries.push(...dateItineraries);
    }

    const rawItineraryCount = allItineraries.length;
    const filtered = applyScrapeFilters(allItineraries, {
      ...req,
      departureDates: requestedDates,
    });
    const durationMs = Date.now() - startedAt;
    const failbackReasonsList = Array.from(allFailbackReasons);

    if (filtered.length === 0) {
      if (rawItineraryCount === 0 && !anyConfirmedEmpty) {
        const emptyDiagnostic = `Google Flights returned 0 parseable itineraries across ${attemptsRun} attempt(s) without an empty-results notice (shoppingError=${sawAnyShoppingError}, unfilteredXhrs=${totalUnfilteredShoppingCount}, domStandard=${domStandardConfirmed}).`;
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
          queriedAt: new Date().toISOString(),
        });

        return { httpStatus: 502, response };
      }

      const soldOutDiagnostic =
        rawItineraryCount > 0
          ? `0 of ${rawItineraryCount} route itineraries matched request filters.`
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
        errorMessage: soldOutDiagnostic,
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
        rawPayload: req.includeRaw
          ? truncateRawPayload(interceptedPayloads)
          : null,
        tripType,
        provider: 'google',
        failbackUsed: false,
        failbackReasons: failbackReasonsList,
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
      errorMessage: null,
      durationMs,
      queriedAt: new Date().toISOString(),
    });

    return { httpStatus: 200, response };
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    const message =
      err instanceof Error ? err.message : 'Unexpected Playwright failure.';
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
      queriedAt: new Date().toISOString(),
    });

    return { httpStatus, response };
  } finally {
    if (page) {
      await page.close().catch(() => null);
      recordBrowserScrape();
      markProviderCompleted('google');
    }
  }
}

/**
 * Un-queued Google Flights scrape execution. Called inside scrapeOrchestrator's single FIFO queue slot.
 */
export async function runGoogleFlightsScrape(
  req: ScrapeRequest,
  apiKeyId: number | null
): Promise<ScrapeExecutionResult> {
  return performBrowserScrape(req, apiKeyId);
}

export async function executeQueuedScrape(
  req: ScrapeRequest,
  apiKeyId: number | null
): Promise<ScrapeExecutionResult> {
  // Fast-fail before queueing if global pause, hourly/daily cap, or circuit breaker is active
  const immediateCheck = checkPreScrapeAllowance();
  if (!immediateCheck.allowed) {
    const isPaused = immediateCheck.paused;
    const status = isPaused ? 'Paused' : 'RateLimited';
    const httpStatus = isPaused ? 503 : 429;
    const returnDate = req.returnDate?.trim() || null;
    const tripType = returnDate ? 'round_trip' : 'one_way';
    const arrow = returnDate ? '<->' : '->';
    const routeLabel = `${formatLocationDisplay(req.origin)} ${arrow} ${formatLocationDisplay(req.destination)}`;
    const flightLabel = formatFlightLogLabel(req);
    const requestedDates = resolveRequestedDates(req);
    const passengers = Math.max(1, Math.min(9, Math.round(req.passengers ?? 1)));
    const carryOnBags = Math.max(0, Math.min(1, Math.round(req.carryOnBags ?? 0)));
    const checkedBags = Math.max(0, Math.min(2, Math.round(req.checkedBags ?? 0)));

    const response: ScrapeResponse = {
      status,
      price: null,
      totalPrice: null,
      currency: req.currency,
      leadingAirline: null,
      leadingFlightNumber: null,
      itineraries: [],
      errorMessage: immediateCheck.reason,
      meta: {
        durationMs: 0,
        retryAfter: immediateCheck.retryAfter,
        rawPayload: null,
        tripType,
        provider: 'google',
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
      provider: 'google',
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
      errorMessage: immediateCheck.reason,
      durationMs: 0,
      queriedAt: new Date().toISOString(),
    });

    return { httpStatus, response };
  }

  return enqueueScrape(() => performBrowserScrape(req, apiKeyId));
}