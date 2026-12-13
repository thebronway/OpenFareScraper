import type { CabinClass, ScrapeRequest } from '@/types';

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
 * Groups sorted YYYY-MM-DD departure dates into minimal KAYAK navigation plans
 * per v0.6.2 probe findings:
 * - 1-day span (diff = 0): exact date
 * - 2-day span (diff = 1): `${start}-flexible-1day-after`
 * - 3-day span (diff = 2): `${start+1}-flexible-1day` (symmetric)
 * - 4-day span (diff = 3): `${start}-flexible-3days-after`
 * - 5-day span (diff = 4): `${start+2}-flexible-2days` (symmetric)
 * - 6-day span (diff = 5): `${start+2}-flexible-3days` (symmetric)
 * - 7-day span (diff = 6): `${start+3}-flexible-3days` (symmetric)
 * Dates spanning more than 7 calendar days are greedily split into <=7-day windows.
 */
export function buildKayakDatePlans(departureDates: string[]): KayakDatePlan[] {
  const sorted = Array.from(
    new Set(departureDates.map((d) => d.trim()).filter(Boolean))
  ).sort();

  if (sorted.length === 0) {
    return [];
  }

  const plans: KayakDatePlan[] = [];
  let idx = 0;

  while (idx < sorted.length) {
    const start = sorted[idx];
    const windowDates = [start];
    let nextIdx = idx + 1;

    while (
      nextIdx < sorted.length &&
      diffCalendarDays(start, sorted[nextIdx]) <= 6
    ) {
      windowDates.push(sorted[nextIdx]);
      nextIdx += 1;
    }

    const diff = diffCalendarDays(start, windowDates[windowDates.length - 1]);

    if (diff === 0) {
      plans.push({
        dateSegment: start,
        targetDates: windowDates,
        strategy: 'exact',
      });
    } else if (diff === 1) {
      plans.push({
        dateSegment: `${start}-flexible-1day-after`,
        targetDates: windowDates,
        strategy: 'flexible-1day-after',
      });
    } else if (diff === 3) {
      plans.push({
        dateSegment: `${start}-flexible-3days-after`,
        targetDates: windowDates,
        strategy: 'flexible-3days-after',
      });
    } else {
      const midpointOffset = Math.floor(diff / 2);
      const radius = Math.ceil(diff / 2);
      const midpointDate = addDaysToIsoDate(start, midpointOffset);
      const suffix = radius === 1 ? '1day' : `${radius}days`;
      plans.push({
        dateSegment: `${midpointDate}-flexible-${suffix}`,
        targetDates: windowDates,
        strategy: `flexible-${suffix}`,
      });
    }

    idx = nextIdx;
  }

  return plans;
}

export function buildKayakUrl(
  req: ScrapeRequest,
  options?: BuildKayakUrlOptions
): string {
  const originPart = normalizeAirportCodes(req.origin).join(',');
  const destPart = normalizeAirportCodes(req.destination).join(',');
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

  const url = new URL(
    `https://www.kayak.com/flights/${originPart}-${destPart}/${dateSeg}/${cabinSeg}/${adultSeg}`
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