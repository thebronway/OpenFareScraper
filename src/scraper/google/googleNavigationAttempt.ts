import type { Page, Response } from 'playwright';
import type { GoogleBaggageCapabilities, RouteItinerary, ScrapeRequest } from '@/types';
import { applyScrapeFilters } from '../itineraryFilter';
import { inspectAndEnsureGoogleBaggageAndCapabilities } from './googleBaggageGuard';
import { extractGoogleDs1JsonFromHtml, parseGoogleStructuredPayload } from './googleDs1Parser';
import { ensureGoogleStandardEconomyFilterActive, isGoogleStandardEconomyActiveInDom } from './googleFareTierGuard';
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

export function shouldRetryGoogleNavigationAttempt(params: {
  extractedCount: number;
  confirmedEmptyResults: boolean;
  moreXhrFailed: boolean;
  sawShoppingError: boolean;
  needsSpecificFlightMatch: boolean;
  filteredCount: number;
}): boolean {
  const missingSpecificTarget =
    params.needsSpecificFlightMatch &&
    params.filteredCount === 0 &&
    (params.moreXhrFailed || params.sawShoppingError);

  return (
    (params.extractedCount === 0 && !params.confirmedEmptyResults) ||
    params.moreXhrFailed ||
    missingSpecificTarget
  );
}

export function getMaxGoogleNavigationAttempts(homepageBounce: boolean): number {
  return homepageBounce ? 2 : 3;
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
): Promise<boolean> {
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

export async function runGoogleNavigationAttempt(params: {
  activePage: Page;
  navigationUrl: string;
  enforceBasicExclusion: boolean;
  dateReq: ScrapeRequest;
  targetDate: string;
  googleSettleDelayMs: number;
}): Promise<GoogleNavigationAttemptResult> {
  const {
    activePage,
    navigationUrl,
    enforceBasicExclusion,
    dateReq,
    targetDate,
    googleSettleDelayMs,
  } = params;

  const postFilterShoppingPayloads: string[] = [];
  const allShoppingPayloads: string[] = [];
  const otherDataPayloads: string[] = [];
  const pendingShoppingReads = new Set<Promise<void>>();
  let sawUnfilteredShopping = false;
  let sawShoppingError = false;
  let moreXhrFailed = false;
  let expandingMoreFlights = false;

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
        const inspection = inspectGoogleShoppingResponse(bodyText, postData);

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
      timeout: HARD_GOOGLE_SCRAPE_TIMEOUT_MS,
    });
    const httpStatus = navResponse ? navResponse.status() : null;

    await dismissGoogleConsentIfPresent(activePage);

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
        { timeout: HARD_GOOGLE_SCRAPE_TIMEOUT_MS }
      )
      .catch(() => null);

    await activePage.waitForTimeout(googleSettleDelayMs);
    await flushPendingShoppingReads();

    let html = await activePage.content();
    let ds1Payload = extractGoogleDs1JsonFromHtml(html);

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

    let extracted = parseGoogleStructuredPayload(
      structuredCandidates,
      dateReq,
      targetDate
    );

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
        extracted = parseGoogleStructuredPayload(
          structuredCandidates,
          dateReq,
          targetDate
        );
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
        extracted = parseGoogleStructuredPayload(
          structuredCandidates,
          dateReq,
          targetDate
        );
      }
    }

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
      try {
        const expanded = await expandGoogleMoreFlightsIfPresent(activePage);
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
            extracted = parseGoogleStructuredPayload(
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

    const pageSummary = await activePage
      .evaluate(() => {
        const main = document.querySelector('div[role="main"]');
        const hasResultCards = Boolean(main?.querySelector('ul.Rk10dc > li'));
        const mainText = main ? (main as HTMLElement).innerText || '' : '';
        return {
          title: document.title || '',
          hasResultCards,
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

    const shouldRetry = shouldRetryGoogleNavigationAttempt({
      extractedCount: extracted.length,
      confirmedEmptyResults,
      moreXhrFailed,
      sawShoppingError,
      needsSpecificFlightMatch,
      filteredCount,
    });

    return {
      httpStatus,
      itineraries: extracted,
      rawPayloads: rawDiagnosticPayloads,
      shouldRetry,
      confirmedEmptyResults,
      homepageBounce,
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
}