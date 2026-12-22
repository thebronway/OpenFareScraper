import type { CabinClass, ScrapeRequest } from '@/types';
import { hasDifferentReturnAirports, resolveReturnAirports } from '@/utils/tripAirports';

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

const BASE64URL_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const textEncoder = new TextEncoder();

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let totalLength = 0;
  for (const part of parts) {
    totalLength += part.length;
  }
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const part of parts) {
    merged.set(part, offset);
    offset += part.length;
  }
  return merged;
}

function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64URL_ALPHABET[(triplet >> 18) & 0x3f];
    out += BASE64URL_ALPHABET[(triplet >> 12) & 0x3f];
    if (hasB1) out += BASE64URL_ALPHABET[(triplet >> 6) & 0x3f];
    if (hasB2) out += BASE64URL_ALPHABET[triplet & 0x3f];
  }
  return out;
}

function encodeVarint(value: number): Uint8Array {
  const bytes: number[] = [];
  let v = value >>> 0;
  while (v > 0x7f) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v & 0x7f);
  return new Uint8Array(bytes);
}

function fieldVarint(fieldNumber: number, value: number): Uint8Array {
  return concatBytes([
    encodeVarint((fieldNumber << 3) | 0),
    encodeVarint(value),
  ]);
}

function fieldBytes(fieldNumber: number, payload: Uint8Array): Uint8Array {
  return concatBytes([
    encodeVarint((fieldNumber << 3) | 2),
    encodeVarint(payload.length),
    payload,
  ]);
}

function fieldString(fieldNumber: number, text: string): Uint8Array {
  return fieldBytes(fieldNumber, textEncoder.encode(text));
}

function encodeGoogleCabinEnum(cabin: CabinClass): number {
  switch (cabin) {
    case 'premium_economy':
      return 2;
    case 'business':
      return 3;
    case 'first':
      return 4;
    case 'economy':
    default:
      return 1;
  }
}

export interface SelectedGoogleLegInput {
  origin: string;
  destination: string;
  date: string;
  airline: string;
  flightNumber: string;
}

/**
 * Google Flights page state: field 2 = { 1: 0, 2: 1, 3: 0 }, where 2.2 = 1 shows the full flight list
 * on page load. The page then needs no "View more flights" click, whose request Google often refuses.
 */
export const GOOGLE_EXPANDED_LIST_TFU = 'EgYIABABGAA';

export interface BuildGoogleFlightsUrlOptions {
  excludeBasicEconomy?: boolean;
  departureDateOverride?: string;
  returnDateOverride?: string | null;
  selectedOutboundLegs?: SelectedGoogleLegInput[];
}

export function buildGoogleFlightsUrl(
  req: ScrapeRequest,
  options?: BuildGoogleFlightsUrlOptions
): string {
  const originAirports = normalizeAirportCodes(req.origin);
  const destAirports = normalizeAirportCodes(req.destination);
  const targetDate = options?.departureDateOverride ?? req.departureDate;
  const resolvedReturnDate =
    options?.returnDateOverride !== undefined
      ? options.returnDateOverride?.trim() || null
      : req.returnDate?.trim() || null;
  const isRoundTrip = Boolean(resolvedReturnDate);
  const returnAirports = resolveReturnAirports(req);
  // Google ignores different return airports on round-trip searches, so those use multi-city
  const isMultiCity = hasDifferentReturnAirports({
    ...req,
    returnDate: resolvedReturnDate ?? undefined,
  });
  // 1 = Round-trip, 2 = One-way, 3 = Multi-city
  const tripTypeEnum = isMultiCity ? 3 : isRoundTrip ? 1 : 2;

  const excludeBasic =
    options?.excludeBasicEconomy ??
    (req.cabinClass === 'economy' && req.fareTier === 'Standard');

  const adultCount = Math.max(
    1,
    Math.min(9, Math.round(req.passengers ?? 1))
  );
  const carryOnBags = Math.max(
    0,
    Math.min(1, Math.round(req.carryOnBags ?? 0))
  );
  const checkedBags = Math.max(
    0,
    Math.min(2, Math.round(req.checkedBags ?? 0))
  );

  const flightSliceParts: Uint8Array[] = [fieldString(2, targetDate)];

  if (options?.selectedOutboundLegs && options.selectedOutboundLegs.length > 0) {
    for (const sel of options.selectedOutboundLegs) {
      flightSliceParts.push(
        fieldBytes(
          4,
          concatBytes([
            fieldString(1, sel.origin.trim().toUpperCase()),
            fieldString(2, sel.date.trim() || targetDate),
            fieldString(3, sel.destination.trim().toUpperCase()),
            fieldString(5, sel.airline.trim().toUpperCase()),
            fieldString(6, sel.flightNumber.trim().toUpperCase()),
          ])
        )
      );
    }
  }

  for (const originCode of originAirports) {
    flightSliceParts.push(
      fieldBytes(13, concatBytes([fieldVarint(1, 1), fieldString(2, originCode)]))
    );
  }

  for (const destCode of destAirports) {
    flightSliceParts.push(
      fieldBytes(14, concatBytes([fieldVarint(1, 1), fieldString(2, destCode)]))
    );
  }

  const rootParts: Uint8Array[] = [
    fieldVarint(1, 28),
    fieldVarint(2, 2), // Search request type (always 2; trip type is field 19)
    fieldBytes(3, concatBytes(flightSliceParts)),
  ];

  if (isRoundTrip && resolvedReturnDate) {
    const returnSliceParts: Uint8Array[] = [fieldString(2, resolvedReturnDate)];
    for (const originCode of normalizeAirportCodes(returnAirports.returnOrigin)) {
      returnSliceParts.push(
        fieldBytes(13, concatBytes([fieldVarint(1, 1), fieldString(2, originCode)]))
      );
    }
    for (const destCode of normalizeAirportCodes(returnAirports.returnDestination)) {
      returnSliceParts.push(
        fieldBytes(14, concatBytes([fieldVarint(1, 1), fieldString(2, destCode)]))
      );
    }
    rootParts.push(fieldBytes(3, concatBytes(returnSliceParts)));
  }

  // Google Flights tfs field 8 is a repeated Passenger enum (1 = Adult)
  for (let i = 0; i < adultCount; i++) {
    rootParts.push(fieldVarint(8, 1));
  }

  rootParts.push(fieldVarint(9, encodeGoogleCabinEnum(req.cabinClass)));

  // Google Flights tfs field 13 encodes baggage hints (field 1 = checked bags, field 2 = carry-on bags)
  if (checkedBags > 0 || carryOnBags > 0) {
    const bagParts: Uint8Array[] = [];
    if (checkedBags > 0) {
      bagParts.push(fieldVarint(1, checkedBags));
    }
    if (carryOnBags > 0) {
      bagParts.push(fieldVarint(2, carryOnBags));
    }
    rootParts.push(fieldBytes(13, concatBytes(bagParts)));
  }

  // Encode Google Flights native "Economy (exclude Basic)" flag (field 25 = 1)
  if (excludeBasic) {
    rootParts.push(fieldVarint(25, 1));
  }

  rootParts.push(fieldVarint(19, tripTypeEnum));

  const tfsToken = toBase64Url(concatBytes(rootParts));
  const url = new URL('https://www.google.com/travel/flights/search');
  url.searchParams.set('tfs', tfsToken);
  url.searchParams.set('tfu', GOOGLE_EXPANDED_LIST_TFU);
  url.searchParams.set('hl', 'en');
  url.searchParams.set('curr', req.currency || 'USD');

  return url.toString();
}