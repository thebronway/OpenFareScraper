import { describe, expect, it } from 'vitest';
import { parseGoogleStructuredPayload } from '@/scraper/google/googleDs1Parser';
import { applyScrapeFilters } from '@/scraper/itineraryFilter';
import { isValidItinerary } from '@/scraper/itineraryValidator';
import type { RouteItinerary, ScrapeRequest } from '@/types';

function makeGoogleTuple(
  dateTuple: [number, number, number],
  flightNum: string,
  rawGroupPrice: number
) {
  const leg = new Array(23).fill(null);
  leg[3] = 'DCA';
  leg[6] = 'LAX';
  leg[8] = [8, 30];
  leg[10] = [11, 45];
  leg[11] = 375;
  leg[20] = dateTuple;
  leg[21] = dateTuple;
  leg[22] = ['UA', flightNum, null, 'United Airlines'];

  const summary = [
    ['UA'],
    ['United Airlines'],
    [leg],
    'DCA',
    dateTuple,
    [8, 30],
    'LAX',
    dateTuple,
    [11, 45],
    375,
  ];
  const priceBlock = [[null, rawGroupPrice]];
  return [summary, priceBlock];
}

describe('v0.6.3 Google Flights Per-Person Price Normalization', () => {
  it('divides raw Google group price by passengers and exposes totalPrice', () => {
    const req: ScrapeRequest = {
      origin: 'DCA',
      destination: 'LAX',
      departureDate: '2027-04-10',
      departureDates: ['2027-04-10'],
      cabinClass: 'economy',
      fareTier: 'Standard',
      currency: 'USD',
      passengers: 3,
    };

    const payload = JSON.stringify([makeGoogleTuple([2027, 4, 10], '219', 897)]);
    const parsed = parseGoogleStructuredPayload([payload], req, '2027-04-10');

    expect(parsed).toHaveLength(1);
    expect(parsed[0].price).toBe(299);
    expect(parsed[0].totalPrice).toBe(897);
    expect(parsed[0].provider).toBe('google');
  });

  it('keeps price and totalPrice equal for 1 passenger', () => {
    const req: ScrapeRequest = {
      origin: 'DCA',
      destination: 'LAX',
      departureDate: '2027-04-10',
      cabinClass: 'economy',
      fareTier: 'Standard',
      currency: 'USD',
      passengers: 1,
    };

    const payload = JSON.stringify([makeGoogleTuple([2027, 4, 10], '219', 249)]);
    const parsed = parseGoogleStructuredPayload([payload], req);

    expect(parsed).toHaveLength(1);
    expect(parsed[0].price).toBe(249);
    expect(parsed[0].totalPrice).toBe(249);
  });
});

describe('v0.6.3 Multi-Date Validation & Aggregation', () => {
  it('accepts itineraries matching any date in departureDates[] and rejects off-date itineraries', () => {
    const req: ScrapeRequest = {
      origin: 'DCA',
      destination: 'LAX',
      departureDate: '2027-04-10',
      departureDates: ['2027-04-10', '2027-04-12'],
      cabinClass: 'economy',
      fareTier: 'Standard',
      currency: 'USD',
      passengers: 2,
    };

    const makeItem = (date: string, price: number): RouteItinerary => ({
      airline: 'UA',
      airlineName: 'United Airlines',
      flightNumber: '219',
      origin: 'DCA',
      destination: 'LAX',
      price,
      totalPrice: price * 2,
      departureTime: `${date} 08:30`,
      arrivalTime: `${date} 11:45`,
      duration: '6h 15m',
      durationMinutes: 375,
      stops: 0,
      isNonstop: true,
      layoverAirports: [],
      maxLayoverMinutes: null,
      provider: 'google',
      legs: [
        {
          airline: 'UA',
          flightNumber: '219',
          origin: 'DCA',
          destination: 'LAX',
          departureTime: `${date} 08:30`,
          arrivalTime: `${date} 11:45`,
          durationMinutes: 375,
        },
      ],
    });

    const day1 = makeItem('2027-04-10', 310);
    const day2 = makeItem('2027-04-12', 265);
    const offDate = makeItem('2027-04-15', 199);

    expect(isValidItinerary(day1, req)).toBe(true);
    expect(isValidItinerary(day2, req)).toBe(true);
    expect(isValidItinerary(offDate, req)).toBe(false);

    const filtered = applyScrapeFilters([day1, offDate, day2], req);
    expect(filtered).toHaveLength(2);
    expect(filtered[0].price).toBe(265);
    expect(filtered[0].departureTime).toBe('2027-04-12 08:30');
    expect(filtered[1].price).toBe(310);
  });

  it('validates and filters paired round-trip returnSlice by returnDate, returnFlightNumber, and codeshares', () => {
    const rtReq: ScrapeRequest = {
      origin: 'DCA',
      destination: 'LAX',
      departureDate: '2027-04-10',
      departureDates: ['2027-04-10'],
      returnDate: '2027-04-17',
      cabinClass: 'economy',
      fareTier: 'Standard',
      currency: 'USD',
      flightNumber: 'AA3283',
      returnFlightNumber: 'AA2971',
    };

    const matchingPair: RouteItinerary = {
      airline: 'AA',
      airlineName: 'American Airlines',
      flightNumber: '3283',
      origin: 'DCA',
      destination: 'LAX',
      price: 567,
      totalPrice: 567,
      departureTime: '2027-04-10 16:59',
      arrivalTime: '2027-04-10 19:51',
      duration: '5h 52m',
      durationMinutes: 352,
      stops: 0,
      isNonstop: true,
      layoverAirports: [],
      maxLayoverMinutes: null,
      provider: 'google',
      returnSlice: {
        airline: 'AA',
        airlineName: 'American Airlines',
        flightNumber: '2971',
        origin: 'LAX',
        destination: 'DCA',
        departureTime: '2027-04-17 12:32',
        arrivalTime: '2027-04-17 20:35',
        duration: '5h 3m',
        durationMinutes: 303,
        stops: 0,
        isNonstop: true,
        layoverAirports: [],
        maxLayoverMinutes: null,
      },
    };

    const wrongReturnFlight: RouteItinerary = {
      ...matchingPair,
      price: 542,
      returnSlice: {
        ...matchingPair.returnSlice!,
        flightNumber: '1763',
      },
    };

    const wrongReturnDate: RouteItinerary = {
      ...matchingPair,
      returnSlice: {
        ...matchingPair.returnSlice!,
        departureTime: '2027-04-18 12:32',
        arrivalTime: '2027-04-18 20:35',
      },
    };

    expect(isValidItinerary(matchingPair, rtReq)).toBe(true);
    expect(isValidItinerary(wrongReturnDate, rtReq)).toBe(false);

    const filtered = applyScrapeFilters(
      [wrongReturnFlight, wrongReturnDate, matchingPair],
      rtReq
    );
    expect(filtered).toHaveLength(1);
    expect(filtered[0].price).toBe(567);
    expect(filtered[0].returnSlice?.flightNumber).toBe('2971');
  });
});