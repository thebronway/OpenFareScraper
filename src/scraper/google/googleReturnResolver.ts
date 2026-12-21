import type { Page } from 'playwright';
import type { ReturnFlightSlice, RouteItinerary, ScrapeRequest, ScraperSettings } from '@/types';
import { resolveReturnAirports } from '@/utils/tripAirports';
import { abortableSleep } from '../cancellation/scrapeAbort';
import { applyScrapeFilters } from '../itineraryFilter';
import { inspectForGoogleUpstreamBlock } from '../rateLimiter';
import { randomBetween } from '../scrapeHelpers';
import { parseGoogleItinerariesFromDom } from './googleDomParser';
import { isGoogleStandardEconomyActiveInDom } from './googleFareTierGuard';
import { runGoogleNavigationAttempt } from './googleNavigationAttempt';
import type { GoogleAttemptTrace } from './googleScrapeTrace';
import { buildGoogleFlightsUrl, type SelectedGoogleLegInput } from './googleUrlBuilder';

function buildSelectedGoogleOutboundLegs(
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

export interface GoogleReturnResolutionResult {
  itineraries: RouteItinerary[];
  rawPayloads: string[];
  navigationsRun: number;
  jitterMs: number;
  blocked: boolean;
  blockReason: string | null;
  retryAfter: string | null;
  /** Trace of each return-flight page load. */
  attemptTraces: GoogleAttemptTrace[];
}

/**
 * Step 2 Returning Flights Resolution for Google Flights round-trips using direct
 * `tfs` field 4 `SelectedLeg` encoding (zero DOM clicking).
 */
export async function resolveGoogleReturnSlices(params: {
  page: Page;
  req: ScrapeRequest;
  dateReq: ScrapeRequest;
  targetDate: string;
  returnDate: string;
  outboundItineraries: RouteItinerary[];
  requireBasicExclusion: boolean;
  settings: Pick<
    ScraperSettings,
    'googleMinJitterMs' | 'googleMaxJitterMs' | 'googleSettleDelayMs'
  >;
  /** On cancel, stops before the next return search and returns what it has so far. */
  signal?: AbortSignal;
  onWait?: (waitMs: number) => void;
  /** Called when a return-flight search starts, after its wait. */
  onSearchStart?: () => void;
  /** When the whole search started, for attempt timings in the trace. */
  searchStartedAt: number;
}): Promise<GoogleReturnResolutionResult> {
  const {
    page,
    req,
    dateReq,
    targetDate,
    returnDate,
    outboundItineraries,
    requireBasicExclusion,
    settings,
    signal,
    onWait,
    onSearchStart,
    searchStartedAt,
  } = params;
  const attemptTraces: GoogleAttemptTrace[] = [];

  const { returnOrigin, returnDestination } = resolveReturnAirports(req);
  const hasReturnSpecificFilter = Boolean(
    req.returnAirline ||
      req.returnFlightNumber ||
      (req.returnLegs && req.returnLegs.length > 0)
  );

  const outboundOnlyReq: ScrapeRequest = {
    ...dateReq,
    returnAirline: undefined,
    returnFlightNumber: undefined,
    returnLegs: undefined,
  };
  const matchingOutbounds = applyScrapeFilters(
    outboundItineraries,
    outboundOnlyReq
  );
  const maxOutboundsToResolve = hasReturnSpecificFilter ? 3 : 1;
  const candidatesToResolve = matchingOutbounds.slice(0, maxOutboundsToResolve);

  const pairedForDate: RouteItinerary[] = [];
  const rawPayloads: string[] = [];
  let navigationsRun = 0;
  let jitterMs = 0;

  for (const outboundCandidate of candidatesToResolve) {
    if (signal?.aborted) break;
    const selectedLegs = buildSelectedGoogleOutboundLegs(
      outboundCandidate,
      targetDate
    );
    if (selectedLegs.length === 0) continue;

    const step2WaitMs = randomBetween(
      Math.min(1500, settings.googleMinJitterMs),
      Math.min(3000, settings.googleMaxJitterMs)
    );
    jitterMs += step2WaitMs;
    onWait?.(step2WaitMs);
    try {
      await abortableSleep(step2WaitMs, signal);
    } catch {
      break;
    }
    onSearchStart?.();

    const returnParseReq: ScrapeRequest = {
      origin: returnOrigin,
      destination: returnDestination,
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

    navigationsRun += 1;
    const step2Attempt = await runGoogleNavigationAttempt({
      activePage: page,
      navigationUrl: step2Url,
      enforceBasicExclusion: requireBasicExclusion,
      dateReq: returnParseReq,
      targetDate: returnDate,
      googleSettleDelayMs: settings.googleSettleDelayMs,
      traceContext: {
        kind: 'return',
        number: navigationsRun,
        searchStartedAt,
        freshBrowser: false,
      },
    });
    attemptTraces.push(step2Attempt.trace);
    rawPayloads.push(...step2Attempt.rawPayloads);

    let returnOptions = step2Attempt.itineraries;
    if (returnOptions.length === 0) {
      const domAllowed =
        !requireBasicExclusion ||
        step2Attempt.domStandard ||
        (await isGoogleStandardEconomyActiveInDom(page));
      if (domAllowed) {
        returnOptions = await parseGoogleItinerariesFromDom(
          page,
          returnParseReq,
          returnDate
        );
      }
    }

    const step2Block = await inspectForGoogleUpstreamBlock(
      page,
      step2Attempt.httpStatus,
      returnOptions.length > 0
    );
    if (step2Block.blocked) {
      return {
        itineraries: [],
        rawPayloads,
        navigationsRun,
        jitterMs,
        blocked: true,
        blockReason: step2Block.reason,
        retryAfter: step2Block.retryAfter,
        attemptTraces,
      };
    }

    const filteredReturns = applyScrapeFilters(returnOptions, returnParseReq);
    for (const retOpt of filteredReturns) {
      pairedForDate.push({
        ...outboundCandidate,
        price: retOpt.price,
        totalPrice: retOpt.totalPrice,
        returnSlice: toReturnFlightSlice(retOpt),
      });
    }
  }

  let resolvedItineraries = outboundItineraries;
  if (hasReturnSpecificFilter) {
    resolvedItineraries = pairedForDate;
  } else if (pairedForDate.length > 0 && candidatesToResolve.length > 0) {
    const resolvedOutKey = [
      candidatesToResolve[0].airline,
      candidatesToResolve[0].flightNumber,
      candidatesToResolve[0].departureTime,
    ].join('|');
    const remainingOutbounds = outboundItineraries.filter(
      (it) =>
        [it.airline, it.flightNumber, it.departureTime].join('|') !==
        resolvedOutKey
    );
    resolvedItineraries = [...pairedForDate, ...remainingOutbounds];
  }

  return {
    itineraries: resolvedItineraries,
    rawPayloads,
    navigationsRun,
    jitterMs,
    blocked: false,
    blockReason: null,
    retryAfter: null,
    attemptTraces,
  };
}