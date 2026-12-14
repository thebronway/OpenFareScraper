import { describe, expect, it } from 'vitest';
import { classifyKayakProvider, getEnabledKayakTiers, KAYAK_TIER_PRIORITY } from '@/scraper/kayak/kayakProviderClassifier';
import { buildKayakDatePlans, buildKayakUrl } from '@/scraper/kayak/kayakUrlBuilder';

describe('v0.6.4 KAYAK Date Window Planner', () => {
  it('uses exact date for 1-day queries and -after segments for 2-day and 4-day spans', () => {
    expect(buildKayakDatePlans(['2027-05-10'])).toEqual([
      {
        dateSegment: '2027-05-10',
        targetDates: ['2027-05-10'],
        strategy: 'exact',
      },
    ]);

    expect(buildKayakDatePlans(['2027-05-11', '2027-05-10'])).toEqual([
      {
        dateSegment: '2027-05-10-flexible-1day-after',
        targetDates: ['2027-05-10', '2027-05-11'],
        strategy: 'flexible-1day-after',
      },
    ]);

    expect(
      buildKayakDatePlans(['2027-05-10', '2027-05-12', '2027-05-13'])
    ).toEqual([
      {
        dateSegment: '2027-05-10-flexible-3days-after',
        targetDates: ['2027-05-10', '2027-05-12', '2027-05-13'],
        strategy: 'flexible-3days-after',
      },
    ]);
  });

  it('uses symmetric flexible windows for 3-day, 5-day, 6-day, and 7-day spans', () => {
    expect(buildKayakDatePlans(['2027-05-10', '2027-05-12'])).toEqual([
      {
        dateSegment: '2027-05-11-flexible-1day',
        targetDates: ['2027-05-10', '2027-05-12'],
        strategy: 'flexible-1day',
      },
    ]);

    expect(buildKayakDatePlans(['2027-05-10', '2027-05-14'])).toEqual([
      {
        dateSegment: '2027-05-12-flexible-2days',
        targetDates: ['2027-05-10', '2027-05-14'],
        strategy: 'flexible-2days',
      },
    ]);

    expect(buildKayakDatePlans(['2027-05-10', '2027-05-15'])).toEqual([
      {
        dateSegment: '2027-05-12-flexible-3days',
        targetDates: ['2027-05-10', '2027-05-15'],
        strategy: 'flexible-3days',
      },
    ]);

    expect(buildKayakDatePlans(['2027-05-10', '2027-05-16'])).toEqual([
      {
        dateSegment: '2027-05-13-flexible-3days',
        targetDates: ['2027-05-10', '2027-05-16'],
        strategy: 'flexible-3days',
      },
    ]);
  });

  it('rejects date arrays spanning more than 7 calendar days (±3 day ceiling)', () => {
    expect(() =>
      buildKayakDatePlans(['2027-05-10', '2027-05-17'])
    ).toThrow(/7-calendar-day/);
  });
});

describe('v0.6.4 KAYAK URL Builder', () => {
  it('encodes multi-airport routes, cabin, 1-9 adults, cfc/bfc bags, maxStops, and currency', () => {
    const url = new URL(
      buildKayakUrl({
        origin: ['JFK', 'EWR'],
        destination: 'LHR',
        departureDate: '2027-06-01',
        departureDates: ['2027-06-01', '2027-06-02'],
        cabinClass: 'premium_economy',
        fareTier: 'Standard',
        currency: 'GBP',
        passengers: 3,
        carryOnBags: 1,
        checkedBags: 2,
        maxStops: 1,
      })
    );

    expect(url.pathname).toBe(
      '/flights/JFK,EWR-LHR/2027-06-01-flexible-1day-after/premium/3adults'
    );
    expect(url.searchParams.get('sort')).toBe('price_a');
    expect(url.searchParams.get('fs')).toBe('cfc=1;bfc=2;stops=~0,1');
    expect(url.searchParams.get('curr')).toBe('GBP');
  });

  it('omits curr=USD and fs when no bag/stop filters are set', () => {
    const url = new URL(
      buildKayakUrl({
        origin: 'DCA',
        destination: 'LAX',
        departureDate: '2027-06-01',
        cabinClass: 'economy',
        fareTier: 'Basic',
        currency: 'USD',
      })
    );

    expect(url.pathname).toBe('/flights/DCA-LAX/2027-06-01/economy/1adults');
    expect(url.searchParams.get('fs')).toBeNull();
    expect(url.searchParams.get('curr')).toBeNull();
  });

  it('encodes round-trip returnDate segment cleanly alongside passengers and bags', () => {
    const url = new URL(
      buildKayakUrl({
        origin: 'DCA',
        destination: 'LAX',
        departureDate: '2027-04-10',
        returnDate: '2027-04-17',
        cabinClass: 'economy',
        fareTier: 'Standard',
        currency: 'USD',
        passengers: 2,
        carryOnBags: 1,
      })
    );

    expect(url.pathname).toBe(
      '/flights/DCA-LAX/2027-04-10/2027-04-17/economy/2adults'
    );
    expect(url.searchParams.get('fs')).toBe('cfc=1');
    expect(url.searchParams.get('sort')).toBe('price_a');
  });
});

describe('v0.6.4 KAYAK Provider Classifier', () => {
  it('always locks airlines ON and honors optional OTA toggles', () => {
    const defaultTiers = getEnabledKayakTiers({});
    expect(Array.from(defaultTiers)).toEqual(['airlines']);

    const withMajor = getEnabledKayakTiers({ allowMajorOtas: true });
    expect(withMajor.has('airlines')).toBe(true);
    expect(withMajor.has('major_otas')).toBe(true);
    expect(withMajor.has('other_otas')).toBe(false);

    expect(KAYAK_TIER_PRIORITY.airlines).toBeLessThan(KAYAK_TIER_PRIORITY.major_otas);
    expect(KAYAK_TIER_PRIORITY.major_otas).toBeLessThan(KAYAK_TIER_PRIORITY.other_otas);
  });

  it('classifies airlines, major OTAs, other OTAs, and hacker fares accurately', () => {
    const knownAirlines = new Map<string, string>([
      ['BA', 'British Airways'],
      ['UA', 'United Airlines'],
    ]);

    expect(
      classifyKayakProvider({
        providerName: 'British Airways',
        providerCode: 'BA',
        knownAirlinesMap: knownAirlines,
      })
    ).toBe('airlines');

    expect(
      classifyKayakProvider({
        providerName: 'Expedia',
        providerCode: 'EXPEDIA',
      })
    ).toBe('major_otas');

    expect(
      classifyKayakProvider({
        providerName: 'Gotogate',
        providerCode: 'GOTOGATE',
      })
    ).toBe('other_otas');

    expect(
      classifyKayakProvider({
        providerName: 'United Airlines',
        providerCode: 'UA',
        isAirlineFlag: true,
        isHackerFare: true,
        knownAirlinesMap: knownAirlines,
      })
    ).toBe('other_otas');
  });
});