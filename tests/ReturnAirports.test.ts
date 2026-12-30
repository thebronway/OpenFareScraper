import type { Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { buildGoogleFlightsUrl } from '@/scraper/google/googleUrlBuilder';
import { isValidItinerary } from '@/scraper/itineraryValidator';
import { parseKayakItinerariesFromDom } from '@/scraper/kayak/kayakDomParser';
import { parseKayakPollPayloads } from '@/scraper/kayak/kayakPollParser';
import { getEnabledKayakTiers } from '@/scraper/kayak/kayakProviderClassifier';
import { buildKayakUrl } from '@/scraper/kayak/kayakUrlBuilder';
import { resolveRoutingDecision } from '@/scraper/scrapeOrchestrator';
import type { ScrapeRequest } from '@/types';
import { buildOpenApiSpec } from '@/utils/openapi';
import { formatRouteLabel, hasDifferentReturnAirports } from '@/utils/tripAirports';
import { scrapeRequestSchema } from '@/utils/validation';

const roundTrip: ScrapeRequest = {
  origin: 'LHR',
  destination: 'FLR',
  departureDate: '2027-03-10',
  departureDates: ['2027-03-10'],
  returnDate: '2027-03-17',
  cabinClass: 'economy',
  fareTier: 'Standard',
  currency: 'USD',
};
const toLcy: ScrapeRequest = { ...roundTrip, returnDestination: 'LCY' };
const enabledTiers = getEnabledKayakTiers({ allowMajorOtas: false, allowOtherOtas: false });

function parseIssues(body: Record<string, unknown>): string[] {
  const parsed = scrapeRequestSchema.safeParse(body);
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
}

function leg(id: string, origin: string, destination: string, date: string) {
  return {
    segment: {
      airline: 'BA',
      flightNumber: id,
      origin,
      destination,
      departure: `${date}T08:00:00`,
      arrival: `${date}T11:00:00`,
      duration: 120,
    },
    leg: {
      origin,
      destination,
      departure: `${date}T08:00:00`,
      arrival: `${date}T11:00:00`,
      duration: 120,
      stops: 0,
      segments: [`s${id}`],
    },
  };
}

function kayakPage(text: string): Page {
  return { evaluate: async () => [{ text }] } as unknown as Page;
}

describe('v0.7.9 return flights with different airports', () => {
  it('validates return airports and return legs against them', () => {
    const parsed = scrapeRequestSchema.parse({ ...roundTrip, returnDestination: ' lcy ' });
    expect(parsed.returnDestination).toBe('LCY');
    expect(parsed.returnOrigin).toBeUndefined();

    const { returnDate: _returnDate, ...oneWay } = roundTrip;
    expect(parseIssues({ ...oneWay, returnDestination: 'LCY' }).join()).toContain(
      'returnDate is required when returnOrigin or returnDestination'
    );
    expect(parseIssues({ ...roundTrip, returnOrigin: 'FLRX' })).not.toHaveLength(0);

    const returnLegs = [
      { airline: 'KL', flightNumber: '1652', origin: 'FLR', destination: 'AMS' },
      { airline: 'KL', flightNumber: '989', origin: 'AMS', destination: 'LCY' },
    ];
    expect(parseIssues({ ...toLcy, returnLegs })).toEqual([]);
    expect(parseIssues({ ...roundTrip, returnLegs }).join()).toContain(
      'must match requested origin'
    );
    expect(
      parseIssues({ ...roundTrip, returnDestination: 'LGW', returnLegs }).join()
    ).toContain('must match requested returnDestination');
  });

  it('treats a plain reversal as an ordinary round trip', () => {
    const multi = { ...roundTrip, origin: ['LHR', 'LGW'] };
    const reversed = { ...multi, returnOrigin: 'FLR', returnDestination: ['LGW', 'LHR'] };
    expect(hasDifferentReturnAirports(reversed)).toBe(false);
    expect(buildKayakUrl(reversed)).toBe(buildKayakUrl(multi));
    expect(hasDifferentReturnAirports(toLcy)).toBe(true);
    expect(hasDifferentReturnAirports({ ...toLcy, returnDate: undefined })).toBe(false);
  });

  it('labels the route in the scrape log', () => {
    expect(formatRouteLabel({ ...roundTrip, returnDate: undefined })).toBe('LHR -> FLR');
    expect(formatRouteLabel(roundTrip)).toBe('LHR <-> FLR');
    expect(formatRouteLabel(toLcy)).toBe('LHR -> FLR / FLR -> LCY');
  });

  it('builds the multi-city Google address verified against live results', () => {
    const tfs = (req: ScrapeRequest, selected = false) =>
      new URL(
        buildGoogleFlightsUrl(
          req,
          selected
            ? {
                selectedOutboundLegs: [
                  { origin: 'LHR', destination: 'FLR', date: '2027-03-10', airline: 'BA', flightNumber: '520' },
                ],
              }
            : undefined
        )
      ).searchParams.get('tfs');

    expect(tfs(toLcy)).toBe(
      'CBwQAhoeEgoyMDI3LTAzLTEwagcIARIDTEhScgcIARIDRkxSGh4SCjIwMjctMDMtMTdqBwgBEgNGTFJyBwgBEgNMQ1lAAUgByAEBmAED'
    );
    expect(tfs(toLcy, true)).toBe(
      'CBwQAho_EgoyMDI3LTAzLTEwIh8KA0xIUhIKMjAyNy0wMy0xMBoDRkxSKgJCQTIDNTIwagcIARIDTEhScgcIARIDRkxSGh4SCjIwMjctMDMtMTdqBwgBEgNGTFJyBwgBEgNMQ1lAAUgByAEBmAED'
    );
    expect(tfs(roundTrip)?.endsWith('mAEB')).toBe(true);
  });

  it('builds KAYAK addresses for both trip shapes', () => {
    expect(new URL(buildKayakUrl(toLcy)).pathname).toBe(
      '/flights/LHR-FLR/2027-03-10/FLR-LCY/2027-03-17/economy/1adults'
    );
    expect(new URL(buildKayakUrl(roundTrip)).pathname).toBe(
      '/flights/LHR-FLR/2027-03-10/2027-03-17/economy/1adults'
    );
  });

  it('searches KAYAK as a round trip when one airline is named both ways', () => {
    const ba = { airline: 'BA', flightNumber: '520', returnAirline: 'BA', returnFlightNumber: '3280' };
    const address = (req: ScrapeRequest) => {
      const url = new URL(buildKayakUrl(req));
      return `${url.pathname}?${url.searchParams.get('fs') ?? ''}`;
    };
    const combined = '/flights/LHR,LCY-FLR/2027-03-10/2027-03-17/economy/1adults?airlines=BA';
    const multiCity = '/flights/LHR-FLR/2027-03-10/FLR-LCY/2027-03-17/economy/1adults?';
    const leg = { origin: 'LHR', destination: 'FLR', flightNumber: '1' };

    expect(address({ ...toLcy, ...ba })).toBe(combined);
    expect(address({ ...toLcy, flightNumber: 'BA520', returnFlightNumber: 'BA3280' })).toBe(combined);
    expect(address({ ...toLcy, includedAirlines: ['BA'] })).toBe(combined);
    expect(address({ ...toLcy, ...ba, checkedBags: 1 })).toBe(
      '/flights/LHR,LCY-FLR/2027-03-10/2027-03-17/economy/1adults?bfc=1;airlines=BA'
    );

    const withoutAirline = '/flights/LHR,LCY-FLR/2027-03-10/2027-03-17/economy/1adults?';
    expect(address({ ...toLcy, checkedBags: 1 })).toBe(`${withoutAirline}bfc=1`);
    expect(address({ ...toLcy, carryOnBags: 1 })).toBe(`${withoutAirline}cfc=1`);
    expect(address({ ...toLcy, carryOnBags: 0, checkedBags: 0 })).toBe(multiCity);

    expect(address({ ...toLcy, ...ba, returnAirline: 'KL' })).toBe(multiCity);
    expect(address({ ...toLcy, airline: 'BA' })).toBe(multiCity);
    expect(address({ ...toLcy, ...ba, flightNumber: 'BA520,521' })).toBe(multiCity);
    expect(
      address({ ...toLcy, ...ba, legs: [{ ...leg, airline: 'BA', bookingAirline: 'AA' }] })
    ).toBe(multiCity);
    expect(address({ ...roundTrip, ...ba })).toBe(
      '/flights/LHR-FLR/2027-03-10/2027-03-17/economy/1adults?'
    );
  });

  it('keeps only KAYAK results that return to the requested airport', () => {
    const out = leg('520', 'LHR', 'FLR', '2027-03-10');
    const lcy = leg('3280', 'FLR', 'LCY', '2027-03-17');
    const lhr = leg('521', 'FLR', 'LHR', '2027-03-17');
    const result = (id: string, ret: string, price: number) => ({
      resultId: id,
      type: 'core',
      legs: ['out', ret],
      bookingOptions: [{ providerCode: 'BA', displayPrice: { price } }],
    });
    const payload = {
      airlines: { BA: { name: 'British Airways' } },
      providers: { BA: { displayName: 'British Airways', isAirline: true } },
      segments: { s520: out.segment, s3280: lcy.segment, s521: lhr.segment },
      legs: { out: out.leg, lcy: lcy.leg, lhr: lhr.leg },
      results: [result('a', 'lcy', 230), result('b', 'lhr', 190)],
    };
    const parse = (req: ScrapeRequest) =>
      parseKayakPollPayloads([payload], req, {
        enabledTiers,
        allowedDates: new Set(['2027-03-10']),
        allowedReturnDate: '2027-03-17',
      });

    const matches = parse(toLcy);
    expect(matches.map((item) => item.price)).toEqual([230]);
    expect(matches[0].returnSlice?.destination).toBe('LCY');
    expect(isValidItinerary(matches[0], roundTrip)).toBe(false);
    expect(parse(roundTrip).map((item) => item.price)).toEqual([190]);
  });

  it('does not guess the return airport from a KAYAK page card', async () => {
    const card = (returnPair: string) =>
      [
        '8:00 AM – 11:00 AM', 'LHR - FLR', 'nonstop', '2h 00m',
        '3:00 PM – 4:30 PM', returnPair, 'nonstop', '2h 10m',
        'British Airways', '$230',
      ].join('\n');
    const parse = (text: string) =>
      parseKayakItinerariesFromDom(kayakPage(text), toLcy, '2027-03-10', enabledTiers);

    expect(await parse(card('FLR - LCY'))).toHaveLength(1);
    expect(await parse(card('FLR - LHR'))).toHaveLength(0);
    expect(await parse(card(''))).toHaveLength(0);
  });

  it('includes the return airports in US and Canada routing', () => {
    const settings = {
      scraperRoutingMode: 'us_ca_google_else_kayak',
      googleFailbackToKayak: true,
    } as const;
    const domestic = { ...roundTrip, origin: 'DCA', destination: 'LAX' };
    expect(resolveRoutingDecision({ ...domestic, returnDestination: 'IAD' }, settings).primary).toBe('google');
    expect(resolveRoutingDecision({ ...domestic, returnDestination: 'LCY' }, settings).primary).toBe('kayak');
    expect(resolveRoutingDecision({ ...domestic, returnOrigin: 'MEX' }, settings).primary).toBe('kayak');
  });

  it('documents the return airport fields', () => {
    const spec = JSON.stringify(buildOpenApiSpec());
    expect(spec).toContain('"returnOrigin"');
    expect(spec).toContain('"returnDestination"');
  });
});
