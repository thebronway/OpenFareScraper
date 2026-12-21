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

/** Why a flight failed the validity check. Return-flight reasons start with `return_`. */
export type ItineraryRejectReason =
  | 'price'
  | 'airline'
  | 'airport'
  | 'date'
  | 'time_format'
  | 'no_return_date'
  | SliceRejectReason
  | `return_${SliceRejectReason}`
  | 'return_airline'
  | 'return_airport'
  | 'return_date'
  | 'return_time_format';

type SliceRejectReason =
  | 'no_legs'
  | 'leg_airport'
  | 'leg_airline'
  | 'leg_flight_number'
  | 'leg_chain'
  | 'leg_endpoints'
  | 'no_duration'
  | 'no_times';

function parseTimestampMs(timestamp: string): number | null {
  const match = timestamp.trim().match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const [, y, mo, d, h, mi] = match.map(Number);
  return Date.UTC(y, mo - 1, d, h, mi);
}

export function isValidItinerary(
  item: RouteItinerary,
  req: ScrapeRequest
): boolean {
  return getItineraryRejectReason(item, req) === null;
}

/** The first check a flight fails, or null when it is valid. */
export function getItineraryRejectReason(
  item: RouteItinerary,
  req: ScrapeRequest
): ItineraryRejectReason | null {
  if (!Number.isFinite(item.price) || item.price <= 0) {
    return 'price';
  }

  if (!isValidOperatingCarrierCode(item.airline)) {
    return 'airline';
  }

  const allowedOrigins = normalizeAirportSet(req.origin);
  const allowedDestinations = normalizeAirportSet(req.destination);

  if (
    !allowedOrigins.has(item.origin) ||
    !allowedDestinations.has(item.destination)
  ) {
    return 'airport';
  }

  const allowedDates = normalizeRequestedDateSet(req);
  const depTrimmed = item.departureTime.trim();
  const matchesRequestedDate = Array.from(allowedDates).some((d) =>
    depTrimmed.startsWith(`${d} `)
  );
  if (!matchesRequestedDate) {
    return 'date';
  }

  if (
    !TIMESTAMP_REGEX.test(item.departureTime.trim()) ||
    !TIMESTAMP_REGEX.test(item.arrivalTime.trim())
  ) {
    return 'time_format';
  }

  const sliceReason = getSliceRejectReason(item);
  if (sliceReason) {
    return sliceReason;
  }

  if (item.returnSlice !== undefined) {
    const expectedReturnDate = req.returnDate?.trim();
    if (!expectedReturnDate) {
      return 'no_return_date';
    }

    const ret = item.returnSlice;
    if (!isValidOperatingCarrierCode(ret.airline)) {
      return 'return_airline';
    }
    const { returnOrigin, returnDestination } = resolveReturnAirports(req);
    if (
      !normalizeAirportSet(returnOrigin).has(ret.origin) ||
      !normalizeAirportSet(returnDestination).has(ret.destination)
    ) {
      return 'return_airport';
    }
    if (!ret.departureTime.trim().startsWith(`${expectedReturnDate} `)) {
      return 'return_date';
    }
    if (
      !TIMESTAMP_REGEX.test(ret.departureTime.trim()) ||
      !TIMESTAMP_REGEX.test(ret.arrivalTime.trim())
    ) {
      return 'return_time_format';
    }
    const returnSliceReason = getSliceRejectReason(ret);
    if (returnSliceReason) {
      return `return_${returnSliceReason}`;
    }
  }

  return null;
}

function getSliceRejectReason(
  slice: Pick<
    ReturnFlightSlice,
    'origin' | 'destination' | 'departureTime' | 'arrivalTime' | 'durationMinutes' | 'legs'
  >
): SliceRejectReason | null {
  if (slice.legs !== undefined) {
    if (!Array.isArray(slice.legs) || slice.legs.length === 0) {
      return 'no_legs';
    }

    for (const leg of slice.legs) {
      if (!AIRPORT_CODE_REGEX.test(leg.origin) || !AIRPORT_CODE_REGEX.test(leg.destination)) {
        return 'leg_airport';
      }
      if (!isValidOperatingCarrierCode(leg.airline)) {
        return 'leg_airline';
      }
      if (!FLIGHT_DESIGNATOR_REGEX.test(leg.flightNumber.trim())) {
        return 'leg_flight_number';
      }
    }

    // A connection may change airports (land at LGA, leave from EWR), but the next leg must leave after landing
    for (let i = 0; i < slice.legs.length - 1; i++) {
      if (slice.legs[i].destination !== slice.legs[i + 1].origin) {
        const landed = parseTimestampMs(slice.legs[i].arrivalTime);
        const leaves = parseTimestampMs(slice.legs[i + 1].departureTime);
        if (landed === null || leaves === null || leaves < landed) {
          return 'leg_chain';
        }
      }
    }

    const firstLeg = slice.legs[0];
    const lastLeg = slice.legs[slice.legs.length - 1];
    if (
      firstLeg.origin !== slice.origin ||
      lastLeg.destination !== slice.destination
    ) {
      return 'leg_endpoints';
    }

    return null;
  }

  if (slice.durationMinutes <= 0) {
    return 'no_duration';
  }

  const depClock = slice.departureTime.trim().split(/\s+/)[1] ?? '';
  const arrClock = slice.arrivalTime.trim().split(/\s+/)[1] ?? '';
  if (depClock === '00:00' && arrClock === '00:00') {
    return 'no_times';
  }

  return null;
}

export function filterValidItineraries(
  itineraries: RouteItinerary[],
  req: ScrapeRequest
): RouteItinerary[] {
  return itineraries.filter((item) => isValidItinerary(item, req));
}