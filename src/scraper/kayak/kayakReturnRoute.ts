import type { ScrapeLegInput, ScrapeRequest, ScrapeWarning } from '@/types';
import { hasDifferentReturnAirports, resolveReturnAirports } from '@/utils/tripAirports';

const MAX_AIRPORTS_PER_SIDE = 8;
const EMBEDDED_CARRIER_REGEX = /^(?=[A-Z0-9]*[A-Z])([A-Z0-9]{2})\d+[A-Z]?$/;

export interface KayakCombinedRoundTrip {
  origins: string[];
  destinations: string[];
  /** Set when one airline is requested both ways and can be filtered for. */
  airline: string | null;
}

function mergeAirports(...inputs: Array<string | string[]>): string[] {
  return Array.from(
    new Set(inputs.flat().map((code) => code.trim().toUpperCase()).filter(Boolean))
  );
}

/** Carriers named for one direction, or null when any flight's carrier is unknown. */
function resolveNamedCarriers(
  airline?: string,
  flightNumber?: string,
  legs?: ScrapeLegInput[]
): string[] | null {
  if (legs && legs.length > 0) {
    return legs.flatMap((leg) =>
      leg.bookingAirline ? [leg.airline, leg.bookingAirline] : [leg.airline]
    );
  }

  const tokens = (flightNumber ?? '').split(',').map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) return airline ? [airline] : null;

  const carriers: string[] = [];
  for (const [index, token] of tokens.entries()) {
    const carrier =
      token.match(EMBEDDED_CARRIER_REGEX)?.[1] ?? (index === 0 ? airline : undefined);
    if (!carrier) return null;
    carriers.push(carrier);
  }
  return carriers;
}

function resolveSingleAirline(req: ScrapeRequest): string | null {
  if (req.includedAirlines?.length === 1) return req.includedAirlines[0];

  const outbound = resolveNamedCarriers(req.airline, req.flightNumber, req.legs);
  const inbound = resolveNamedCarriers(
    req.returnAirline,
    req.returnFlightNumber,
    req.returnLegs
  );
  if (!outbound || !inbound) return null;

  const carriers = new Set([...outbound, ...inbound]);
  return carriers.size === 1 ? outbound[0] : null;
}

function hasRequestedBags(req: ScrapeRequest): boolean {
  return (req.carryOnBags ?? 0) > 0 || (req.checkedBags ?? 0) > 0;
}

/**
 * KAYAK omits some airlines' own fares from multi-city searches but lists them on a round trip
 * that covers the airports of both directions. Multi-city searches also ignore bags. Results of the
 * round trip mix every airport combination and the list is limited, so it is used only
 * when one airline is requested both ways or a bag is requested. Returns null when the multi-city
 * search should be used instead.
 */
export function resolveKayakCombinedRoundTrip(
  req: ScrapeRequest
): KayakCombinedRoundTrip | null {
  if (!hasDifferentReturnAirports(req)) return null;

  const airline = resolveSingleAirline(req);
  if (!airline && !hasRequestedBags(req)) return null;

  const { returnOrigin, returnDestination } = resolveReturnAirports(req);
  const origins = mergeAirports(req.origin, returnDestination);
  const destinations = mergeAirports(req.destination, returnOrigin);
  if (
    origins.length > MAX_AIRPORTS_PER_SIDE ||
    destinations.length > MAX_AIRPORTS_PER_SIDE
  ) {
    return null;
  }

  return { origins, destinations, airline };
}

/** True when KAYAK is searched as a multi-city trip instead of a round trip. */
export function isKayakMultiCitySearch(req: ScrapeRequest): boolean {
  return hasDifferentReturnAirports(req) && !resolveKayakCombinedRoundTrip(req);
}

export function resolveKayakWarnings(req: ScrapeRequest): ScrapeWarning[] {
  if (isKayakMultiCitySearch(req)) return ['airline_prices_may_be_missing'];
  return resolveKayakCombinedRoundTrip(req) ? ['matching_trips_may_be_missing'] : [];
}
