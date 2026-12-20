import type { ScrapeRequest } from '@/types';
import { formatLocationDisplay } from './coLocations';

type TripAirportFields = Pick<
  ScrapeRequest,
  'origin' | 'destination' | 'returnDate' | 'returnOrigin' | 'returnDestination'
>;

function toAirportSet(input: string | string[]): Set<string> {
  const list = Array.isArray(input) ? input : [input];
  return new Set(list.map((code) => code.trim().toUpperCase()).filter(Boolean));
}

function hasSameAirports(a: string | string[], b: string | string[]): boolean {
  const setA = toAirportSet(a);
  const setB = toAirportSet(b);
  return setA.size === setB.size && Array.from(setA).every((code) => setB.has(code));
}

/** Return-flight airports, defaulting to the reverse of the outbound flight. */
export function resolveReturnAirports(req: TripAirportFields): {
  returnOrigin: string | string[];
  returnDestination: string | string[];
} {
  return {
    returnOrigin: req.returnOrigin ?? req.destination,
    returnDestination: req.returnDestination ?? req.origin,
  };
}

/** True when the return flight is not simply the reverse of the outbound flight. */
export function hasDifferentReturnAirports(req: TripAirportFields): boolean {
  if (!req.returnDate?.trim()) return false;
  const { returnOrigin, returnDestination } = resolveReturnAirports(req);
  return (
    !hasSameAirports(returnOrigin, req.destination) ||
    !hasSameAirports(returnDestination, req.origin)
  );
}

/** Route label stored in the scrape log, e.g. "LHR <-> FLR" or "LHR -> FLR / FLR -> LCY". */
export function formatRouteLabel(req: TripAirportFields): string {
  const origin = formatLocationDisplay(req.origin);
  const destination = formatLocationDisplay(req.destination);
  if (!req.returnDate?.trim()) return `${origin} -> ${destination}`;
  if (!hasDifferentReturnAirports(req)) return `${origin} <-> ${destination}`;

  const { returnOrigin, returnDestination } = resolveReturnAirports(req);
  return `${origin} -> ${destination} / ${formatLocationDisplay(returnOrigin)} -> ${formatLocationDisplay(returnDestination)}`;
}
