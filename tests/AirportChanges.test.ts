import { describe, expect, it } from 'vitest';
import { findAirportChanges, markAirportChanges } from '@/scraper/airportChanges';
import { parseGoogleStructuredPayload } from '@/scraper/google/googleDs1Parser';
import { applyScrapeFilters } from '@/scraper/itineraryFilter';
import { getItineraryRejectReason } from '@/scraper/itineraryValidator';
import type { RouteItinerary, RouteSegment, ScrapeRequest } from '@/types';
import { buildOpenApiSpec } from '@/utils/openapi';

const req: ScrapeRequest = {
  origin: 'DEN',
  destination: ['DCA', 'IAD', 'BWI'],
  departureDate: '2027-05-30',
  cabinClass: 'economy',
  fareTier: 'Standard',
  currency: 'USD',
  passengers: 1,
};

function leg(
  flight: string,
  from: string,
  to: string,
  dep: [number, number],
  arr: [number, number],
  day = 30
) {
  const l = new Array(23).fill(null);
  l[3] = from;
  l[6] = to;
  l[8] = dep;
  l[10] = arr;
  l[11] = 200;
  l[20] = [2027, 5, day];
  l[21] = [2027, 5, day];
  l[22] = ['UA', flight, null, 'United Airlines'];
  return l;
}

/** UA 1493 DEN→LGA, then UA 411 from EWR, as Google sent it on 2026-12-21. */
function lgaToEwrTuple(secondDep: [number, number]) {
  const legs = [leg('1493', 'DEN', 'LGA', [8, 15], [13, 51]), leg('411', 'EWR', 'IAD', secondDep, [20, 33])];
  const summary = [['UA'], ['United Airlines'], legs, 'DEN', [2027, 5, 30], [8, 15], 'IAD', [2027, 5, 30], [20, 33], 618];
  return [summary, [[null, 378]]];
}

const segment = (from: string, to: string, dep: string, arr: string): RouteSegment => ({
  airline: 'UA',
  flightNumber: '100',
  origin: from,
  destination: to,
  departureTime: dep,
  arrivalTime: arr,
  durationMinutes: 120,
});

describe('Connections that change airports', () => {
  it('lists each connection where the next leg leaves from a different airport', () => {
    expect(
      findAirportChanges([
        segment('DEN', 'LGA', '2027-05-30 08:15', '2027-05-30 13:51'),
        segment('EWR', 'ORD', '2027-05-30 19:00', '2027-05-30 20:30'),
        segment('ORD', 'IAD', '2027-05-30 21:30', '2027-05-31 00:30'),
      ])
    ).toEqual([{ arrive: 'LGA', depart: 'EWR' }]);
    expect(findAirportChanges(undefined)).toEqual([]);
  });

  it('keeps a priced Google flight that lands at LGA and leaves from EWR, and marks it', () => {
    const parsed = parseGoogleStructuredPayload([JSON.stringify([lgaToEwrTuple([19, 0])])], req);
    expect(parsed).toHaveLength(1);

    const [result] = applyScrapeFilters(parsed, req);
    expect(result.price).toBe(378);
    expect(result.airportChanges).toEqual([{ arrive: 'LGA', depart: 'EWR' }]);
  });

  it('still rejects a change of airport when the next leg leaves before the previous one lands', () => {
    const parsed = parseGoogleStructuredPayload([JSON.stringify([lgaToEwrTuple([12, 0])])], req);
    expect(parsed).toHaveLength(0);
  });

  it('leaves flights without an airport change unmarked', () => {
    const item = {
      legs: [
        segment('DEN', 'ORD', '2027-05-30 08:15', '2027-05-30 11:00'),
        segment('ORD', 'IAD', '2027-05-30 12:00', '2027-05-30 15:00'),
      ],
    } as RouteItinerary;
    expect(markAirportChanges(item)).not.toHaveProperty('airportChanges');
  });

  it('marks the return flight separately', () => {
    const item = {
      legs: [segment('DEN', 'IAD', '2027-05-30 08:15', '2027-05-30 14:00')],
      returnSlice: {
        legs: [
          segment('IAD', 'EWR', '2027-06-05 08:00', '2027-06-05 09:00'),
          segment('LGA', 'DEN', '2027-06-05 13:00', '2027-06-05 15:30'),
        ],
      },
    } as RouteItinerary;
    const marked = markAirportChanges(item);
    expect(marked).not.toHaveProperty('airportChanges');
    expect(marked.returnSlice?.airportChanges).toEqual([{ arrive: 'EWR', depart: 'LGA' }]);
  });

  it('rejects a broken chain whose times cannot be read', () => {
    const item = {
      price: 300,
      totalPrice: 300,
      airline: 'UA',
      origin: 'DEN',
      destination: 'IAD',
      departureTime: '2027-05-30 08:15',
      arrivalTime: '2027-05-30 20:33',
      durationMinutes: 618,
      legs: [segment('DEN', 'LGA', '2027-05-30 08:15', 'unknown'), segment('EWR', 'IAD', '2027-05-30 19:00', '2027-05-30 20:33')],
    } as RouteItinerary;
    expect(getItineraryRejectReason(item, req)).toBe('leg_chain');
  });

  it('is documented in the API spec on flights and return flights', () => {
    const schemas = buildOpenApiSpec().components.schemas;
    expect(schemas.AirportChange.required).toEqual(['arrive', 'depart']);
    expect(schemas.RouteItinerary.properties.airportChanges.items.$ref).toBe('#/components/schemas/AirportChange');
    expect(schemas.ReturnFlightSlice.properties.airportChanges.items.$ref).toBe('#/components/schemas/AirportChange');
  });
});
