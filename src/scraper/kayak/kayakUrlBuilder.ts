import type { CabinClass, ScrapeRequest } from '@/types';
import { hasDifferentReturnAirports, resolveReturnAirports } from '@/utils/tripAirports';
import { resolveKayakCombinedRoundTrip } from './kayakReturnRoute';

export interface KayakDatePlan {
  dateSegment: string;
  targetDates: string[];
  strategy: string;
}

export interface BuildKayakUrlOptions {
  dateSegmentOverride?: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function parseIsoDateUtcMs(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const baseMs = parseIsoDateUtcMs(isoDate);
  const dt = new Date(baseMs + days * 86_400_000);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function diffCalendarDays(startIso: string, endIso: string): number {
  return Math.round(
    (parseIsoDateUtcMs(endIso) - parseIsoDateUtcMs(startIso)) / 86_400_000
  );
}

function normalizeAirportCodes(input: string | string[]): string[] {
  const rawList = Array.isArray(input) ? input : [input];
  const unique: string[] = [];
  for (const item of rawList) {
    const code = item.trim().toUpperCase();
    if (code && !unique.includes(code)) {
      unique.push(code);
    }
  }
  return unique;
}

export function mapKayakCabinSegment(cabin: CabinClass): string {
  switch (cabin) {
    case 'premium_economy':
      return 'premium';
    case 'business':
      return 'business';
    case 'first':
      return 'first';
    case 'economy':
    default:
      return 'economy';
  }
}

/**
 * Maps a validated 1–7 date set within a maximum 7-calendar-day (±3 day) span
 * (`diff <= 6`) into a single KAYAK navigation plan:
 * - 1-day span (diff = 0): exact date
 * - 2-day span (diff = 1): `${start}-flexible-1day-after`
 * - 3-day span (diff = 2): `${start+1}-flexible-1day` (symmetric)
 * - 4-day span (diff = 3): `${start}-flexible-3days-after`
 * - 5-day span (diff = 4): `${start+2}-flexible-2days` (symmetric)
 * - 6-day span (diff = 5): `${start+2}-flexible-3days` (symmetric)
 * - 7-day span (diff = 6): `${start+3}-flexible-3days` (symmetric)
 */
export function buildKayakDatePlans(departureDates: string[]): KayakDatePlan[] {
  const sorted = Array.from(
    new Set(departureDates.map((d) => d.trim()).filter(Boolean))
  ).sort();

  if (sorted.length === 0) {
    return [];
  }

  const start = sorted[0];
  const end = sorted[sorted.length - 1];
  const diff = diffCalendarDays(start, end);

  if (diff > 6) {
    throw new Error(
      `KAYAK flexible date windows support at most a 7-calendar-day (±3 day) span (got ${diff + 1} days from ${start} to ${end}).`
    );
  }

  if (diff === 0) {
    return [
      {
        dateSegment: start,
        targetDates: sorted,
        strategy: 'exact',
      },
    ];
  }

  if (diff === 1) {
    return [
      {
        dateSegment: `${start}-flexible-1day-after`,
        targetDates: sorted,
        strategy: 'flexible-1day-after',
      },
    ];
  }

  if (diff === 3) {
    return [
      {
        dateSegment: `${start}-flexible-3days-after`,
        targetDates: sorted,
        strategy: 'flexible-3days-after',
      },
    ];
  }

  const midpointOffset = Math.floor(diff / 2);
  const radius = Math.ceil(diff / 2);
  const midpointDate = addDaysToIsoDate(start, midpointOffset);
  const suffix = radius === 1 ? '1day' : `${radius}days`;
  return [
    {
      dateSegment: `${midpointDate}-flexible-${suffix}`,
      targetDates: sorted,
      strategy: `flexible-${suffix}`,
    },
  ];
}

export function buildKayakUrl(
  req: ScrapeRequest,
  options?: BuildKayakUrlOptions
): string {
  const combined = resolveKayakCombinedRoundTrip(req);
  const originPart = (combined?.origins ?? normalizeAirportCodes(req.origin)).join(',');
  const destPart = (combined?.destinations ?? normalizeAirportCodes(req.destination)).join(',');
  const cabinSeg = mapKayakCabinSegment(req.cabinClass);
  const adults = Math.max(1, Math.min(9, Math.round(req.passengers ?? 1)));
  const adultSeg = `${adults}adults`;

  let dateSeg = options?.dateSegmentOverride;
  if (!dateSeg) {
    const requestedDates =
      Array.isArray(req.departureDates) && req.departureDates.length > 0
        ? req.departureDates
        : [req.departureDate];
    const plans = buildKayakDatePlans(requestedDates);
    dateSeg = plans[0]?.dateSegment ?? req.departureDate;
  }
  const cleanReturnDate = req.returnDate?.trim();
  let returnPath = cleanReturnDate;
  if (cleanReturnDate && !combined && hasDifferentReturnAirports(req)) {
    const { returnOrigin, returnDestination } = resolveReturnAirports(req);
    returnPath = `${normalizeAirportCodes(returnOrigin).join(',')}-${normalizeAirportCodes(returnDestination).join(',')}/${cleanReturnDate}`;
  }
  const datePath = returnPath ? `${dateSeg}/${returnPath}` : dateSeg;

  const carryOnBags = Math.max(0, Math.min(1, Math.round(req.carryOnBags ?? 0)));
  const checkedBags = Math.max(0, Math.min(2, Math.round(req.checkedBags ?? 0)));

  const fsTokens: string[] = [];
  if (carryOnBags > 0) {
    fsTokens.push(`cfc=${carryOnBags}`);
  }
  if (checkedBags > 0) {
    fsTokens.push(`bfc=${checkedBags}`);
  }
  if (req.maxStops === 0) {
    fsTokens.push('stops=~0');
  } else if (req.maxStops === 1) {
    fsTokens.push('stops=~0,1');
  } else if (req.maxStops === 2) {
    fsTokens.push('stops=~0,1,2');
  }
  if (combined) {
    fsTokens.push(`airlines=${combined.airline}`);
  }

  const url = new URL(
    `https://www.kayak.com/flights/${originPart}-${destPart}/${datePath}/${cabinSeg}/${adultSeg}`
  );
  url.searchParams.set('sort', 'price_a');
  if (fsTokens.length > 0) {
    url.searchParams.set('fs', fsTokens.join(';'));
  }

  const currency = (req.currency || 'USD').trim().toUpperCase();
  if (currency && currency !== 'USD') {
    url.searchParams.set('curr', currency);
  }

  return url.toString();
}