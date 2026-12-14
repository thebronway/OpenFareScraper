import { afterEach, describe, expect, it } from 'vitest';
import { resetGoogleCircuitBreaker, resetKayakCircuitBreaker, tripGoogleCircuitBreaker, tripKayakCircuitBreaker } from '@/db/settings';
import { applyScrapeFilters } from '@/scraper/itineraryFilter';
import { formatKayakDuration, normalizeKayakTimestamp } from '@/scraper/kayak/kayakLegResolver';
import { parseKayakPollPayloads } from '@/scraper/kayak/kayakPollParser';
import { getEnabledKayakTiers } from '@/scraper/kayak/kayakProviderClassifier';
import { extractKayakSsrApiResponseFromJson } from '@/scraper/kayak/kayakSsrExtractor';
import { checkPreScrapeAllowance } from '@/scraper/rateLimiter';
import type { ScrapeRequest } from '@/types';

const samplePollPayload: Record<string, unknown> = {
  status: 'complete',
  airlines: {
    BA: { name: 'British Airways' },
    AA: { name: 'American Airlines' },
  },
  providers: {
    BA: { name: 'British Airways', isAirline: true },
    AA: { name: 'American Airlines', isAirline: true },
    EXPEDIA: { name: 'Expedia', isAirline: false },
    GOTOGATE: { name: 'Gotogate', isAirline: false },
  },
  segments: {
    seg1: {
      airline: 'BA',
      flightNumber: '178',
      origin: 'JFK',
      destination: 'LHR',
      departure: '2027-06-10T18:30:00',
      arrival: '2027-06-11T06:30:00',
      duration: 420,
    },
    seg1cs: {
      airline: 'AA',
      flightNumber: '6190',
      operationalDisplay: 'Operated by British Airways',
      origin: 'JFK',
      destination: 'LHR',
      departure: '2027-06-10T18:30:00',
      arrival: '2027-06-11T06:30:00',
      duration: 420,
    },
    segOffDate: {
      airline: 'BA',
      flightNumber: '112',
      origin: 'JFK',
      destination: 'LHR',
      departure: '2027-06-14T19:00:00',
      arrival: '2027-06-15T07:00:00',
      duration: 420,
    },
  },
  legs: {
    leg1: {
      origin: 'JFK',
      destination: 'LHR',
      departure: '2027-06-10T18:30:00',
      arrival: '2027-06-11T06:30:00',
      duration: 420,
      stops: 0,
      segments: ['seg1'],
    },
    leg1cs: {
      origin: 'JFK',
      destination: 'LHR',
      departure: '2027-06-10T18:30:00',
      arrival: '2027-06-11T06:30:00',
      duration: 420,
      stops: 0,
      segments: ['seg1cs'],
    },
    legOffDate: {
      origin: 'JFK',
      destination: 'LHR',
      departure: '2027-06-14T19:00:00',
      arrival: '2027-06-15T07:00:00',
      duration: 420,
      stops: 0,
      segments: ['segOffDate'],
    },
  },
  results: [
    {
      resultId: 'res-ba',
      type: 'core',
      legs: ['leg1'],
      bookingOptions: [
        { providerCode: 'EXPEDIA', displayPrice: { price: 540 }, totalPrice: 1080 },
        { providerCode: 'BA', displayPrice: { price: 540 }, totalPrice: 1080 },
        { providerCode: 'GOTOGATE', displayPrice: { price: 499 }, totalPrice: 998 },
      ],
    },
    {
      resultId: 'res-aa-codeshare',
      type: 'core',
      legs: ['leg1cs'],
      bookingOptions: [
        { providerCode: 'AA', displayPrice: { price: 540 }, totalPrice: 1080 },
      ],
    },
    {
      resultId: 'res-offdate',
      type: 'core',
      legs: ['legOffDate'],
      bookingOptions: [
        { providerCode: 'BA', displayPrice: { price: 399 }, totalPrice: 798 },
      ],
    },
  ],
};

describe('v0.6.4 KAYAK Poll Parser & 2-Layer Deduplication', () => {
  it('applies Layer 1 tier tie-breaker, Layer 2 physical dedupe preserving codeshares, and strict date filtering', () => {
    const req: ScrapeRequest = {
      origin: 'JFK',
      destination: 'LHR',
      departureDate: '2027-06-10',
      departureDates: ['2027-06-10'],
      cabinClass: 'economy',
      fareTier: 'Standard',
      currency: 'USD',
      passengers: 2,
    };

    const itineraries = parseKayakPollPayloads([samplePollPayload], req, {
      enabledTiers: getEnabledKayakTiers({ allowMajorOtas: true, allowOtherOtas: false }),
      allowedDates: new Set(['2027-06-10']),
    });

    expect(itineraries).toHaveLength(1);
    const best = itineraries[0];
    expect(best.provider).toBe('kayak');
    expect(best.airline).toBe('BA');
    expect(best.flightNumber).toBe('178');
    expect(best.price).toBe(540);
    expect(best.totalPrice).toBe(1080);
    expect(best.bookingProvider).toBe('British Airways');
    expect(best.bookingProviderTier).toBe('airlines');
    expect(best.codeshares).toEqual(['AA6190']);

    // Verify specific codeshare flight-number tracking still matches after Layer 2 collapse
    const matchedByCodeshare = applyScrapeFilters(itineraries, {
      ...req,
      flightNumber: 'AA6190',
    });
    expect(matchedByCodeshare).toHaveLength(1);
    expect(matchedByCodeshare[0].airline).toBe('BA');
  });

  it('includes lower-priced other_otas only when explicitly enabled', () => {
    const req: ScrapeRequest = {
      origin: 'JFK',
      destination: 'LHR',
      departureDate: '2027-06-10',
      departureDates: ['2027-06-10'],
      cabinClass: 'economy',
      fareTier: 'Standard',
      currency: 'USD',
      passengers: 2,
    };

    const itineraries = parseKayakPollPayloads([samplePollPayload], req, {
      enabledTiers: getEnabledKayakTiers({ allowMajorOtas: false, allowOtherOtas: true }),
      allowedDates: new Set(['2027-06-10']),
    });

    expect(itineraries).toHaveLength(1);
    expect(itineraries[0].price).toBe(499);
    expect(itineraries[0].totalPrice).toBe(998);
    expect(itineraries[0].bookingProvider).toBe('Gotogate');
    expect(itineraries[0].bookingProviderTier).toBe('other_otas');
  });

  it('extracts paired returnSlice on round-trip payloads, keeps distinct return flights separate, and collapses return codeshares', () => {
    const roundTripPollPayload: Record<string, unknown> = {
      status: 'complete',
      airlines: {
        BA: { name: 'British Airways' },
        AA: { name: 'American Airlines' },
      },
      providers: {
        BA: { name: 'British Airways', isAirline: true },
        AA: { name: 'American Airlines', isAirline: true },
      },
      segments: {
        out1: {
          airline: 'BA',
          flightNumber: '178',
          origin: 'JFK',
          destination: 'LHR',
          departure: '2027-06-10T18:30:00',
          arrival: '2027-06-11T06:30:00',
          duration: 420,
        },
        ret1: {
          airline: 'BA',
          flightNumber: '117',
          origin: 'LHR',
          destination: 'JFK',
          departure: '2027-06-17T08:25:00',
          arrival: '2027-06-17T11:10:00',
          duration: 465,
        },
        ret1cs: {
          airline: 'AA',
          flightNumber: '6912',
          operationalDisplay: 'Operated by British Airways',
          origin: 'LHR',
          destination: 'JFK',
          departure: '2027-06-17T08:25:00',
          arrival: '2027-06-17T11:10:00',
          duration: 465,
        },
        ret2: {
          airline: 'BA',
          flightNumber: '177',
          origin: 'LHR',
          destination: 'JFK',
          departure: '2027-06-17T13:10:00',
          arrival: '2027-06-17T16:00:00',
          duration: 470,
        },
        retWrongDate: {
          airline: 'BA',
          flightNumber: '179',
          origin: 'LHR',
          destination: 'JFK',
          departure: '2027-06-18T18:00:00',
          arrival: '2027-06-18T21:00:00',
          duration: 480,
        },
      },
      legs: {
        legOut: {
          origin: 'JFK',
          destination: 'LHR',
          departure: '2027-06-10T18:30:00',
          arrival: '2027-06-11T06:30:00',
          duration: 420,
          stops: 0,
          segments: ['out1'],
        },
        legRet1: {
          origin: 'LHR',
          destination: 'JFK',
          departure: '2027-06-17T08:25:00',
          arrival: '2027-06-17T11:10:00',
          duration: 465,
          stops: 0,
          segments: ['ret1'],
        },
        legRet1Cs: {
          origin: 'LHR',
          destination: 'JFK',
          departure: '2027-06-17T08:25:00',
          arrival: '2027-06-17T11:10:00',
          duration: 465,
          stops: 0,
          segments: ['ret1cs'],
        },
        legRet2: {
          origin: 'LHR',
          destination: 'JFK',
          departure: '2027-06-17T13:10:00',
          arrival: '2027-06-17T16:00:00',
          duration: 470,
          stops: 0,
          segments: ['ret2'],
        },
        legRetWrongDate: {
          origin: 'LHR',
          destination: 'JFK',
          departure: '2027-06-18T18:00:00',
          arrival: '2027-06-18T21:00:00',
          duration: 480,
          stops: 0,
          segments: ['retWrongDate'],
        },
      },
      results: [
        {
          resultId: 'rt-1',
          type: 'core',
          legs: ['legOut', 'legRet1'],
          bookingOptions: [
            { providerCode: 'BA', displayPrice: { price: 820 }, totalPrice: 1640 },
          ],
        },
        {
          resultId: 'rt-1-cs',
          type: 'core',
          legs: ['legOut', 'legRet1Cs'],
          bookingOptions: [
            { providerCode: 'AA', displayPrice: { price: 820 }, totalPrice: 1640 },
          ],
        },
        {
          resultId: 'rt-2-later-return',
          type: 'core',
          legs: ['legOut', 'legRet2'],
          bookingOptions: [
            { providerCode: 'BA', displayPrice: { price: 860 }, totalPrice: 1720 },
          ],
        },
        {
          resultId: 'rt-wrong-return-date',
          type: 'core',
          legs: ['legOut', 'legRetWrongDate'],
          bookingOptions: [
            { providerCode: 'BA', displayPrice: { price: 700 }, totalPrice: 1400 },
          ],
        },
      ],
    };

    const rtReq: ScrapeRequest = {
      origin: 'JFK',
      destination: 'LHR',
      departureDate: '2027-06-10',
      departureDates: ['2027-06-10'],
      returnDate: '2027-06-17',
      cabinClass: 'economy',
      fareTier: 'Standard',
      currency: 'USD',
      passengers: 2,
    };

    const itineraries = parseKayakPollPayloads([roundTripPollPayload], rtReq, {
      enabledTiers: getEnabledKayakTiers({ allowMajorOtas: false, allowOtherOtas: false }),
      allowedDates: new Set(['2027-06-10']),
      allowedReturnDate: '2027-06-17',
    });

    // rt-1 and rt-1-cs collapse into 1 physical round-trip; rt-2-later-return stays distinct; rt-wrong-return-date is filtered out
    expect(itineraries).toHaveLength(2);
    expect(itineraries[0].price).toBe(820);
    expect(itineraries[0].totalPrice).toBe(1640);
    expect(itineraries[0].flightNumber).toBe('178');
    expect(itineraries[0].returnSlice?.airline).toBe('BA');
    expect(itineraries[0].returnSlice?.flightNumber).toBe('117');
    expect(itineraries[0].returnSlice?.origin).toBe('LHR');
    expect(itineraries[0].returnSlice?.destination).toBe('JFK');
    expect(itineraries[0].returnSlice?.codeshares).toEqual(['AA6912']);
    expect(itineraries[1].price).toBe(860);
    expect(itineraries[1].returnSlice?.flightNumber).toBe('177');
  });
});

describe('v0.6.4 Independent Google vs. KAYAK Rate Limiter & Circuit Breakers', () => {
  afterEach(() => {
    resetGoogleCircuitBreaker();
    resetKayakCircuitBreaker();
  });

  it('isolates Google circuit breaker cooldown from KAYAK allowance and vice versa', () => {
    tripGoogleCircuitBreaker('Google 429 test');

    const googleCheck = checkPreScrapeAllowance('google');
    const kayakCheck = checkPreScrapeAllowance('kayak');

    expect(googleCheck.allowed).toBe(false);
    expect(googleCheck.reason).toContain('Google 429 test');
    expect(googleCheck.retryAfter).not.toBeNull();
    expect(kayakCheck.allowed).toBe(true);

    resetGoogleCircuitBreaker();
    tripKayakCircuitBreaker('KAYAK sitecaptcha test');

    expect(checkPreScrapeAllowance('google').allowed).toBe(true);
    const kayakBlocked = checkPreScrapeAllowance('kayak');
    expect(kayakBlocked.allowed).toBe(false);
    expect(kayakBlocked.reason).toContain('KAYAK sitecaptcha test');
  });

  it('normalizes KAYAK leg timestamps and durations cleanly via kayakLegResolver', () => {
    expect(normalizeKayakTimestamp('2027-06-10T18:30:00')).toBe('2027-06-10 18:30');
    expect(formatKayakDuration(45)).toBe('45m');
    expect(formatKayakDuration(120)).toBe('2h');
    expect(formatKayakDuration(465)).toBe('7h 45m');
  });

  it('extracts SSR apiResponse from #jsonData_R9DataStorage, recognizes AIRLINE badgeType, excludes non-matching cabins, and classifies self-transfers as other_otas', () => {
    const ssrJson = JSON.stringify({
      serverData: {
        searchState: {
          response: {
            apiResponse: {
              status: 'complete',
              airlines: { AF: { name: 'Air France' }, WS: { name: 'WestJet' } },
              providers: {
                AF_DIRECT: {
                  displayName: 'Air France',
                  providerQualityScore: { badgeType: 'AIRLINE', badgeText: 'Airline' },
                },
                WS: {
                  displayName: 'WestJet',
                  providerQualityScore: { badgeType: 'AIRLINE', badgeText: 'Airline' },
                },
              },
              segments: {
                s1: {
                  airline: 'AF',
                  flightNumber: '24',
                  origin: 'CDG',
                  destination: 'LAS',
                  departure: '2027-03-05T14:05:00',
                  arrival: '2027-03-05T20:12:00',
                  duration: 727,
                },
                s2: {
                  airline: 'WS',
                  flightNumber: '9',
                  origin: 'CDG',
                  destination: 'LAS',
                  departure: '2027-03-05T13:30:00',
                  arrival: '2027-03-05T20:45:00',
                  duration: 975,
                },
              },
              legs: {
                l1: {
                  origin: 'CDG',
                  destination: 'LAS',
                  departure: '2027-03-05T14:05:00',
                  arrival: '2027-03-05T20:12:00',
                  duration: 727,
                  stops: 0,
                  segments: ['s1'],
                },
                l2: {
                  origin: 'CDG',
                  destination: 'LAS',
                  departure: '2027-03-05T13:30:00',
                  arrival: '2027-03-05T20:45:00',
                  duration: 975,
                  stops: 1,
                  segments: ['s2'],
                },
              },
              results: [
                {
                  resultId: 'res-af',
                  type: 'core',
                  legs: ['l1'],
                  bookingOptions: [
                    {
                      providerCode: 'AF_DIRECT',
                      displayPrice: { price: 752 },
                      legFarings: [{ legId: 'l1', segmentFarings: [{ segmentId: 's1', cabinCode: 'e' }] }],
                    },
                    {
                      providerCode: 'AF_DIRECT',
                      displayPrice: { price: 2500 },
                      legFarings: [{ legId: 'l1', segmentFarings: [{ segmentId: 's1', cabinCode: 'p' }] }],
                    },
                  ],
                },
                {
                  resultId: 'res-ws-selftransfer',
                  type: 'core',
                  legs: [{ id: 'l2', segments: [{ id: 's2', hasSelfTransfer: true }] }],
                  bookingOptions: [
                    {
                      providerCode: 'WS',
                      displayPrice: { price: 403 },
                      legFarings: [{ legId: 'l2', segmentFarings: [{ segmentId: 's2', cabinCode: 'e', isSelfTransfer: true }] }],
                    },
                  ],
                },
              ],
            },
          },
        },
      },
    });

    const extracted = extractKayakSsrApiResponseFromJson(ssrJson);
    expect(extracted).not.toBeNull();

    const req: ScrapeRequest = {
      origin: 'CDG',
      destination: 'LAS',
      departureDate: '2027-03-05',
      departureDates: ['2027-03-05'],
      cabinClass: 'economy',
      fareTier: 'Standard',
      currency: 'USD',
      passengers: 1,
      checkedBags: 1,
    };

    const airlinesOnly = parseKayakPollPayloads([extracted!], req, {
      enabledTiers: getEnabledKayakTiers({ allowMajorOtas: false, allowOtherOtas: false }),
      allowedDates: new Set(['2027-03-05']),
    });
    expect(airlinesOnly).toHaveLength(1);
    expect(airlinesOnly[0].airline).toBe('AF');
    expect(airlinesOnly[0].price).toBe(752);
    expect(airlinesOnly[0].bookingProviderTier).toBe('airlines');

    // Premium economy request picks the $2500 cabinCode='p' option and ignores $752 economy
    const premEcon = parseKayakPollPayloads(
      [extracted!],
      { ...req, cabinClass: 'premium_economy' },
      {
        enabledTiers: getEnabledKayakTiers({ allowMajorOtas: false, allowOtherOtas: false }),
        allowedDates: new Set(['2027-03-05']),
      }
    );
    expect(premEcon).toHaveLength(1);
    expect(premEcon[0].price).toBe(2500);
  });
});