import type { ScrapeRequest } from '@/types';

const MAX_RAW_PAYLOAD_BYTES = 50 * 1024; // 50 KB cap

export function truncateRawPayload(chunks: string[]): string | null {
  if (chunks.length === 0) return null;
  const joined = chunks.join('\n---CHUNK---\n');
  if (Buffer.byteLength(joined, 'utf8') <= MAX_RAW_PAYLOAD_BYTES) {
    return joined;
  }
  return joined.slice(0, MAX_RAW_PAYLOAD_BYTES) + '\n...[TRUNCATED_50KB]';
}

export function formatFlightLogLabel(req: ScrapeRequest): string | null {
  const outboundPart =
    req.legs && req.legs.length > 0
      ? req.legs.map((leg) => `${leg.airline}${leg.flightNumber}`).join('/')
      : req.airline || req.flightNumber
        ? `${req.airline ?? ''}${req.flightNumber ?? ''}`
        : null;

  const returnPart =
    req.returnLegs && req.returnLegs.length > 0
      ? req.returnLegs.map((leg) => `${leg.airline}${leg.flightNumber}`).join('/')
      : req.returnAirline || req.returnFlightNumber
        ? `${req.returnAirline ?? ''}${req.returnFlightNumber ?? ''}`
        : null;

  if (outboundPart && returnPart) {
    return `${outboundPart} <-> ${returnPart}`;
  }
  return outboundPart ?? returnPart ?? null;
}

export function resolveRequestedDates(req: ScrapeRequest): string[] {
  const list =
    Array.isArray(req.departureDates) && req.departureDates.length > 0
      ? req.departureDates
      : [req.departureDate];
  return Array.from(new Set(list.map((d) => d.trim()).filter(Boolean))).sort();
}

export function randomBetween(minMs: number, maxMs: number): number {
  const safeMin = Math.max(0, Math.floor(minMs));
  const safeMax = Math.max(safeMin, Math.floor(maxMs));
  if (safeMax === safeMin) return safeMin;
  return safeMin + Math.floor(Math.random() * (safeMax - safeMin + 1));
}