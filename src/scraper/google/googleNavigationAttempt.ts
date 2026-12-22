import type { Page, Request, Response } from 'playwright';
import type { GoogleBaggageCapabilities, RouteItinerary, ScrapeRequest } from '@/types';
import { applyScrapeFilters } from '../itineraryFilter';
import { inspectAndEnsureGoogleBaggageAndCapabilities } from './googleBaggageGuard';
import { extractGoogleDs1JsonFromHtml, parseGoogleStructuredPayload } from './googleDs1Parser';
import {
  describeShoppingRequest,
  type GoogleShoppingRequestTrace,
  MAX_TRACED_SHOPPING_REQUESTS,
} from './googleShoppingRequests';
import { createGoogleParseStats, type GoogleParseStats } from './googleParseStats';
import { ensureGoogleStandardEconomyFilterActive, isGoogleStandardEconomyActiveInDom } from './googleFareTierGuard';
import type { GoogleAttemptTrace, GooglePageState, GoogleRetryReason } from './googleScrapeTrace';
import { GOOGLE_RESPONSE_READ_MAX_MS, waitForPendingWithin } from './googleRetryPolicy';
import { inspectGoogleShoppingResponse } from './googleShoppingTokenInspector';

export const HARD_GOOGLE_SCRAPE_TIMEOUT_MS = 30_000;

const GOOGLE_HOMEPAGE_TITLE_REGEX = /find\s+cheap\s+flights\s+worldwide/i;
const GOOGLE_HOMEPAGE_BODY_REGEX =
  /explore\s+deals\s+with\s+ai|find\s+cheap\s+flights\s+(?:from\s+.+\s+)?to\s+anywhere/i;

export function isGoogleHomepageFallback(
  title: string,
  mainText: string,
  hasResultCards: boolean
): boolean {
  if (hasResultCards) return false;
  return (
    GOOGLE_HOMEPAGE_TITLE_REGEX.test(title) ||
    GOOGLE_HOMEPAGE_BODY_REGEX.test(mainText)
  );
}

interface GoogleRetryParams {
  extractedCount: number;
  confirmedEmptyResults: boolean;
  moreXhrFailed: boolean;
  sawShoppingError: boolean;
  /** Google sent an error and removed the result cards, leaving only the page's first flights. */
  resultsCleared?: boolean;
  needsSpecificFlightMatch: boolean;
  filteredCount: number;
}

/** Why the attempt should be retried, or null when its result can be used. */
export function googleRetryReason(params: GoogleRetryParams): GoogleRetryReason | null {
  if (params.extractedCount === 0 && !params.confirmedEmptyResults) return 'no_results';
  if (params.moreXhrFailed) return 'more_flights_failed';
  if (params.resultsCleared) return 'results_cleared';
  const missingSpecificTarget =
    params.needsSpecificFlightMatch &&
    params.filteredCount === 0 &&
    params.sawShoppingError;
  return missingSpecificTarget ? 'specific_flight_missing' : null;
}

export function shouldRetryGoogleNavigationAttempt(params: GoogleRetryParams): boolean {
  return googleRetryReason(params) !== null;
}

export function getMaxGoogleNavigationAttempts(homepageBounce: boolean): number {
  return homepageBounce ? 2 : 4;
}

export function shouldShortCircuitRemainingGoogleDates(params: {
  dateItineraryCount: number;
  homepageBounce: boolean;
}): boolean {
  return params.dateItineraryCount === 0 && params.homepageBounce;
}

export interface GoogleNavigationAttemptResult {
  httpStatus: number | null;
  itineraries: RouteItinerary[];
  rawPayloads: string[];
  shouldRetry: boolean;
  confirmedEmptyResults: boolean;
  homepageBounce: boolean;
  sawShoppingError: boolean;
  unfilteredShoppingCount: number;
  domStandard: boolean;
  capabilities: GoogleBaggageCapabilities;
  trace: GoogleAttemptTrace;
}

/** Where an attempt sits in the search, for its trace. */
export interface GoogleAttemptTraceContext {
  kind: GoogleAttemptTrace['kind'];
  number: number;
  searchStartedAt: number;
  freshBrowser: boolean;
}

export async function dismissGoogleConsentIfPresent(page: Page): Promise<void> {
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

export async function expandGoogleMoreFlightsIfPresent(
  page: Page
): Promise<{ clicked: boolean; buttonsSeen: number }> {
  let buttonsSeen = 0;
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
      buttonsSeen += count;

      for (let i = 0; i < count; i++) {
        const btn = candidates.nth(i);
        const visible = await btn.isVisible().catch(() => false);
        const enabled = visible ? await btn.isEnabled().catch(() => false) : false;
        const box = enabled ? await btn.boundingBox().catch(() => null) : null;
        if (enabled && box && box.width > 0 && box.height > 0) {
          await btn.scrollIntoViewIfNeeded().catch(() => null);
          await page.waitForTimeout(150);
          await btn.click({ timeout: 4000 }).catch(() => null);
          return { clicked: true, buttonsSeen };
        }
      }
    }
  } catch {
    // Best-effort expansion of collapsed "Other flights" section
  }
  return { clicked: false, buttonsSeen };
}

/** Result cards on the page. */
async function countGoogleResultCards(page: Page): Promise<number> {
  return page
    .evaluate(() => document.querySelectorAll('div[role="main"] ul.Rk10dc > li').length)
    .catch(() => 0);
}

export async function runGoogleNavigationAttempt(params: {
  activePage: Page;
  navigationUrl: string;
  enforceBasicExclusion: boolean;
  dateReq: ScrapeRequest;
  targetDate: string;
  googleSettleDelayMs: number;
  traceContext: GoogleAttemptTraceContext;
  /** Called when the attempt starts loading the rest of Google's flight list. */
  onLoadingMoreFlights?: () => void;
}): Promise<GoogleNavigationAttemptResult> {
  const {
    activePage,
    navigationUrl,
    enforceBasicExclusion,
    dateReq,
    targetDate,
    googleSettleDelayMs,
    traceContext,
    onLoadingMoreFlights,
  } = params;
  const attemptStartedAt = Date.now();
  let shoppingErrorCount = 0;
  let shoppingErrorSample: string | null = null;
  let uiFareTierActivated = false;
  let afterFareTierCount: number | null = null;
  let afterBagsCount: number | null = null;
  /** Counts from the latest parse, which is the one whose flights the attempt returns. */
  const lastParse: { stats: GoogleParseStats | null } = { stats: null };
  const parseWithStats = (candidates: string[], req: ScrapeRequest, date: string) => {
    lastParse.stats = createGoogleParseStats();
    return parseGoogleStructuredPayload(candidates, req, date, lastParse.stats);
  };
  const expandTrace: GoogleAttemptTrace['expand'] = {
    skipped: null,
    buttonsSeen: 0,
    clicked: false,
    requestSent: false,
    newPayloads: 0,
    ms: 0,
    clickMs: null,
  };

  const postFilterShoppingPayloads: string[] = [];
  const allShoppingPayloads: string[] = [];
  const otherDataPayloads: string[] = [];
  const pendingShoppingReads = new Set<Promise<void>>();
  let sawUnfilteredShopping = false;
  let sawShoppingError = false;
  let moreXhrFailed = false;
  let expandingMoreFlights = false;
  /** Timings of each GetShoppingResults request, keyed by the request so answers can be matched. */
  const shoppingRequests = new Map<Request, GoogleShoppingRequestTrace>();
  const sinceStart = () => Date.now() - attemptStartedAt;
  const settleShoppingRequest = (req: Request, result: GoogleShoppingRequestTrace['result']) => {
    const entry = shoppingRequests.get(req);
    if (entry && entry.result === 'pending') {
      entry.result = result;
      entry.doneMs = sinceStart();
    }
  };
  const onRequest = (req: Request) => {
    if (!req.url().includes('GetShoppingResults')) return;
    if (shoppingRequests.size >= MAX_TRACED_SHOPPING_REQUESTS) return;
    const entry: GoogleShoppingRequestTrace = {
      sentMs: sinceStart(),
      doneMs: null,
      result: 'pending',
      beforeClick: !expandingMoreFlights,
    };
    shoppingRequests.set(req, entry);
    // allHeaders() includes headers Chromium adds after the page script, such as the browser check
    void req
      .allHeaders()
      .catch(() => req.headers())
      .then((headers) => {
        entry.details = describeShoppingRequest(req.url(), headers, req.postData());
      })
      .catch(() => null);
  };
  const onRequestFailed = (req: Request) => settleShoppingRequest(req, 'failed');

  const onResponse = (res: Response) => {
    const resUrl = res.url();
    const isShoppingRpc = resUrl.includes('GetShoppingResults');
    const isFrontendDataRpc = resUrl.includes('/_/FlightsFrontendUi/data/');
    if (!isShoppingRpc && !isFrontendDataRpc) {
      return;
    }

    // Ignore non-itinerary background RPCs (calendar price graphs, price insights, explore teasers)
    if (/GetCalendar|PriceInsights|Explore|Autocomplete|Location/i.test(resUrl)) {
      return;
    }

    const readTask = (async () => {
      try {
        const bodyText = await res.text();
        if (!bodyText || bodyText.length <= 100) {
          if (isShoppingRpc) settleShoppingRequest(res.request(), 'empty');
          return;
        }

        if (!isShoppingRpc) {
          otherDataPayloads.push(bodyText);
          return;
        }

        if (bodyText.includes('ErrorResponse')) {
          settleShoppingRequest(res.request(), 'error');
          sawShoppingError = true;
          shoppingErrorCount += 1;
          shoppingErrorSample ??= bodyText.slice(0, 300);
          return;
        }

        allShoppingPayloads.push(bodyText);

        if (!enforceBasicExclusion) {
          settleShoppingRequest(res.request(), 'ok');
          postFilterShoppingPayloads.push(bodyText);
          return;
        }

        const postData = res.request().postData();
        const inspection = inspectGoogleShoppingResponse(bodyText, postData);

        if (inspection.hasExplicitExclusion || expandingMoreFlights) {
          settleShoppingRequest(res.request(), 'ok');
          postFilterShoppingPayloads.push(bodyText);
          return;
        }
        settleShoppingRequest(res.request(), 'unfiltered');

        // Reject any GetShoppingResults payload that does not explicitly confirm
        // Basic Economy exclusion (including baseline unfiltered responses).
        sawUnfilteredShopping = true;
      } catch {
        // Ignore streaming or aborted responses
        if (isShoppingRpc) settleShoppingRequest(res.request(), 'failed');
      }
    })();

    pendingShoppingReads.add(readTask);
    readTask.finally(() => pendingShoppingReads.delete(readTask));
  };

  // A response that is still arriving after the limit is left behind, so one slow answer cannot stall the attempt
  const flushPendingShoppingReads = async () => {
    await waitForPendingWithin(pendingShoppingReads, GOOGLE_RESPONSE_READ_MAX_MS);
  };

  activePage.on('request', onRequest);
  activePage.on('requestfailed', onRequestFailed);
  activePage.on('response', onResponse);

  try {
    const navResponse = await activePage.goto(navigationUrl, {
      waitUntil: 'domcontentloaded',
      timeout: HARD_GOOGLE_SCRAPE_TIMEOUT_MS,
    });
    const httpStatus = navResponse ? navResponse.status() : null;
    const navigateMs = Date.now() - attemptStartedAt;

    await dismissGoogleConsentIfPresent(activePage);

    const resultsAppeared = await activePage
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
        { timeout: HARD_GOOGLE_SCRAPE_TIMEOUT_MS }
      )
      .catch(() => null);
    const firstResultsMs = resultsAppeared ? Date.now() - attemptStartedAt : null;

    await activePage.waitForTimeout(googleSettleDelayMs);
    await flushPendingShoppingReads();
    const cardsInitial = await countGoogleResultCards(activePage);

    let html = await activePage.content();
    let ds1Payload = extractGoogleDs1JsonFromHtml(html);
    const embeddedCount = ds1Payload
      ? parseGoogleStructuredPayload([ds1Payload], dateReq, targetDate).length
      : 0;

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
          diagnostic: [...structured, ...allShoppingPayloads],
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
        ? await isGoogleStandardEconomyActiveInDom(activePage)
        : false;

    let { structured: structuredCandidates, diagnostic: rawDiagnosticPayloads } =
      buildCandidates(postFilterShoppingPayloads, ds1Payload, initialDomStandard);

    let extracted = parseWithStats(
      structuredCandidates,
      dateReq,
      targetDate
    );
    const initialCount = extracted.length;

    if (
      enforceBasicExclusion &&
      extracted.length === 0 &&
      postFilterShoppingPayloads.length === 0
    ) {
      const filterResponsePromise = activePage
        .waitForResponse(
          (res) =>
            res.url().includes('GetShoppingResults') && res.status() === 200,
          { timeout: Math.max(googleSettleDelayMs * 2, 5000) }
        )
        .catch(() => null);
      const uiActivated =
        await ensureGoogleStandardEconomyFilterActive(activePage);
      uiFareTierActivated = uiActivated;
      if (sawUnfilteredShopping || uiActivated) {
        await filterResponsePromise;
        await flushPendingShoppingReads();
        html = await activePage.content();
        ds1Payload = extractGoogleDs1JsonFromHtml(html);
        const rebuilt = buildCandidates(
          postFilterShoppingPayloads,
          ds1Payload,
          uiActivated
        );
        structuredCandidates = rebuilt.structured;
        rawDiagnosticPayloads = rebuilt.diagnostic;
        extracted = parseWithStats(
          structuredCandidates,
          dateReq,
          targetDate
        );
        afterFareTierCount = extracted.length;
      }
    }

    const preBagAllLen = allShoppingPayloads.length;
    const preBagFilteredLen = postFilterShoppingPayloads.length;
    const capabilities = await inspectAndEnsureGoogleBaggageAndCapabilities(
      activePage,
      dateReq,
      { enforceBasicExclusion }
    );

    if (capabilities.triggeredUiBagUpdate) {
      await activePage
        .waitForResponse(
          (res) =>
            res.url().includes('GetShoppingResults') && res.status() === 200,
          { timeout: Math.max(googleSettleDelayMs * 2, 6000) }
        )
        .catch(() => null);
      await activePage.waitForTimeout(googleSettleDelayMs);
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
        extracted = parseWithStats(
          structuredCandidates,
          dateReq,
          targetDate
        );
        afterBagsCount = extracted.length;
      }
    }

    const needsSpecificFlightMatch = Boolean(
      (dateReq.legs && dateReq.legs.length >= 2) || dateReq.flightNumber
    );
    if (dateReq.maxStops === 0) {
      expandTrace.skipped = 'nonstop_only';
    } else if (extracted.length === 0 && !needsSpecificFlightMatch) {
      expandTrace.skipped = 'no_results';
    }
    if (
      dateReq.maxStops !== 0 &&
      (extracted.length > 0 || needsSpecificFlightMatch)
    ) {
      const expandStartedAt = Date.now();
      const cardsBeforeExpand = await countGoogleResultCards(activePage);
      const prevShoppingCount = allShoppingPayloads.length;
      const prevValidCount = enforceBasicExclusion
        ? postFilterShoppingPayloads.length
        : allShoppingPayloads.length;
      const expandTimeoutMs = Math.max(googleSettleDelayMs * 2, 10000);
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
      expandTrace.clickMs = sinceStart();
      onLoadingMoreFlights?.();
      try {
        const expansion = await expandGoogleMoreFlightsIfPresent(activePage);
        expandTrace.buttonsSeen = expansion.buttonsSeen;
        expandTrace.clicked = expansion.clicked;
        // The URL asks for the full list, so no button means Google already showed it
        if (!expansion.clicked && expansion.buttonsSeen === 0) {
          expandTrace.skipped = 'full_list_shown';
        }
        if (expansion.clicked) {
          const dispatchedMoreRequest = await moreRequestPromise;
          expandTrace.requestSent = Boolean(dispatchedMoreRequest);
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
          expandTrace.newPayloads = Math.max(0, postValidCount - prevValidCount);
          if (dispatchedMoreRequest && postValidCount <= prevValidCount) {
            moreXhrFailed = true;
          }
          // A click that neither asked Google for more nor showed more cards did not work
          if (
            !dispatchedMoreRequest &&
            (await countGoogleResultCards(activePage)) <= cardsBeforeExpand
          ) {
            moreXhrFailed = true;
          }
          if (allShoppingPayloads.length > prevShoppingCount) {
            const domStandardAfterExpand = enforceBasicExclusion
              ? await isGoogleStandardEconomyActiveInDom(activePage)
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
            extracted = parseWithStats(
              structuredCandidates,
              dateReq,
              targetDate
            );
          }
        }
      } finally {
        expandingMoreFlights = false;
        expandTrace.ms = Date.now() - expandStartedAt;
      }
    }

    const pageSummary = await activePage
      .evaluate(() => {
        const main = document.querySelector('div[role="main"]');
        const hasResultCards = Boolean(main?.querySelector('ul.Rk10dc > li'));
        const mainText = main ? (main as HTMLElement).innerText || '' : '';
        const moreButtonsAtEnd = Array.from(document.querySelectorAll('button')).filter(
          (btn) =>
            /more flights/i.test(`${btn.getAttribute('aria-label') ?? ''} ${btn.innerText}`) &&
            btn.getBoundingClientRect().height > 0
        ).length;
        return {
          title: document.title || '',
          hasResultCards,
          cardCount: main ? main.querySelectorAll('ul.Rk10dc > li').length : 0,
          cardsWithoutPrice: main
            ? Array.from(main.querySelectorAll('ul.Rk10dc > li')).filter(
                (li) =>
                  !/\$\d+|€\d+|£\d+|\d+\s*(USD|EUR|GBP|CAD|AUD)/i.test((li as HTMLElement).innerText || '')
              ).length
            : 0,
          moreButtonsAtEnd,
          mainTextHead: mainText.slice(0, 800),
          confirmedEmptyResults:
            Boolean(main) &&
            !hasResultCards &&
            /no\s+(?:matching\s+)?(?:flights|results)\s+found|no\s+options\s+match/i.test(
              mainText
            ),
        };
      })
      .catch(() => ({
        title: '',
        hasResultCards: false,
        cardCount: 0,
        cardsWithoutPrice: 0,
        moreButtonsAtEnd: 0,
        mainTextHead: '',
        confirmedEmptyResults: false,
      }));

    const confirmedEmptyResults = pageSummary.confirmedEmptyResults;
    const homepageBounce = isGoogleHomepageFallback(
      pageSummary.title,
      pageSummary.mainTextHead,
      pageSummary.hasResultCards
    );

    const domStandard = enforceBasicExclusion
      ? await isGoogleStandardEconomyActiveInDom(activePage)
      : false;

    const filteredCount = needsSpecificFlightMatch
      ? applyScrapeFilters(extracted, dateReq).length
      : extracted.length;

    const retryReason = googleRetryReason({
      extractedCount: extracted.length,
      confirmedEmptyResults,
      moreXhrFailed,
      sawShoppingError,
      // Nonstop-only searches never load more flights, so the page's first flights are the full list
      resultsCleared:
        sawShoppingError &&
        pageSummary.cardCount === 0 &&
        !confirmedEmptyResults &&
        dateReq.maxStops !== 0,
      needsSpecificFlightMatch,
      filteredCount,
    });

    const pageState: GooglePageState = pageSummary.hasResultCards
      ? 'results'
      : confirmedEmptyResults
        ? 'empty_notice'
        : homepageBounce
          ? 'homepage'
          : activePage.url().includes('consent.google.com')
            ? 'consent'
            : 'other';

    const trace: GoogleAttemptTrace = {
      kind: traceContext.kind,
      number: traceContext.number,
      startMs: attemptStartedAt - traceContext.searchStartedAt,
      totalMs: Date.now() - attemptStartedAt,
      freshBrowser: traceContext.freshBrowser,
      httpStatus,
      firstResultsMs,
      navigateMs,
      pageState,
      cardsInitial,
      cardsFinal: pageSummary.cardCount,
      cardsWithoutPrice: pageSummary.cardsWithoutPrice,
      moreButtonsAtEnd: pageSummary.moreButtonsAtEnd,
      payloads: {
        shopping: allShoppingPayloads.length,
        accepted: postFilterShoppingPayloads.length,
        errors: shoppingErrorCount,
        errorSample: shoppingErrorSample,
        other: otherDataPayloads.length,
        embedded: Boolean(ds1Payload),
      },
      counts: {
        embedded: embeddedCount,
        initial: initialCount,
        afterFareTier: afterFareTierCount,
        afterBags: afterBagsCount,
        final: extracted.length,
      },
      drops: lastParse.stats,
      fareTier: {
        enforced: enforceBasicExclusion,
        uiActivated: uiFareTierActivated,
        domStandard,
      },
      bagsUpdated: capabilities.triggeredUiBagUpdate,
      expand: expandTrace,
      shoppingRequests: Array.from(shoppingRequests.values()),
      retryReason,
    };

    return {
      httpStatus,
      itineraries: extracted,
      rawPayloads: rawDiagnosticPayloads,
      shouldRetry: retryReason !== null,
      confirmedEmptyResults,
      homepageBounce,
      sawShoppingError,
      unfilteredShoppingCount: Math.max(
        0,
        allShoppingPayloads.length - postFilterShoppingPayloads.length
      ),
      domStandard,
      capabilities,
      trace,
    };
  } finally {
    activePage.off('request', onRequest);
    activePage.off('requestfailed', onRequestFailed);
    activePage.off('response', onResponse);
  }
}