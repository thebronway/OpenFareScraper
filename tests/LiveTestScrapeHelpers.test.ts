import { describe, expect, it } from 'vitest';
import { buildReturnAirportFields, buildVerificationUrls, expandDepartureDatesByFlexibility, normalizeDepartureDates, parseAirportList, parseScrapeLogToFormPreset } from '@/components/dashboard/useLiveTestScrape';

describe('v0.6.5 Live Test Scrape Helpers', () => {
  it('parses and deduplicates 1-8 IATA airport codes and flags invalid entries', () => {
    expect(parseAirportList('dca, iad, DCA, bwi')).toEqual({
      codes: ['DCA', 'IAD', 'BWI'],
      invalid: [],
    });

    expect(parseAirportList('DCA, INVALID, 12')).toEqual({
      codes: ['DCA', 'INVALID', '12'],
      invalid: ['INVALID', '12'],
    });
  });

  it('normalizes, deduplicates, sorts, and caps departureDates at 7', () => {
    const dates = normalizeDepartureDates([
      '2027-05-15',
      '2027-05-10',
      '2027-05-15',
      'bad-date',
      '2027-05-11',
      '2027-05-12',
      '2027-05-13',
      '2027-05-14',
      '2027-05-16',
      '2027-05-17',
    ]);
    expect(dates).toEqual([
      '2027-05-10',
      '2027-05-11',
      '2027-05-12',
      '2027-05-13',
      '2027-05-14',
      '2027-05-15',
      '2027-05-16',
    ]);
  });

  it('builds both Google Flights and KAYAK verification URLs with passengers, bags, and multi-date windows', () => {
    const { googleFlightsUrl, kayakUrl } = buildVerificationUrls({
      origin: 'JFK, EWR',
      destination: 'LHR',
      departureDates: ['2027-06-10', '2027-06-12'],
      cabinClass: 'economy',
      fareTier: 'Standard',
      currency: 'USD',
      passengers: 2,
      carryOnBags: 1,
      checkedBags: 1,
      maxStops: '0',
    });

    expect(googleFlightsUrl).toContain('https://www.google.com/travel/flights/search');
    expect(googleFlightsUrl).toContain('tfu=EgYIABABGAA');
    expect(kayakUrl).toBe(
      'https://www.kayak.com/flights/JFK,EWR-LHR/2027-06-11-flexible-1day/economy/2adults?sort=price_a&fs=cfc%3D1%3Bbfc%3D1%3Bstops%3D%7E0'
    );
  });

  it('builds round-trip verification URLs and rejects returnDate earlier than departureDate', () => {
    const validRt = buildVerificationUrls({
      origin: 'DCA',
      destination: 'LAX',
      tripType: 'round_trip',
      departureDates: ['2027-06-10'],
      returnDate: '2027-06-17',
      cabinClass: 'economy',
      fareTier: 'Standard',
      currency: 'USD',
      passengers: 2,
      carryOnBags: 1,
      checkedBags: 0,
      maxStops: '',
    });

    expect(validRt.googleFlightsUrl).toContain(
      'https://www.google.com/travel/flights/search'
    );
    expect(validRt.kayakUrl).toBe(
      'https://www.kayak.com/flights/DCA-LAX/2027-06-10/2027-06-17/economy/2adults?sort=price_a&fs=cfc%3D1'
    );

    const invalidRt = buildVerificationUrls({
      origin: 'DCA',
      destination: 'LAX',
      tripType: 'round_trip',
      departureDates: ['2027-06-10'],
      returnDate: '2027-06-05',
      cabinClass: 'economy',
      fareTier: 'Standard',
      currency: 'USD',
      passengers: 1,
      carryOnBags: 0,
      checkedBags: 0,
      maxStops: '',
    });
    expect(invalidRt).toEqual({ googleFlightsUrl: null, kayakUrl: null });

    // Option B: expandDepartureDatesByFlexibility expands ±3 on one-way (7 dates) and locks round-trip to 1 exact date
    expect(
      expandDepartureDatesByFlexibility('2027-06-10', 'pm3', 'one_way')
    ).toEqual([
      '2027-06-07',
      '2027-06-08',
      '2027-06-09',
      '2027-06-10',
      '2027-06-11',
      '2027-06-12',
      '2027-06-13',
    ]);
    expect(
      expandDepartureDatesByFlexibility('2027-06-10', 'before1', 'one_way')
    ).toEqual(['2027-06-09', '2027-06-10']);
    expect(
      expandDepartureDatesByFlexibility('2027-06-10', 'before3', 'one_way')
    ).toEqual(['2027-06-07', '2027-06-08', '2027-06-09', '2027-06-10']);
    expect(
      expandDepartureDatesByFlexibility('2027-06-10', 'pm3', 'round_trip')
    ).toEqual(['2027-06-10']);

    // Reject >7-day span on one-way verification URL builder
    expect(
      buildVerificationUrls({
        origin: 'JFK',
        destination: 'LHR',
        tripType: 'one_way',
        departureDates: ['2027-06-10', '2027-06-20'],
        cabinClass: 'economy',
        fareTier: 'Standard',
        currency: 'USD',
        passengers: 1,
        carryOnBags: 0,
        checkedBags: 0,
        maxStops: '',
      })
    ).toEqual({ googleFlightsUrl: null, kayakUrl: null });
  });

  it('returns null verification URLs when route or dates are invalid', () => {
    const result = buildVerificationUrls({
      origin: 'INVALID',
      destination: 'LAX',
      departureDates: ['2027-06-10'],
      cabinClass: 'economy',
      fareTier: 'Standard',
      currency: 'USD',
      passengers: 1,
      carryOnBags: 0,
      checkedBags: 0,
      maxStops: '',
    });
    expect(result).toEqual({ googleFlightsUrl: null, kayakUrl: null });
  });

  it('maps one-way and round-trip ScrapeLogEntry rows into LiveTestScrape presets', () => {
    const oneWayPreset = parseScrapeLogToFormPreset({
      id: 1,
      apiKeyId: null,
      provider: 'kayak',
      route: 'CDG -> LAS',
      flightNumber: null,
      departureDate: '2027-03-04,2027-03-05,2027-03-06',
      returnDate: null,
      cabinClass: 'economy',
      fareTier: 'Standard',
      passengers: 2,
      carryOnBags: 1,
      checkedBags: 1,
      status: 'Success',
      statusCode: 200,
      itineraryCount: 12,
      lowestPrice: 571,
      currency: 'USD',
      errorMessage: null,
      durationMs: 4200,
      pageLoads: 1,
      queriedAt: '2026-12-14T14:00:00Z',
    });

    expect(oneWayPreset).toMatchObject({
      tripType: 'one_way',
      origin: 'CDG',
      destination: 'LAS',
      departureDate: '2027-03-05',
      dateFlexibility: 'pm1',
      cabinClass: 'economy',
      fareTier: 'Standard',
      currency: 'USD',
      provider: 'kayak',
      passengers: 2,
      carryOnBags: 1,
      checkedBags: 1,
      airline: '',
      flightNumber: '',
    });

    const roundTripPreset = parseScrapeLogToFormPreset({
      id: 2,
      apiKeyId: 1,
      provider: 'google',
      route: 'DCA,IAD <-> LAX',
      flightNumber: 'UA219/UA1283 <-> UA400',
      departureDate: '2027-04-10',
      returnDate: '2027-04-17',
      cabinClass: 'business',
      fareTier: 'Basic',
      passengers: 1,
      carryOnBags: 0,
      checkedBags: 0,
      status: 'SoldOut',
      statusCode: 200,
      itineraryCount: 0,
      lowestPrice: null,
      currency: 'EUR',
      errorMessage: null,
      durationMs: 5100,
      pageLoads: 1,
      queriedAt: '2026-12-14T14:05:00Z',
    });

    expect(roundTripPreset).toMatchObject({
      tripType: 'round_trip',
      origin: 'DCA,IAD',
      destination: 'LAX',
      departureDate: '2027-04-10',
      dateFlexibility: 'exact',
      returnDate: '2027-04-17',
      cabinClass: 'business',
      fareTier: 'Basic',
      currency: 'EUR',
      provider: 'google',
      flightNumber: 'UA219,UA1283',
      returnFlightNumber: 'UA400',
    });
  });

  it('sends return airports only when filled in and builds matching verification URLs', () => {
    expect(buildReturnAirportFields('', ' ')).toEqual({});
    expect(buildReturnAirportFields('flr, psa', 'LCY')).toEqual({
      returnOrigin: ['FLR', 'PSA'],
      returnDestination: 'LCY',
    });

    const trip = {
      origin: 'LHR',
      destination: 'FLR',
      tripType: 'round_trip' as const,
      departureDates: ['2027-03-10'],
      returnDate: '2027-03-17',
      returnDestination: 'lcy',
      cabinClass: 'economy' as const,
      fareTier: 'Standard' as const,
      currency: 'USD',
      passengers: 1,
      carryOnBags: 0,
      checkedBags: 0,
      maxStops: '',
    };
    expect(buildVerificationUrls(trip).kayakUrl).toBe(
      'https://www.kayak.com/flights/LHR-FLR/2027-03-10/FLR-LCY/2027-03-17/economy/1adults?sort=price_a'
    );
    expect(
      buildVerificationUrls({ ...trip, airline: 'ba', flightNumber: '520', returnAirline: 'BA' }).kayakUrl
    ).toBe(
      'https://www.kayak.com/flights/LHR,LCY-FLR/2027-03-10/2027-03-17/economy/1adults?sort=price_a&fs=airlines%3DBA'
    );
    expect(buildVerificationUrls({ ...trip, returnDestination: 'LONDON' }).kayakUrl).toBeNull();
    expect(buildVerificationUrls({ ...trip, tripType: 'one_way' }).kayakUrl).toBe(
      'https://www.kayak.com/flights/LHR-FLR/2027-03-10/economy/1adults?sort=price_a'
    );
  });

  it('restores return airports when a logged search is re-run', () => {
    const log = {
      id: 3,
      apiKeyId: null,
      provider: 'kayak' as const,
      route: 'LHR,LGW -> FLR / FLR -> LCY',
      flightNumber: 'BA520 <-> BA3280',
      departureDate: '2027-03-10',
      returnDate: '2027-03-17',
      cabinClass: 'economy',
      fareTier: 'Standard',
      passengers: 1,
      carryOnBags: 0,
      checkedBags: 0,
      status: 'Success' as const,
      statusCode: 200,
      itineraryCount: 1,
      lowestPrice: 222,
      currency: 'USD',
      errorMessage: null,
      durationMs: 4200,
      pageLoads: 1,
      queriedAt: '2026-12-20T16:00:00Z',
    };
    expect(parseScrapeLogToFormPreset(log)).toMatchObject({
      tripType: 'round_trip',
      origin: 'LHR,LGW',
      destination: 'FLR',
      returnOrigin: '',
      returnDestination: 'LCY',
      flightNumber: 'BA520',
      returnFlightNumber: 'BA3280',
    });
    expect(parseScrapeLogToFormPreset({ ...log, route: 'LHR -> FLR / PSA -> LHR' })).toMatchObject({
      returnOrigin: 'PSA',
      returnDestination: '',
    });
    expect(parseScrapeLogToFormPreset({ ...log, route: 'LHR <-> FLR' })).toMatchObject({
      origin: 'LHR',
      destination: 'FLR',
      returnOrigin: '',
      returnDestination: '',
    });
  });
});
