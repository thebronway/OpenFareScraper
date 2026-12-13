import { afterEach, describe, expect, it } from 'vitest';
import { resetGoogleCircuitBreaker, resetKayakCircuitBreaker, tripGoogleCircuitBreaker, tripKayakCircuitBreaker } from '@/db/settings';
import { applyScrapeFilters } from '@/scraper/flightParser';
import { parseKayakPollPayloads } from '@/scraper/kayak/kayakPollParser';
import { getEnabledKayakTiers } from '@/scraper/kayak/kayakProviderClassifier';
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
});