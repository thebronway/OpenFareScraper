import { describe, expect, it } from 'vitest';
import { summarizeRequests } from '@/components/dashboard/scrapeTraceSummary';
import type { GoogleScrapeTrace } from '@/scraper/google/googleScrapeTrace';
import { describeShoppingRequest, type GoogleShoppingRequestTrace } from '@/scraper/google/googleShoppingRequests';

type Attempt = GoogleScrapeTrace['days'][number]['attempts'][number];

const URL_WITH_PARAMS =
  'https://www.google.com/_/FlightsFrontendUi/data/travel.frontend.flights.FlightsFrontendService/GetShoppingResults?f.sid=123&bl=boq_travel&hl=en&soc-app=162&rt=c';

describe('Google request details', () => {
  it('records the browser check length, x- header names, parameter names and body size, never values', () => {
    const details = describeShoppingRequest(
      URL_WITH_PARAMS,
      {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        'X-Goog-BatchExecute-Bgr': 'a'.repeat(1840),
        'x-same-domain': '1',
      },
      'f.req=%5B%5D&at=token'
    );

    expect(details).toEqual({
      bgrLength: 1840,
      xHeaders: ['x-goog-batchexecute-bgr', 'x-same-domain'],
      params: ['bl', 'f.sid', 'hl', 'rt', 'soc-app'],
      bodyBytes: 21,
    });
    expect(JSON.stringify(details)).not.toContain('token');
    expect(JSON.stringify(details)).not.toContain('123');
  });

  it('reports a missing browser check as null', () => {
    const details = describeShoppingRequest(URL_WITH_PARAMS, { 'x-same-domain': '1' }, null);
    expect(details.bgrLength).toBeNull();
    expect(details.bodyBytes).toBe(0);
  });
});

describe('Search Trace request line', () => {
  const request = (overrides: Partial<GoogleShoppingRequestTrace>): GoogleShoppingRequestTrace => ({
    sentMs: 1200,
    doneMs: 1900,
    result: 'ok',
    beforeClick: true,
    ...overrides,
  });

  const attempt = (shoppingRequests: GoogleShoppingRequestTrace[] | undefined) =>
    ({
      expand: { skipped: null, buttonsSeen: 1, clicked: true, requestSent: true, newPayloads: 0, ms: 700, clickMs: 4000 },
      shoppingRequests,
    }) as Attempt;

  it('shows each request with its browser check and body size, and the more flights step', () => {
    expect(
      summarizeRequests(
        attempt([
          request({ details: { bgrLength: 1840, xHeaders: [], params: [], bodyBytes: 900 } }),
          request({
            sentMs: 4500,
            doneMs: 4600,
            result: 'error',
            beforeClick: false,
            details: { bgrLength: null, xHeaders: [], params: [], bodyBytes: 950 },
          }),
          request({ sentMs: 9000, doneMs: null, result: 'pending', beforeClick: false }),
        ])
      )
    ).toEqual([
      "↳ Google data requests: sent 1.2s → answered 1.9s ok (page's own, browser check 1840 chars, body 900 bytes) · sent 4.5s → answered 4.6s error (after click, no browser check, body 950 bytes) · sent 9.0s → no answer pending (after click) · more flights step at 4.0s",
    ]);
  });

  it('shows nothing for traces stored before version 2', () => {
    expect(summarizeRequests(attempt(undefined))).toEqual([]);
  });
});
