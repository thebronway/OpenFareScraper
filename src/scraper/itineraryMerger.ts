import type { RouteItinerary } from '@/types';
import { KAYAK_TIER_PRIORITY } from './kayak/kayakProviderClassifier';

function getPrimaryDesignator(item: RouteItinerary): string {
  if (item.legs && item.legs.length > 0) {
    return item.legs.map((leg) => `${leg.airline}${leg.flightNumber}`).join('/');
  }
  return `${item.airline}${item.flightNumber}`.trim();
}

function getTierRank(item: RouteItinerary): number {
  if (item.provider === 'google' || !item.bookingProviderTier) {
    return 1; // Google Flights direct fares share top priority with KAYAK airlines direct
  }
  return KAYAK_TIER_PRIORITY[item.bookingProviderTier] ?? 9;
}

function getPhysicalFlightKey(item: RouteItinerary): string {
  return [
    item.origin,
    item.destination,
    item.departureTime.trim(),
    item.arrivalTime.trim(),
    item.stops,
    item.layoverAirports.join(','),
  ].join('|');
}

/**
 * Merges itineraries across Google Flights and KAYAK:
 * - Collapses identical physical flights (same route, timestamps, stops, layovers)
 * - Lowest per-person price wins; ties break airlines/google > major_otas > other_otas
 * - Preserves all alternate flight numbers / codeshares in `codeshares[]`
 */
export function mergeCrossProviderItineraries(
  lists: RouteItinerary[][]
): RouteItinerary[] {
  const groups = new Map<
    string,
    { best: RouteItinerary; designators: Set<string> }
  >();

  for (const list of lists) {
    for (const item of list) {
      const key = getPhysicalFlightKey(item);
      const primaryCode = getPrimaryDesignator(item);
      const existing = groups.get(key);

      if (!existing) {
        const designators = new Set<string>();
        if (primaryCode) designators.add(primaryCode);
        if (Array.isArray(item.codeshares)) {
          for (const cs of item.codeshares) {
            if (cs) designators.add(cs);
          }
        }
        groups.set(key, { best: item, designators });
        continue;
      }

      if (primaryCode) existing.designators.add(primaryCode);
      if (Array.isArray(item.codeshares)) {
        for (const cs of item.codeshares) {
          if (cs) existing.designators.add(cs);
        }
      }

      const itemRank = getTierRank(item);
      const bestRank = getTierRank(existing.best);
      const itemHasLegs = Boolean(item.legs && item.legs.length > 0);
      const bestHasLegs = Boolean(existing.best.legs && existing.best.legs.length > 0);

      const itemIsBetter =
        item.price < existing.best.price ||
        (item.price === existing.best.price &&
          (itemRank < bestRank ||
            (itemRank === bestRank && itemHasLegs && !bestHasLegs)));

      if (itemIsBetter) {
        existing.best = item;
      }
    }
  }

  const merged: RouteItinerary[] = [];
  for (const { best, designators } of groups.values()) {
    const winningCode = getPrimaryDesignator(best);
    const aliases = Array.from(designators).filter(
      (code) => code && code !== winningCode
    );
    merged.push({
      ...best,
      ...(aliases.length > 0 ? { codeshares: aliases } : {}),
    });
  }

  return merged.sort((a, b) => {
    if (a.price !== b.price) return a.price - b.price;
    return getTierRank(a) - getTierRank(b);
  });
}