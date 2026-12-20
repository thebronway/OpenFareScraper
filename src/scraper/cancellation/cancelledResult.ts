import { logsDb } from '@/db/logs';
import { isMigrationFailed } from '@/db/migration/state';
import type { RouteItinerary, ScrapeExecutionResult, ScrapeRequest, ScraperProvider } from '@/types';
import { formatRouteLabel } from '@/utils/tripAirports';
import { formatFlightLogLabel, resolveRequestedDates, truncateRawPayload } from '../scrapeHelpers';

/** Non-standard "Client Closed Request" code, used for cancelled searches in logs and results. */
export const CANCELLED_STATUS_CODE = 499;

export interface CancelledResultInput {
  req: ScrapeRequest;
  apiKeyId: number | null;
  provider: ScraperProvider;
  startedAt: number;
  pageLoads: number;
  jitterMs?: number;
  rawPayloads?: string[];
  itineraries?: RouteItinerary[];
  /** False when an engine already logged its own row for this search. */
  writeLog?: boolean;
}

export function describeCancellation(pageLoads: number): string {
  if (pageLoads <= 0) {
    return 'Search cancelled before it loaded any pages.';
  }
  return `Search cancelled after ${pageLoads} page load${pageLoads === 1 ? '' : 's'}.`;
}

export function buildCancelledResult(input: CancelledResultInput): ScrapeExecutionResult {
  const { req, apiKeyId, provider, startedAt, pageLoads } = input;
  const durationMs = Math.max(0, Date.now() - startedAt);
  const returnDate = req.returnDate?.trim() || null;
  const requestedDates = resolveRequestedDates(req);
  const passengers = Math.max(1, Math.min(9, Math.round(req.passengers ?? 1)));
  const carryOnBags = Math.max(0, Math.min(1, Math.round(req.carryOnBags ?? 0)));
  const checkedBags = Math.max(0, Math.min(2, Math.round(req.checkedBags ?? 0)));
  const itineraries = input.itineraries ?? [];
  const errorMessage = describeCancellation(pageLoads);

  if (input.writeLog !== false && !isMigrationFailed()) {
    logsDb.insert({
      apiKeyId,
      provider,
      route: formatRouteLabel(req),
      flightNumber: formatFlightLogLabel(req),
      departureDate: requestedDates.join(','),
      returnDate,
      cabinClass: req.cabinClass,
      fareTier: req.fareTier,
      passengers,
      carryOnBags,
      checkedBags,
      status: 'Cancelled',
      statusCode: CANCELLED_STATUS_CODE,
      itineraryCount: 0,
      lowestPrice: null,
      currency: req.currency,
      errorMessage,
      durationMs,
      pageLoads,
      queriedAt: new Date().toISOString(),
    });
  }

  return {
    httpStatus: CANCELLED_STATUS_CODE,
    response: {
      status: 'Cancelled',
      price: null,
      totalPrice: null,
      currency: req.currency,
      leadingAirline: null,
      leadingFlightNumber: null,
      itineraries,
      errorMessage,
      meta: {
        durationMs,
        retryAfter: null,
        rawPayload:
          req.includeRaw && input.rawPayloads
            ? truncateRawPayload(input.rawPayloads)
            : null,
        tripType: returnDate ? 'round_trip' : 'one_way',
        provider,
        failbackUsed: false,
        failbackReasons: [],
        degradedFilters: [],
        warnings: [],
        jitterMs: input.jitterMs ?? 0,
        navigationsRun: pageLoads,
        passengers,
        carryOnBags,
        checkedBags,
        requestedDates,
        returnDate,
      },
    },
  };
}
