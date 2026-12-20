import type { ReturnFlightSlice, RouteItinerary, ScrapeRequest } from '@/types';
import { isValidOperatingCarrierCode } from '@/utils/airline';
import { resolveReturnAirports } from '@/utils/tripAirports';

const AIRPORT_CODE_REGEX = /^[A-Z]{3}$/;
const FLIGHT_DESIGNATOR_REGEX = /^\d+[A-Z]?$/;
const TIMESTAMP_REGEX =
  /^\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}(?:\s*(?:AM|PM))?$/i;

function normalizeAirportSet(input: string | string[]): Set<string> {
  const list = Array.isArray(input) ? input : [input];
  const codes = new Set<string>();
  for (const entry of list) {
    const upper = entry.trim().toUpperCase();
    if (AIRPORT_CODE_REGEX.test(upper)) {
      codes.add(upper);
    }
  }
  return codes;
}

function normalizeRequestedDateSet(req: ScrapeRequest): Set<string> {
  const rawList =
    Array.isArray(req.departureDates) && req.departureDates.length > 0
      ? req.departureDates
      : [req.departureDate];
  const dates = new Set<string>();
  for (const d of rawList) {
    const trimmed = d.trim();
    if (trimmed) dates.add(trimmed);
  }
  return dates;
}

export function isValidItinerary(
  item: RouteItinerary,
  req: ScrapeRequest
): boolean {
  if (!Number.isFinite(item.price) || item.price <= 0) {
    return false;
  }

  if (!isValidOperatingCarrierCode(item.airline)) {
    return false;
  }

  const allowedOrigins = normalizeAirportSet(req.origin);
  const allowedDestinations = normalizeAirportSet(req.destination);

  if (
    !allowedOrigins.has(item.origin) ||
    !allowedDestinations.has(item.destination)
  ) {
    return false;
  }

  const allowedDates = normalizeRequestedDateSet(req);
  const depTrimmed = item.departureTime.trim();
  const matchesRequestedDate = Array.from(allowedDates).some((d) =>
    depTrimmed.startsWith(`${d} `)
  );
  if (!matchesRequestedDate) {
    return false;
  }

  if (
    !TIMESTAMP_REGEX.test(item.departureTime.trim()) ||
    !TIMESTAMP_REGEX.test(item.arrivalTime.trim())
  ) {
    return false;
  }

  if (!isValidSliceStructure(item)) {
    return false;
  }

  if (item.returnSlice !== undefined) {
    const expectedReturnDate = req.returnDate?.trim();
    if (!expectedReturnDate) {
      return false;
    }

    const ret = item.returnSlice;
    if (!isValidOperatingCarrierCode(ret.airline)) {
      return false;
    }
    const { returnOrigin, returnDestination } = resolveReturnAirports(req);
    if (
      !normalizeAirportSet(returnOrigin).has(ret.origin) ||
      !normalizeAirportSet(returnDestination).has(ret.destination)
    ) {
      return false;
    }
    if (!ret.departureTime.trim().startsWith(`${expectedReturnDate} `)) {
      return false;
    }
    if (
      !TIMESTAMP_REGEX.test(ret.departureTime.trim()) ||
      !TIMESTAMP_REGEX.test(ret.arrivalTime.trim())
    ) {
      return false;
    }
    if (!isValidSliceStructure(ret)) {
      return false;
    }
  }

  return true;
}

function isValidSliceStructure(
  slice: Pick<
    ReturnFlightSlice,
    'origin' | 'destination' | 'departureTime' | 'arrivalTime' | 'durationMinutes' | 'legs'
  >
): boolean {
  if (slice.legs !== undefined) {
    if (!Array.isArray(slice.legs) || slice.legs.length === 0) {
      return false;
    }

    for (const leg of slice.legs) {
      if (
        !AIRPORT_CODE_REGEX.test(leg.origin) ||
        !AIRPORT_CODE_REGEX.test(leg.destination) ||
        !isValidOperatingCarrierCode(leg.airline) ||
        !FLIGHT_DESIGNATOR_REGEX.test(leg.flightNumber.trim())
      ) {
        return false;
      }
    }

    for (let i = 0; i < slice.legs.length - 1; i++) {
      if (slice.legs[i].destination !== slice.legs[i + 1].origin) {
        return false;
      }
    }

    const firstLeg = slice.legs[0];
    const lastLeg = slice.legs[slice.legs.length - 1];
    if (
      firstLeg.origin !== slice.origin ||
      lastLeg.destination !== slice.destination
    ) {
      return false;
    }

    return true;
  }

  if (slice.durationMinutes <= 0) {
    return false;
  }

  const depClock = slice.departureTime.trim().split(/\s+/)[1] ?? '';
  const arrClock = slice.arrivalTime.trim().split(/\s+/)[1] ?? '';
  if (depClock === '00:00' && arrClock === '00:00') {
    return false;
  }

  return true;
}

export function filterValidItineraries(
  itineraries: RouteItinerary[],
  req: ScrapeRequest
): RouteItinerary[] {
  return itineraries.filter((item) => isValidItinerary(item, req));
}