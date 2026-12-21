import type { RouteItinerary } from '@/types';
import type { ItineraryRejectReason } from '../itineraryValidator';

/**
 * Counts of what happened to each flight read from Google's data in one parse, with a few
 * examples of each kind of drop, so the Search Trace can explain missing flights.
 */

/** A flight entry the parser could not use because a field it needs was missing. */
export type GoogleParseSkipReason = 'no_airports' | 'no_legs' | 'no_price' | 'no_departure_date';

export const MAX_DROP_SAMPLES_PER_REASON = 3;

export interface GoogleDropSample {
  stage: 'skipped' | 'duplicate' | 'rejected';
  reason: string;
  airline: string | null;
  flightNumber: string | null;
  origin: string | null;
  destination: string | null;
  departureTime: string | null;
  arrivalTime: string | null;
  /** The price Google showed for the whole group (`totalPrice`), or null when it gave none. */
  price: number | null;
  stops: number | null;
  /** Each leg as "airline flight origin→destination departure → arrival". Absent when the parser skipped the flight. */
  legs?: string[];
}

export type GoogleDropSampleFields = Omit<GoogleDropSample, 'stage' | 'reason'>;

export interface GoogleParseStats {
  /** Flight entries found in Google's data, before any check. */
  read: number;
  skipped: Partial<Record<GoogleParseSkipReason, number>>;
  /**
   * Flights removed as duplicates. `samePayload` ones were listed twice in one response;
   * `otherPayload` ones repeat a flight from another response, such as the page's own data.
   */
  duplicates: { samePayload: number; otherPayload: number };
  rejected: Partial<Record<ItineraryRejectReason, number>>;
  kept: number;
  samples: GoogleDropSample[];
}

export function createGoogleParseStats(): GoogleParseStats {
  return {
    read: 0,
    skipped: {},
    duplicates: { samePayload: 0, otherPayload: 0 },
    rejected: {},
    kept: 0,
    samples: [],
  };
}

function addSample(
  stats: GoogleParseStats,
  stage: GoogleDropSample['stage'],
  reason: string,
  fields: GoogleDropSampleFields
): void {
  const sameReason = stats.samples.filter((s) => s.stage === stage && s.reason === reason).length;
  if (sameReason < MAX_DROP_SAMPLES_PER_REASON) {
    stats.samples.push({ stage, reason, ...fields });
  }
}

export function recordGoogleSkip(
  stats: GoogleParseStats,
  reason: GoogleParseSkipReason,
  fields: GoogleDropSampleFields
): void {
  stats.read += 1;
  stats.skipped[reason] = (stats.skipped[reason] ?? 0) + 1;
  addSample(stats, 'skipped', reason, fields);
}

export function recordGoogleDuplicate(
  stats: GoogleParseStats,
  samePayload: boolean,
  item: RouteItinerary
): void {
  if (samePayload) {
    stats.duplicates.samePayload += 1;
    addSample(stats, 'duplicate', 'same_payload', sampleFromItinerary(item));
  } else {
    // Repeats across responses are expected (the page data overlaps the first response), so no examples
    stats.duplicates.otherPayload += 1;
  }
}

export function recordGoogleRejection(
  stats: GoogleParseStats,
  reason: ItineraryRejectReason,
  item: RouteItinerary
): void {
  stats.rejected[reason] = (stats.rejected[reason] ?? 0) + 1;
  addSample(stats, 'rejected', reason, sampleFromItinerary(item));
}

export function sampleFromItinerary(item: RouteItinerary): GoogleDropSampleFields {
  return {
    airline: item.airline,
    flightNumber: item.flightNumber,
    origin: item.origin,
    destination: item.destination,
    departureTime: item.departureTime,
    arrivalTime: item.arrivalTime,
    price: item.totalPrice,
    stops: item.stops,
    ...(item.legs
      ? {
          legs: item.legs.map(
            (l) => `${l.airline} ${l.flightNumber} ${l.origin}→${l.destination} ${l.departureTime} → ${l.arrivalTime}`
          ),
        }
      : {}),
  };
}
