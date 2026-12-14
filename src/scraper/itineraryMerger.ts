import type { ReturnFlightSlice, RouteItinerary } from '@/types';
import { KAYAK_TIER_PRIORITY } from './kayak/kayakProviderClassifier';

function getSliceDesignator(
  slice: Pick<ReturnFlightSlice, 'airline' | 'flightNumber' | 'legs'>
): string {
  if (slice.legs && slice.legs.length > 0) {
    return slice.legs.map((leg) => `${leg.airline}${leg.flightNumber}`).join('/');
  }
  return `${slice.airline}${slice.flightNumber}`.trim();
}

function getTierRank(item: RouteItinerary): number {
  if (item.provider === 'google' || !item.bookingProviderTier) {
    return 1; // Google Flights direct fares share top priority with KAYAK airlines direct
  }
  return KAYAK_TIER_PRIORITY[item.bookingProviderTier] ?? 9;
}

function getPhysicalFlightKey(item: RouteItinerary): string {
  const ret = item.returnSlice;
  return [
    item.origin,
    item.destination,
    item.departureTime.trim(),
    item.arrivalTime.trim(),
    item.stops,
    item.layoverAirports.join(','),
    ret?.origin ?? '',
    ret?.destination ?? '',
    ret?.departureTime.trim() ?? '',
    ret?.arrivalTime.trim() ?? '',
    ret ? String(ret.stops) : '',
    ret ? ret.layoverAirports.join(',') : '',
  ].join('|');
}

/**
 * Merges itineraries across Google Flights and KAYAK:
 * - Collapses identical physical flights (same outbound + optional returnSlice route, timestamps, stops, layovers)
 * - Lowest per-person price wins; ties break airlines/google > major_otas > other_otas
 * - Preserves all alternate flight numbers / codeshares in `codeshares[]` (and `returnSlice.codeshares[]`)
 */
export function mergeCrossProviderItineraries(
  lists: RouteItinerary[][]
): RouteItinerary[] {
  const groups = new Map<
    string,
    {
      best: RouteItinerary;
      designators: Set<string>;
      returnDesignators: Set<string>;
    }
  >();

  for (const list of lists) {
    for (const item of list) {
      const key = getPhysicalFlightKey(item);
      const primaryCode = getSliceDesignator(item);
      const primaryReturnCode = item.returnSlice
        ? getSliceDesignator(item.returnSlice)
        : '';
      const existing = groups.get(key);

      if (!existing) {
        const designators = new Set<string>();
        if (primaryCode) designators.add(primaryCode);
        if (Array.isArray(item.codeshares)) {
          for (const cs of item.codeshares) {
            if (cs) designators.add(cs);
          }
        }

        const returnDesignators = new Set<string>();
        if (primaryReturnCode) returnDesignators.add(primaryReturnCode);
        if (Array.isArray(item.returnSlice?.codeshares)) {
          for (const rcs of item.returnSlice!.codeshares!) {
            if (rcs) returnDesignators.add(rcs);
          }
        }

        groups.set(key, { best: item, designators, returnDesignators });
        continue;
      }

      if (primaryCode) existing.designators.add(primaryCode);
      if (Array.isArray(item.codeshares)) {
        for (const cs of item.codeshares) {
          if (cs) existing.designators.add(cs);
        }
      }
      if (primaryReturnCode) existing.returnDesignators.add(primaryReturnCode);
      if (Array.isArray(item.returnSlice?.codeshares)) {
        for (const rcs of item.returnSlice!.codeshares!) {
          if (rcs) existing.returnDesignators.add(rcs);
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
  for (const { best, designators, returnDesignators } of groups.values()) {
    const winningCode = getSliceDesignator(best);
    const aliases = Array.from(designators).filter(
      (code) => code && code !== winningCode
    );
    const winningReturnCode = best.returnSlice
      ? getSliceDesignator(best.returnSlice)
      : '';
    const returnAliases = winningReturnCode
      ? Array.from(returnDesignators).filter(
          (code) => code && code !== winningReturnCode
        )
      : [];

    merged.push({
      ...best,
      ...(aliases.length > 0 ? { codeshares: aliases } : {}),
      ...(best.returnSlice
        ? {
            returnSlice: {
              ...best.returnSlice,
              ...(returnAliases.length > 0
                ? { codeshares: returnAliases }
                : {}),
            },
          }
        : {}),
    });
  }

  return merged.sort((a, b) => {
    if (a.price !== b.price) return a.price - b.price;
    return getTierRank(a) - getTierRank(b);
  });
}