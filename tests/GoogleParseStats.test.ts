import { describe, expect, it } from 'vitest';
import { summarizeAttempt, summarizeDrops } from '@/components/dashboard/scrapeTraceSummary';
import { parseGoogleStructuredPayload } from '@/scraper/google/googleDs1Parser';
import { createGoogleParseStats, MAX_DROP_SAMPLES_PER_REASON } from '@/scraper/google/googleParseStats';
import type { GoogleAttemptTrace } from '@/scraper/google/googleScrapeTrace';
import { getItineraryRejectReason, isValidItinerary } from '@/scraper/itineraryValidator';
import type { RouteItinerary, ScrapeRequest } from '@/types';

const req: ScrapeRequest = {
  origin: 'DCA',
  destination: 'LAX',
  departureDate: '2027-04-10',
  cabinClass: 'economy',
  fareTier: 'Standard',
  currency: 'USD',
  passengers: 1,
};

function tuple(
  flightNum: string,
  price: number | null,
  opts: { date?: [number, number, number]; origin?: string; departHour?: number } = {}
) {
  const date = opts.date ?? [2027, 4, 10];
  const origin = opts.origin ?? 'DCA';
  const hour = opts.departHour ?? 8;
  const leg = new Array(23).fill(null);
  leg[3] = origin;
  leg[6] = 'LAX';
  leg[8] = [hour, 30];
  leg[10] = [hour + 3, 45];
  leg[11] = 375;
  leg[20] = date;
  leg[21] = date;
  leg[22] = ['UA', flightNum, null, 'United Airlines'];
  const summary = [['UA'], ['United Airlines'], [leg], origin, date, [hour, 30], 'LAX', date, [hour + 3, 45], 375];
  return [summary, price === null ? [] : [[null, price]]];
}

const payload = (...tuples: unknown[]) => JSON.stringify(tuples);

describe('Google parse counts', () => {
  it('counts flights read and kept, and returns the same flights as a parse without counts', () => {
    const p = payload(tuple('100', 199), tuple('200', 249, { departHour: 10 }));
    const stats = createGoogleParseStats();
    const withStats = parseGoogleStructuredPayload([p], req, undefined, stats);
    const without = parseGoogleStructuredPayload([p], req);

    expect(withStats).toEqual(without);
    expect(stats).toMatchObject({ read: 2, kept: 2, skipped: {}, rejected: {}, samples: [] });
  });

  it('reports a flight with no price as skipped, with an example showing no price', () => {
    const stats = createGoogleParseStats();
    const parsed = parseGoogleStructuredPayload(
      [payload(tuple('100', 199), tuple('300', null, { departHour: 14 }))],
      req,
      undefined,
      stats
    );

    expect(parsed).toHaveLength(1);
    expect(stats.read).toBe(2);
    expect(stats.kept).toBe(1);
    expect(stats.skipped).toEqual({ no_price: 1 });
    expect(stats.samples).toEqual([
      {
        stage: 'skipped',
        reason: 'no_price',
        airline: 'UA',
        flightNumber: '300',
        origin: 'DCA',
        destination: 'LAX',
        departureTime: '2027-04-10 14:30',
        arrivalTime: '2027-04-10 17:45',
        price: null,
        stops: 0,
      },
    ]);
  });

  it('tells duplicates within one response from repeats across responses', () => {
    const first = payload(tuple('100', 199), tuple('100', 199));
    const second = payload(tuple('100', 199));
    const stats = createGoogleParseStats();
    const parsed = parseGoogleStructuredPayload([first, second], req, undefined, stats);

    expect(parsed).toHaveLength(1);
    expect(stats.read).toBe(3);
    expect(stats.duplicates).toEqual({ samePayload: 1, otherPayload: 1 });
    // Only same-response duplicates get an example, with the price Google showed
    expect(stats.samples).toHaveLength(1);
    expect(stats.samples[0]).toMatchObject({ stage: 'duplicate', reason: 'same_payload', price: 199 });
  });

  it('records which check a flight failed, with its price', () => {
    const stats = createGoogleParseStats();
    parseGoogleStructuredPayload(
      [payload(tuple('100', 199, { date: [2027, 4, 11] }), tuple('200', 249, { origin: 'BWI' }))],
      req,
      undefined,
      stats
    );

    expect(stats.kept).toBe(0);
    expect(stats.rejected).toEqual({ date: 1, airport: 1 });
    expect(stats.samples.map((s) => [s.reason, s.price])).toEqual([
      ['date', 199],
      ['airport', 249],
    ]);
  });

  it('shows the legs of a flight that fails a leg check', () => {
    const t = tuple('1493', 378);
    const summary = t[0] as unknown[];
    const first = (summary[2] as unknown[][])[0];
    const second = [...first];
    first[6] = 'EWR';
    second[3] = 'LGA';
    second[22] = ['UA', '900', null, 'United Airlines'];
    summary[2] = [first, second];
    const stats = createGoogleParseStats();
    parseGoogleStructuredPayload([payload(t)], req, undefined, stats);

    expect(stats.rejected).toEqual({ leg_chain: 1 });
    expect(stats.samples[0].legs).toEqual([
      'UA 1493 DCA→EWR 2027-04-10 08:30 → 2027-04-10 11:45',
      'UA 900 LGA→LAX 2027-04-10 08:30 → 2027-04-10 11:45',
    ]);
  });

  it(`keeps at most ${MAX_DROP_SAMPLES_PER_REASON} examples for each reason but counts them all`, () => {
    const priceless = Array.from({ length: 6 }, (_, i) => tuple(String(400 + i), null, { departHour: 6 + i }));
    const stats = createGoogleParseStats();
    parseGoogleStructuredPayload([payload(...priceless)], req, undefined, stats);

    expect(stats.skipped.no_price).toBe(6);
    expect(stats.samples).toHaveLength(MAX_DROP_SAMPLES_PER_REASON);
  });
});

describe('Validity check reasons', () => {
  const valid: RouteItinerary = {
    airline: 'UA',
    airlineName: 'United Airlines',
    flightNumber: '100',
    origin: 'DCA',
    destination: 'LAX',
    price: 199,
    totalPrice: 199,
    departureTime: '2027-04-10 08:30',
    arrivalTime: '2027-04-10 11:45',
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
        flightNumber: '100',
        origin: 'DCA',
        destination: 'LAX',
        departureTime: '2027-04-10 08:30',
        arrivalTime: '2027-04-10 11:45',
        durationMinutes: 375,
      },
    ],
  };

  it('returns null for a valid flight, matching isValidItinerary', () => {
    expect(getItineraryRejectReason(valid, req)).toBeNull();
    expect(isValidItinerary(valid, req)).toBe(true);
  });

  it('names the first check a flight fails', () => {
    const legs = valid.legs ?? [];
    expect(getItineraryRejectReason({ ...valid, price: 0 }, req)).toBe('price');
    expect(getItineraryRejectReason({ ...valid, destination: 'SFO' }, req)).toBe('airport');
    expect(getItineraryRejectReason({ ...valid, departureTime: '2027-04-11 08:30' }, req)).toBe('date');
    expect(getItineraryRejectReason({ ...valid, legs: [{ ...legs[0], flightNumber: '' }] }, req)).toBe(
      'leg_flight_number'
    );
    expect(getItineraryRejectReason({ ...valid, legs: [{ ...legs[0], destination: 'SAN' }] }, req)).toBe(
      'leg_endpoints'
    );
    expect(isValidItinerary({ ...valid, price: 0 }, req)).toBe(false);
  });
});

describe('Search Trace drop summary', () => {
  const base = {
    kind: 'primary',
    number: 1,
    startMs: 0,
    totalMs: 4200,
    freshBrowser: false,
    httpStatus: 200,
    firstResultsMs: 1800,
    navigateMs: 900,
    pageState: 'results',
    cardsInitial: 25,
    cardsFinal: 301,
    moreButtonsAtEnd: 0,
    payloads: { shopping: 1, accepted: 1, errors: 0, errorSample: null, other: 0, embedded: true },
    counts: { embedded: 24, initial: 24, afterFareTier: null, afterBags: null, final: 297 },
    fareTier: { enforced: true, uiActivated: false, domStandard: true },
    bagsUpdated: false,
    expand: { skipped: null, buttonsSeen: 1, clicked: true, requestSent: true, newPayloads: 1, ms: 3000 },
    retryReason: null,
  } satisfies GoogleAttemptTrace;

  it('shows nothing extra for traces stored before version 2', () => {
    expect(summarizeDrops(base)).toEqual([]);
    expect(summarizeAttempt(base)).toContain('cards 25 → 301 ·');
  });

  it('shows the counts, cards without a price, and one line per example', () => {
    const a: GoogleAttemptTrace = {
      ...base,
      cardsWithoutPrice: 3,
      drops: {
        read: 324,
        skipped: { no_price: 2 },
        duplicates: { samePayload: 1, otherPayload: 24 },
        rejected: { leg_flight_number: 0 },
        kept: 297,
        samples: [
          {
            stage: 'skipped',
            reason: 'no_price',
            airline: 'UA',
            flightNumber: '300',
            origin: 'DCA',
            destination: 'LAX',
            departureTime: '2027-04-10 14:30',
            arrivalTime: '2027-04-10 17:45',
            price: null,
            stops: 1,
          },
        ],
      },
    };

    expect(summarizeAttempt(a)).toContain('cards 25 → 301 (3 without a price)');
    expect(summarizeDrops(a)).toEqual([
      '↳ read 324 from Google · kept 297 · skipped: no price 2 · duplicates: 1 in one response, 24 across responses',
      '↳ example · skipped: no price · UA 300 · DCA→LAX · 2027-04-10 14:30 → 2027-04-10 17:45 · 1 stop · no price',
    ]);
  });
});
