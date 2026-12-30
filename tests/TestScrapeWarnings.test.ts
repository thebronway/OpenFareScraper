import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import TestScrapeResults from '@/components/dashboard/TestScrapeResults';
import type { ScrapeResponse, ScrapeWarning } from '@/types';

function render(warnings: ScrapeWarning[]): string {
  const result: ScrapeResponse = {
    status: 'SoldOut',
    price: null,
    totalPrice: null,
    currency: 'USD',
    leadingAirline: null,
    leadingFlightNumber: null,
    itineraries: [],
    errorMessage: null,
    meta: {
      durationMs: 1,
      retryAfter: null,
      rawPayload: null,
      tripType: 'round_trip',
      provider: 'kayak',
      failbackUsed: false,
      failbackReasons: [],
      degradedFilters: [],
      warnings,
      jitterMs: 0,
      navigationsRun: 1,
      passengers: 1,
      carryOnBags: 0,
      checkedBags: 0,
      requestedDates: ['2027-03-10'],
      returnDate: '2027-03-17',
    },
  };
  return renderToStaticMarkup(
    createElement(TestScrapeResults, { result, lastRequestIncludedRaw: false })
  );
}

describe('v0.7.10 Live Test Scrape warning', () => {
  it('shows the missing price notice only when the response includes the warning', () => {
    expect(render(['airline_prices_may_be_missing'])).toContain('Some Airline Prices May Be Missing');
    expect(render([])).not.toContain('Some Airline Prices May Be Missing');
  });

  it('shows the missing trips notice only when the response includes the warning', () => {
    expect(render(['matching_trips_may_be_missing'])).toContain('Some Matching Trips May Be Missing');
    expect(render([])).not.toContain('Some Matching Trips May Be Missing');
  });
});
