import type { KayakProviderTier, ReturnFlightSlice, RouteItinerary, RouteSegment, ScrapeRequest } from '@/types';
import { cleanFlightNumber, normalizeAirlineCode, resolveAirlineName } from '@/utils/airline';
import { filterValidItineraries } from '../itineraryValidator';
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

interface ResolvedKayakLegSlice {
  slice: ReturnFlightSlice;
  departureDate: string;
  flightDesignator: string;
  isCodeshare: boolean;
}

interface ParsedKayakItem {
  itinerary: RouteItinerary;
  flightDesignator: string;
  returnFlightDesignator: string | null;
  tierRank: number;
  isCodeshare: boolean;
}

function formatDuration(minutes: number): string {
  const safeMinutes = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(safeMinutes / 60);
  const mins = safeMinutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

function normalizeTimestamp(raw: unknown): string {
  const str = String(raw ?? '').trim().replace('T', ' ');
  const match = str.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})/);
  return match ? `${match[1]} ${match[2]}` : str.slice(0, 16);
}

function parseTimestampToUtcMs(timestamp: string): number | null {
  const match = timestamp.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})$/);
  if (!match) return null;
  const ms = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]),
    Number(match[4]),
    Number(match[5])
  );
  return Number.isFinite(ms) ? ms : null;
}

function calculateMaxLayoverMinutes(
  segments: RouteSegment[],
  stops: number,
  totalDurationMinutes: number
): number | null {
  if (stops === 0 || segments.length < 2) {
    return null;
  }

  let maxGap: number | null = null;
  for (let i = 0; i < segments.length - 1; i++) {
    const prevArrMs = parseTimestampToUtcMs(segments[i].arrivalTime);
    const nextDepMs = parseTimestampToUtcMs(segments[i + 1].departureTime);
    if (prevArrMs !== null && nextDepMs !== null) {
      const gapMinutes = Math.round((nextDepMs - prevArrMs) / 60_000);
      if (gapMinutes >= 0 && (maxGap === null || gapMinutes > maxGap)) {
        maxGap = gapMinutes;
      }
    }
  }

  if (maxGap !== null) {
    return maxGap;
  }

  if (stops === 1 && segments.length === 2 && totalDurationMinutes > 0) {
    const flyingMinutes = segments[0].durationMinutes + segments[1].durationMinutes;
    if (flyingMinutes > 0 && totalDurationMinutes >= flyingMinutes) {
      return totalDurationMinutes - flyingMinutes;
    }
  }

  return null;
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

export interface ParseKayakPollOptions {
  enabledTiers: Set<KayakProviderTier>;
  allowedDates?: Set<string>;
  allowedReturnDate?: string | null;
}

function resolveKayakLegSlice(params: {
  resLegs: unknown[];
  legFarings: Array<Record<string, unknown>>;
  legIndex: number;
  legsById: ReadonlyMap<string, Record<string, unknown>>;
  segmentsById: ReadonlyMap<string, Record<string, unknown>>;
  airlinesMap: ReadonlyMap<string, string>;
  fallbackOrigin: string;
  fallbackDestination: string;
}): ResolvedKayakLegSlice | null {
  const {
    resLegs,
    legFarings,
    legIndex,
    legsById,
    segmentsById,
    airlinesMap,
    fallbackOrigin,
    fallbackDestination,
  } = params;

  const legRef = resLegs.length > legIndex ? resLegs[legIndex] : null;
  const faringEntry = legFarings[legIndex];
  const faringLegId =
    typeof faringEntry?.legId === 'string' ? String(faringEntry.legId) : null;
  const legId =
    typeof legRef === 'string'
      ? legRef
      : legRef &&
          typeof legRef === 'object' &&
          typeof (legRef as Record<string, unknown>).id === 'string'
        ? String((legRef as Record<string, unknown>).id)
        : faringLegId;

  const legObj =
    (legId ? legsById.get(legId) : undefined) ??
    (legRef &&
    typeof legRef === 'object' &&
    Array.isArray((legRef as Record<string, unknown>).segments)
      ? (legRef as Record<string, unknown>)
      : null);

  if (!legObj) return null;

  const segRefs = Array.isArray(legObj.segments) ? legObj.segments : [];
  const resolvedRawSegments: Array<Record<string, unknown>> = [];

  for (const s of segRefs) {
    if (typeof s === 'string') {
      const seg = segmentsById.get(s);
      if (seg) resolvedRawSegments.push(seg);
    } else if (s && typeof s === 'object') {
      const sObj = s as Record<string, unknown>;
      if (typeof sObj.id === 'string' && segmentsById.has(sObj.id)) {
        resolvedRawSegments.push(segmentsById.get(sObj.id)!);
      } else if (sObj.airline || sObj.flightNumber) {
        resolvedRawSegments.push(sObj);
      }
    }
  }

  if (
    resolvedRawSegments.length === 0 &&
    Array.isArray(faringEntry?.segmentFarings)
  ) {
    const segmentFarings = faringEntry.segmentFarings as Array<
      Record<string, unknown>
    >;
    for (const sf of segmentFarings) {
      if (typeof sf?.segmentId === 'string' && segmentsById.has(sf.segmentId)) {
        resolvedRawSegments.push(segmentsById.get(sf.segmentId)!);
      }
    }
  }

  const routeSegments: RouteSegment[] = [];
  const designators: string[] = [];
  const layoverAirports: string[] = [];
  let primaryCarrier = 'XX';
  let primaryFlightNumber = '';
  let isCodeshare = false;

  for (let i = 0; i < resolvedRawSegments.length; i++) {
    const seg = resolvedRawSegments[i];
    const rawCarrier = String(
      seg.airline ?? seg.carrier ?? seg.airlineCode ?? 'XX'
    );
    const carrier = normalizeAirlineCode(rawCarrier);
    const num = cleanFlightNumber(
      String(seg.flightNumber ?? seg.number ?? ''),
      carrier
    );

    if (primaryCarrier === 'XX' && carrier !== 'XX') {
      primaryCarrier = carrier;
      primaryFlightNumber = num;
    }

    if (
      typeof seg.operationalDisplay === 'string' &&
      seg.operationalDisplay.trim()
    ) {
      const carrierName = String(airlinesMap.get(carrier) ?? '').toLowerCase();
      const opName = seg.operationalDisplay.toLowerCase();
      if (carrierName && !opName.includes(carrierName)) {
        isCodeshare = true;
      }
    }

    const segOrigin = String(seg.origin ?? '').trim().toUpperCase();
    const segDestination = String(seg.destination ?? '').trim().toUpperCase();
    const segDepTime = normalizeTimestamp(seg.departure ?? seg.departureTime);
    const segArrTime = normalizeTimestamp(seg.arrival ?? seg.arrivalTime);
    const segDuration = Math.max(
      0,
      Math.round(Number(seg.duration ?? seg.durationMinutes ?? 0) || 0)
    );

    routeSegments.push({
      airline: carrier,
      flightNumber: num,
      origin: segOrigin,
      destination: segDestination,
      departureTime: segDepTime,
      arrivalTime: segArrTime,
      durationMinutes: segDuration,
    });

    designators.push(`${carrier}${num}`);
    if (i < resolvedRawSegments.length - 1 && segDestination) {
      layoverAirports.push(segDestination);
    }
  }

  const firstSeg = routeSegments[0];
  const lastSeg = routeSegments[routeSegments.length - 1];

  const origin = String(
    legObj.origin ?? firstSeg?.origin ?? fallbackOrigin ?? ''
  )
    .trim()
    .toUpperCase();
  const destination = String(
    legObj.destination ?? lastSeg?.destination ?? fallbackDestination ?? ''
  )
    .trim()
    .toUpperCase();

  const durationMinutes = Math.max(
    0,
    Math.round(Number(legObj.duration ?? legObj.durationMinutes ?? 0) || 0)
  );
  const stops =
    typeof legObj.stops === 'number'
      ? Math.max(0, Math.round(legObj.stops))
      : Math.max(0, routeSegments.length - 1);

  const departureTime = normalizeTimestamp(
    legObj.departure ?? legObj.departureTime ?? firstSeg?.departureTime
  );
  const arrivalTime = normalizeTimestamp(
    legObj.arrival ?? legObj.arrivalTime ?? lastSeg?.arrivalTime
  );
  const departureDate = /^\d{4}-\d{2}-\d{2}/.test(departureTime)
    ? departureTime.slice(0, 10)
    : '';

  const maxLayoverMinutes = calculateMaxLayoverMinutes(
    routeSegments,
    stops,
    durationMinutes
  );

  return {
    slice: {
      airline: primaryCarrier,
      airlineName: resolveAirlineName(
        primaryCarrier,
        airlinesMap.get(primaryCarrier)
      ),
      flightNumber: primaryFlightNumber,
      origin,
      destination,
      departureTime,
      arrivalTime,
      duration: formatDuration(durationMinutes),
      durationMinutes,
      stops,
      isNonstop: stops === 0,
      layoverAirports,
      maxLayoverMinutes,
      ...(routeSegments.length > 0 ? { legs: routeSegments } : {}),
    },
    departureDate,
    flightDesignator: designators.join('/') || primaryCarrier,
    isCodeshare,
  };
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

  const parsedItems: ParsedKayakItem[] = [];

  for (const res of resultsById.values()) {
    const isHackerFare = Boolean(
      res.isHackerFare || res.multiTicket || res.fareType === 'HACKER'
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
      const isAirlineFlag = Boolean(
        opt.isAirline ||
          providerMeta.isAirline ||
          providerMeta.type === 'airline'
      );

      const tier = classifyKayakProvider({
        providerName: pName,
        providerCode: pCode,
        isAirlineFlag,
        isHackerFare: isHackerFare || Boolean(opt.isHackerFare),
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
          legFarings: Array.isArray(opt.legFarings)
            ? (opt.legFarings as Array<Record<string, unknown>>)
            : [],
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
        fallbackOrigin: fallbackDestination,
        fallbackDestination: fallbackOrigin,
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