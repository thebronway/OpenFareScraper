import type { ReturnFlightSlice, RouteSegment } from '@/types';
import { cleanFlightNumber, normalizeAirlineCode, resolveAirlineName } from '@/utils/airline';

export interface ResolvedKayakLegSlice {
  slice: ReturnFlightSlice;
  departureDate: string;
  flightDesignator: string;
  isCodeshare: boolean;
}

export function formatKayakDuration(minutes: number): string {
  const safeMinutes = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(safeMinutes / 60);
  const mins = safeMinutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function normalizeKayakTimestamp(raw: unknown): string {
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

function calculateKayakMaxLayoverMinutes(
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

export function resolveKayakLegSlice(params: {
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
    const segDepTime = normalizeKayakTimestamp(seg.departure ?? seg.departureTime);
    const segArrTime = normalizeKayakTimestamp(seg.arrival ?? seg.arrivalTime);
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

  const departureTime = normalizeKayakTimestamp(
    legObj.departure ?? legObj.departureTime ?? firstSeg?.departureTime
  );
  const arrivalTime = normalizeKayakTimestamp(
    legObj.arrival ?? legObj.arrivalTime ?? lastSeg?.arrivalTime
  );
  const departureDate = /^\d{4}-\d{2}-\d{2}/.test(departureTime)
    ? departureTime.slice(0, 10)
    : '';

  const maxLayoverMinutes = calculateKayakMaxLayoverMinutes(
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
      duration: formatKayakDuration(durationMinutes),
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