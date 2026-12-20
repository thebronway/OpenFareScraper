import type { CabinClass, KayakProviderTier, RouteItinerary, ScrapeRequest } from '@/types';
import { resolveReturnAirports } from '@/utils/tripAirports';
import { filterValidItineraries } from '../itineraryValidator';
import { resolveKayakLegSlice, type ResolvedKayakLegSlice } from './kayakLegResolver';
import { classifyKayakProvider, KAYAK_TIER_PRIORITY } from './kayakProviderClassifier';

interface KayakOptionCandidate {
  providerName: string;
  providerCode: string;
  tier: KayakProviderTier;
  tierRank: number;
  legFarings: Array<Record<string, unknown>>;
  perPersonPrice: number;
  totalPrice: number;
}

interface ParsedKayakItem {
  itinerary: RouteItinerary;
  flightDesignator: string;
  returnFlightDesignator: string | null;
  tierRank: number;
  isCodeshare: boolean;
}

function extractPriceNumber(priceObj: unknown): number | null {
  if (typeof priceObj === 'number' && Number.isFinite(priceObj)) {
    return priceObj;
  }
  if (!priceObj || typeof priceObj !== 'object') {
    return null;
  }
  const obj = priceObj as Record<string, unknown>;
  if (typeof obj.price === 'number' && Number.isFinite(obj.price)) {
    return obj.price;
  }
  if (typeof obj.amount === 'number' && Number.isFinite(obj.amount)) {
    return obj.amount;
  }
  if (typeof obj.totalPrice === 'number' && Number.isFinite(obj.totalPrice)) {
    return obj.totalPrice;
  }
  for (const field of [obj.localizedPrice, obj.displayPrice]) {
    if (typeof field === 'string') {
      const match = field.replace(/,/g, '').match(/(\d+(?:\.\d+)?)/);
      if (match) return Number(match[1]);
    }
  }
  return null;
}

function mapRequestedCabinToKayakCode(cabin: CabinClass): string {
  switch (cabin) {
    case 'premium_economy':
      return 'p';
    case 'business':
      return 'b';
    case 'first':
      return 'f';
    case 'economy':
    default:
      return 'e';
  }
}

function hasResultSelfTransfer(res: Record<string, unknown>): boolean {
  const legs = Array.isArray(res.legs) ? res.legs : [];
  for (const leg of legs) {
    if (!leg || typeof leg !== 'object') continue;
    const segments = Array.isArray((leg as Record<string, unknown>).segments)
      ? ((leg as Record<string, unknown>).segments as unknown[])
      : [];
    for (const seg of segments) {
      if (seg && typeof seg === 'object') {
        const segObj = seg as Record<string, unknown>;
        if (segObj.hasSelfTransfer === true || segObj.isSelfTransfer === true) {
          return true;
        }
      }
    }
  }
  return false;
}

function hasOptionSelfTransfer(
  legFarings: Array<Record<string, unknown>>
): boolean {
  for (const lf of legFarings) {
    const segFarings = Array.isArray(lf?.segmentFarings)
      ? (lf.segmentFarings as Array<Record<string, unknown>>)
      : [];
    for (const sf of segFarings) {
      if (sf?.isSelfTransfer === true || sf?.hasSelfTransfer === true) {
        return true;
      }
    }
  }
  return false;
}

function optionMatchesRequestedCabin(
  legFarings: Array<Record<string, unknown>>,
  requestedCabin: CabinClass
): boolean {
  const cabinCodes: string[] = [];
  for (const lf of legFarings) {
    const segFarings = Array.isArray(lf?.segmentFarings)
      ? (lf.segmentFarings as Array<Record<string, unknown>>)
      : [];
    for (const sf of segFarings) {
      if (typeof sf?.cabinCode === 'string' && sf.cabinCode.trim()) {
        cabinCodes.push(sf.cabinCode.trim().toLowerCase());
      }
    }
  }

  if (cabinCodes.length === 0) {
    return true;
  }

  const targetCode = mapRequestedCabinToKayakCode(requestedCabin);
  if (requestedCabin === 'economy') {
    return cabinCodes.every((code) => code === 'e');
  }
  return cabinCodes.some((code) => code === targetCode);
}

export interface ParseKayakPollOptions {
  enabledTiers: Set<KayakProviderTier>;
  allowedDates?: Set<string>;
  allowedReturnDate?: string | null;
}

export function parseKayakPollPayloads(
  pollObjects: Array<Record<string, unknown>>,
  req: ScrapeRequest,
  options: ParseKayakPollOptions
): RouteItinerary[] {
  const legsById = new Map<string, Record<string, unknown>>();
  const segmentsById = new Map<string, Record<string, unknown>>();
  const airlinesMap = new Map<string, string>();
  const providersMap = new Map<string, Record<string, unknown>>();
  const resultsById = new Map<string, Record<string, unknown>>();

  for (const payload of pollObjects) {
    if (!payload || typeof payload !== 'object') continue;

    if (payload.airlines && typeof payload.airlines === 'object') {
      for (const [k, v] of Object.entries(
        payload.airlines as Record<string, unknown>
      )) {
        const name =
          typeof v === 'string'
            ? v
            : v && typeof v === 'object' && typeof (v as Record<string, unknown>).name === 'string'
              ? String((v as Record<string, unknown>).name)
              : k;
        airlinesMap.set(k.toUpperCase(), name);
      }
    }

    if (payload.providers && typeof payload.providers === 'object') {
      for (const [k, v] of Object.entries(
        payload.providers as Record<string, unknown>
      )) {
        if (v && typeof v === 'object') {
          providersMap.set(k, v as Record<string, unknown>);
        }
      }
    }

    if (payload.segments && typeof payload.segments === 'object') {
      for (const [k, v] of Object.entries(
        payload.segments as Record<string, unknown>
      )) {
        if (v && typeof v === 'object') {
          segmentsById.set(k, v as Record<string, unknown>);
        }
      }
    }

    if (payload.legs && typeof payload.legs === 'object') {
      if (Array.isArray(payload.legs)) {
        for (const leg of payload.legs) {
          if (leg && typeof leg === 'object' && typeof (leg as Record<string, unknown>).id === 'string') {
            legsById.set(
              String((leg as Record<string, unknown>).id),
              leg as Record<string, unknown>
            );
          }
        }
      } else {
        for (const [k, v] of Object.entries(
          payload.legs as Record<string, unknown>
        )) {
          if (v && typeof v === 'object') {
            legsById.set(k, v as Record<string, unknown>);
          }
        }
      }
    }

    const rawResults = Array.isArray(payload.results)
      ? payload.results
      : payload.results && typeof payload.results === 'object'
        ? Object.values(payload.results as Record<string, unknown>)
        : [];

    for (const entry of rawResults) {
      if (!entry || typeof entry !== 'object') continue;
      const res = entry as Record<string, unknown>;
      if (res.type && res.type !== 'core' && res.type !== 'flight') continue;
      const id = String(
        res.resultId ?? res.id ?? JSON.stringify(res.legs ?? '').slice(0, 80)
      );
      resultsById.set(id, res);
    }
  }

  const passengers = Math.max(1, Math.min(9, Math.round(req.passengers ?? 1)));
  const fallbackOrigin = Array.isArray(req.origin) ? req.origin[0] : req.origin;
  const fallbackDestination = Array.isArray(req.destination)
    ? req.destination[0]
    : req.destination;

  const { returnOrigin, returnDestination } = resolveReturnAirports(req);

  const parsedItems: ParsedKayakItem[] = [];

  for (const res of resultsById.values()) {
    const isHackerFare = Boolean(
      res.isHackerFare ||
        res.multiTicket ||
        res.fareType === 'HACKER' ||
        hasResultSelfTransfer(res)
    );

    const rawOptions = Array.isArray(res.bookingOptions)
      ? res.bookingOptions
      : Array.isArray(res.options)
        ? res.options
        : res.cheapestProvider
          ? [res.cheapestProvider]
          : [];

    const matchingOptions: KayakOptionCandidate[] = [];

    for (const rawOpt of rawOptions) {
      if (!rawOpt || typeof rawOpt !== 'object') continue;
      const opt = rawOpt as Record<string, unknown>;
      const pCode = String(opt.providerCode ?? opt.provider ?? opt.code ?? '');
      const providerMeta = providersMap.get(pCode) ?? {};
      const pName = String(
        opt.providerName ??
          opt.displayName ??
          providerMeta.name ??
          providerMeta.displayName ??
          (pCode || 'Unknown Provider')
      );
      const pqsObj =
        providerMeta.providerQualityScore &&
        typeof providerMeta.providerQualityScore === 'object'
          ? (providerMeta.providerQualityScore as Record<string, unknown>)
          : null;
      const providerBadgeType =
        typeof pqsObj?.badgeType === 'string' ? pqsObj.badgeType : null;
      const isAirlineFlag = Boolean(
        opt.isAirline ||
          providerMeta.isAirline ||
          providerMeta.type === 'airline' ||
          providerBadgeType === 'AIRLINE'
      );

      const optLegFarings = Array.isArray(opt.legFarings)
        ? (opt.legFarings as Array<Record<string, unknown>>)
        : [];

      if (!optionMatchesRequestedCabin(optLegFarings, req.cabinClass)) {
        continue;
      }

      const tier = classifyKayakProvider({
        providerName: pName,
        providerCode: pCode,
        providerBadgeType,
        isAirlineFlag,
        isHackerFare:
          isHackerFare ||
          Boolean(opt.isHackerFare) ||
          hasOptionSelfTransfer(optLegFarings),
        knownAirlinesMap: airlinesMap,
      });

      if (!options.enabledTiers.has(tier)) continue;

      const feesObj =
        opt.fees && typeof opt.fees === 'object'
          ? (opt.fees as Record<string, unknown>)
          : null;

      const unitOrTotal =
        extractPriceNumber(opt.DisplayPrice) ??
        extractPriceNumber(opt.displayPrice) ??
        extractPriceNumber(opt.perPersonPrice) ??
        extractPriceNumber(opt.price) ??
        extractPriceNumber(feesObj?.totalPrice);

      if (unitOrTotal !== null && unitOrTotal > 0) {
        const explicitTotal = extractPriceNumber(opt.totalPrice);
        let perPersonPrice = unitOrTotal;
        let totalPrice = explicitTotal ?? unitOrTotal * passengers;

        if (
          passengers > 1 &&
          explicitTotal !== null &&
          Math.abs(unitOrTotal - explicitTotal) < 1 &&
          opt.perPersonPrice !== undefined
        ) {
          perPersonPrice =
            extractPriceNumber(opt.perPersonPrice) ?? unitOrTotal / passengers;
        }

        matchingOptions.push({
          providerName: pName,
          providerCode: pCode.toUpperCase(),
          tier,
          tierRank: KAYAK_TIER_PRIORITY[tier],
          legFarings: optLegFarings,
          perPersonPrice: Math.round(perPersonPrice * 100) / 100,
          totalPrice: Math.round(totalPrice * 100) / 100,
        });
      }
    }

    if (matchingOptions.length === 0) continue;

    // Layer 1 Tie-Breaker: Lowest price wins; ties break airlines > major_otas > other_otas
    matchingOptions.sort(
      (a, b) => a.perPersonPrice - b.perPersonPrice || a.tierRank - b.tierRank
    );
    const winningOption = matchingOptions[0];

    const resLegs = Array.isArray(res.legs) ? res.legs : [];
    const outboundResolved = resolveKayakLegSlice({
      resLegs,
      legFarings: winningOption.legFarings,
      legIndex: 0,
      legsById,
      segmentsById,
      airlinesMap,
      fallbackOrigin,
      fallbackDestination,
    });

    if (!outboundResolved) continue;

    if (
      options.allowedDates &&
      (!outboundResolved.departureDate ||
        !options.allowedDates.has(outboundResolved.departureDate))
    ) {
      continue;
    }

    const expectedReturnDate =
      options.allowedReturnDate?.trim() || req.returnDate?.trim() || null;
    let returnResolved: ResolvedKayakLegSlice | null = null;

    if (expectedReturnDate) {
      returnResolved = resolveKayakLegSlice({
        resLegs,
        legFarings: winningOption.legFarings,
        legIndex: 1,
        legsById,
        segmentsById,
        airlinesMap,
        fallbackOrigin: [returnOrigin].flat()[0],
        fallbackDestination: [returnDestination].flat()[0],
      });

      if (
        !returnResolved ||
        returnResolved.departureDate !== expectedReturnDate
      ) {
        continue;
      }
    }

    const outSlice = outboundResolved.slice;
    const itinerary: RouteItinerary = {
      airline: outSlice.airline,
      airlineName: outSlice.airlineName,
      flightNumber: outSlice.flightNumber,
      origin: outSlice.origin,
      destination: outSlice.destination,
      price: winningOption.perPersonPrice,
      totalPrice: winningOption.totalPrice,
      departureTime: outSlice.departureTime,
      arrivalTime: outSlice.arrivalTime,
      duration: outSlice.duration,
      durationMinutes: outSlice.durationMinutes,
      stops: outSlice.stops,
      isNonstop: outSlice.isNonstop,
      layoverAirports: outSlice.layoverAirports,
      maxLayoverMinutes: outSlice.maxLayoverMinutes,
      provider: 'kayak',
      bookingProvider: winningOption.providerName,
      bookingProviderTier: winningOption.tier,
      ...(outSlice.legs ? { legs: outSlice.legs } : {}),
      ...(returnResolved ? { returnSlice: returnResolved.slice } : {}),
    };

    parsedItems.push({
      itinerary,
      flightDesignator: outboundResolved.flightDesignator,
      returnFlightDesignator: returnResolved?.flightDesignator ?? null,
      tierRank: winningOption.tierRank,
      isCodeshare:
        outboundResolved.isCodeshare || Boolean(returnResolved?.isCodeshare),
    });
  }

  // Layer 2 Physical-Flight Deduplication:
  // Collapse identical physical flights (outbound + optional returnSlice) across codeshares/OTAs while preserving codeshares[]
  const physicalGroups = new Map<
    string,
    {
      best: ParsedKayakItem;
      codeshares: Set<string>;
      returnCodeshares: Set<string>;
    }
  >();

  for (const item of parsedItems) {
    const it = item.itinerary;
    const ret = it.returnSlice;
    const physicalKey = [
      it.origin,
      it.destination,
      it.departureTime,
      it.arrivalTime,
      it.stops,
      it.layoverAirports.join(','),
      ret?.origin ?? '',
      ret?.destination ?? '',
      ret?.departureTime ?? '',
      ret?.arrivalTime ?? '',
      ret ? String(ret.stops) : '',
      ret ? ret.layoverAirports.join(',') : '',
    ].join('|');

    const existing = physicalGroups.get(physicalKey);
    if (!existing) {
      const returnCodeshares = new Set<string>();
      if (item.returnFlightDesignator) {
        returnCodeshares.add(item.returnFlightDesignator);
      }
      physicalGroups.set(physicalKey, {
        best: item,
        codeshares: new Set([item.flightDesignator]),
        returnCodeshares,
      });
      continue;
    }

    existing.codeshares.add(item.flightDesignator);
    if (item.returnFlightDesignator) {
      existing.returnCodeshares.add(item.returnFlightDesignator);
    }

    const itemIsBetter =
      item.itinerary.price < existing.best.itinerary.price ||
      (item.itinerary.price === existing.best.itinerary.price &&
        (item.tierRank < existing.best.tierRank ||
          (item.tierRank === existing.best.tierRank &&
            !item.isCodeshare &&
            existing.best.isCodeshare)));

    if (itemIsBetter) {
      existing.best = item;
    }
  }

  const deduped: RouteItinerary[] = [];
  for (const group of physicalGroups.values()) {
    const aliases = Array.from(group.codeshares).filter(
      (code) => code !== group.best.flightDesignator
    );
    const returnAliases = group.best.returnFlightDesignator
      ? Array.from(group.returnCodeshares).filter(
          (code) => code !== group.best.returnFlightDesignator
        )
      : [];

    const baseItinerary = group.best.itinerary;
    deduped.push({
      ...baseItinerary,
      ...(aliases.length > 0 ? { codeshares: aliases } : {}),
      ...(baseItinerary.returnSlice
        ? {
            returnSlice: {
              ...baseItinerary.returnSlice,
              ...(returnAliases.length > 0 ? { codeshares: returnAliases } : {}),
            },
          }
        : {}),
    });
  }

  const valid = filterValidItineraries(deduped, req);
  return valid.sort((a, b) => {
    if (a.price !== b.price) return a.price - b.price;
    const rankA = a.bookingProviderTier
      ? KAYAK_TIER_PRIORITY[a.bookingProviderTier]
      : 9;
    const rankB = b.bookingProviderTier
      ? KAYAK_TIER_PRIORITY[b.bookingProviderTier]
      : 9;
    return rankA - rankB;
  });
}