import { describe, expect, it } from 'vitest';
import { buildVerificationUrls, normalizeDepartureDates, parseAirportList } from '@/components/dashboard/useLiveTestScrape';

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
    expect(googleFlightsUrl).toContain('tfu=EgYIABAAGAA');
    expect(kayakUrl).toBe(
      'https://www.kayak.com/flights/JFK,EWR-LHR/2027-06-11-flexible-1day/economy/2adults?sort=price_a&fs=cfc%3D1%3Bbfc%3D1%3Bstops%3D%7E0'
    );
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
});