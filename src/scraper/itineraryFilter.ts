import type { ReturnFlightSlice, RouteItinerary, ScrapeLegInput, ScrapeRequest } from '@/types';
import { cleanFlightNumber, normalizeAirlineCode } from '@/utils/airline';
import { markAirportChanges } from './airportChanges';
import { filterValidItineraries } from './itineraryValidator';

function parseFlightToken(
  rawToken: string,
  fallbackCarrier?: string
): { targetCarrier?: string; targetNum: string } {
  const trimmed = rawToken.trim().toUpperCase().replace(/\s+/g, '');
  const embeddedCarrierMatch = trimmed.match(
    /^(?=[A-Z0-9]*[A-Z])([A-Z0-9]{2})\d+[A-Z]?$/
  );
  const targetCarrier = embeddedCarrierMatch?.[1] ?? fallbackCarrier;
  const targetNum = cleanFlightNumber(trimmed, targetCarrier);
  return { targetCarrier, targetNum };
}

export function matchesSliceFlightFilter(
  slice: Pick<ReturnFlightSlice, 'airline' | 'flightNumber' | 'legs' | 'codeshares'>,
  filter: {
    airline?: string;
    flightNumber?: string;
    legs?: ScrapeLegInput[];
  }
): boolean {
  if (filter.legs && filter.legs.length > 0) {
    if (!slice.legs || slice.legs.length !== filter.legs.length) {
      return false;
    }

    for (let i = 0; i < filter.legs.length; i++) {
      const targetLeg = filter.legs[i];
      const actualLeg = slice.legs[i];
      const targetCarrier = normalizeAirlineCode(targetLeg.airline);
      const targetBookingCarrier = targetLeg.bookingAirline
        ? normalizeAirlineCode(targetLeg.bookingAirline)
        : null;
      const targetNum = cleanFlightNumber(
        targetLeg.flightNumber,
        targetCarrier
      );
      const carrierMatches =
        actualLeg.airline === targetCarrier ||
        (targetBookingCarrier !== null &&
          actualLeg.airline === targetBookingCarrier);

      if (
        actualLeg.origin !== targetLeg.origin ||
        actualLeg.destination !== targetLeg.destination ||
        !carrierMatches ||
        actualLeg.flightNumber !== targetNum
      ) {
        return false;
      }
    }

    return true;
  }

  if (filter.flightNumber) {
    const flightTokens = filter.flightNumber
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const codeshareList = Array.isArray(slice.codeshares)
      ? slice.codeshares
      : [];

    if (flightTokens.length > 1) {
      const parsedTokens = flightTokens.map((token, idx) =>
        parseFlightToken(token, idx === 0 ? filter.airline : undefined)
      );

      const matchesPrimaryLegs =
        Boolean(slice.legs && slice.legs.length === parsedTokens.length) &&
        parsedTokens.every(({ targetCarrier, targetNum }, i) => {
          const actualLeg = slice.legs![i];
          return (
            Boolean(targetNum) &&
            actualLeg.flightNumber === targetNum &&
            (!targetCarrier || actualLeg.airline === targetCarrier)
          );
        });

      if (matchesPrimaryLegs) {
        return true;
      }

      return codeshareList.some((alias) => {
        const aliasParts = alias
          .split('/')
          .map((p) => p.trim())
          .filter(Boolean);
        if (aliasParts.length !== parsedTokens.length) return false;
        return parsedTokens.every(({ targetCarrier, targetNum }, i) => {
          const parsedAlias = parseFlightToken(aliasParts[i]);
          return (
            Boolean(targetNum) &&
            parsedAlias.targetNum === targetNum &&
            (!targetCarrier || parsedAlias.targetCarrier === targetCarrier)
          );
        });
      });
    }

    const { targetCarrier, targetNum } = parseFlightToken(
      flightTokens[0] ?? filter.flightNumber,
      filter.airline
    );

    if (targetNum) {
      const matchesCodeshare = codeshareList.some((alias) =>
        alias
          .split('/')
          .map((part) => part.trim())
          .filter(Boolean)
          .some((part) => {
            const parsedAlias = parseFlightToken(part);
            return (
              parsedAlias.targetNum === targetNum &&
              (!targetCarrier || parsedAlias.targetCarrier === targetCarrier)
            );
          })
      );

      if (slice.legs && slice.legs.length > 0) {
        const matchesAnyLeg = slice.legs.some(
          (leg) =>
            leg.flightNumber === targetNum &&
            (!targetCarrier || leg.airline === targetCarrier)
        );
        if (!matchesAnyLeg && !matchesCodeshare) {
          return false;
        }
      } else {
        const matchesTopLevel =
          (!targetCarrier || slice.airline === targetCarrier) &&
          Boolean(slice.flightNumber && slice.flightNumber === targetNum);
        if (!matchesTopLevel && !matchesCodeshare) {
          return false;
        }
      }
    }
  } else if (filter.airline && slice.airline !== filter.airline) {
    return false;
  }

  return true;
}

export function applyScrapeFilters(
  itineraries: RouteItinerary[],
  req: ScrapeRequest
): RouteItinerary[] {
  const hasReturnSpecificFilter = Boolean(
    req.returnAirline ||
      req.returnFlightNumber ||
      (req.returnLegs && req.returnLegs.length > 0)
  );

  return filterValidItineraries(itineraries, req)
    .filter((item) => {
      if (req.maxStops !== undefined) {
        if (item.stops > req.maxStops) return false;
        if (item.returnSlice && item.returnSlice.stops > req.maxStops) {
          return false;
        }
      }

      const outboundCarriers =
        item.legs && item.legs.length > 0
          ? item.legs.map((leg) => leg.airline)
          : [item.airline];
      const returnCarriers = item.returnSlice
        ? item.returnSlice.legs && item.returnSlice.legs.length > 0
          ? item.returnSlice.legs.map((leg) => leg.airline)
          : [item.returnSlice.airline]
        : [];
      const operatingCarriers = [...outboundCarriers, ...returnCarriers];

      if (req.includedAirlines && req.includedAirlines.length > 0) {
        const allAllowed = operatingCarriers.every((code) =>
          req.includedAirlines!.includes(code)
        );
        if (!allAllowed) {
          return false;
        }
      }

      if (req.excludedAirlines && req.excludedAirlines.length > 0) {
        const hasExcluded = operatingCarriers.some((code) =>
          req.excludedAirlines!.includes(code)
        );
        if (hasExcluded) {
          return false;
        }
      }

      if (
        !matchesSliceFlightFilter(item, {
          airline: req.airline,
          flightNumber: req.flightNumber,
          legs: req.legs,
        })
      ) {
        return false;
      }

      if (hasReturnSpecificFilter) {
        if (!item.returnSlice) {
          return false;
        }
        if (
          !matchesSliceFlightFilter(item.returnSlice, {
            airline: req.returnAirline,
            flightNumber: req.returnFlightNumber,
            legs: req.returnLegs,
          })
        ) {
          return false;
        }
      }

      return true;
    })
    .map(markAirportChanges)
    .sort((a, b) => a.price - b.price);
}