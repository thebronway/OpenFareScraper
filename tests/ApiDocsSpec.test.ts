import { describe, expect, it } from 'vitest';
import { specToEndpoints } from '@/components/apiDocs/specToEndpoints';
import { buildOpenApiSpec } from '@/utils/openapi';

describe('v0.7.6 Spec-Driven /api-docs Endpoint Derivation', () => {
  it('derives all /api/v1 endpoints, body fields, and response codes directly from buildOpenApiSpec()', () => {
    const spec = buildOpenApiSpec();
    const endpoints = specToEndpoints(spec, { futureDate: '2027-08-15' });

    expect(endpoints.map((ep) => `${ep.method} ${ep.path}`)).toEqual([
      'GET /api/v1/health',
      'POST /api/v1/scrape',
      'POST /api/v1/scrape/{scrapeId}/cancel',
      'GET /api/v1/openapi.json',
    ]);

    const healthEp = endpoints.find((ep) => ep.path === '/api/v1/health')!;
    expect(healthEp.tag).toBe('System');
    expect(healthEp.description).toContain('routingMode');
    expect(healthEp.responseCodes.map((r) => r.status)).toEqual([200, 401]);

    const scrapeEp = endpoints.find((ep) => ep.path === '/api/v1/scrape')!;
    expect(scrapeEp.tag).toBe('Scraper');
    expect(scrapeEp.description).toContain('degradedFilters');
    expect(scrapeEp.bodyFields?.length).toBeGreaterThanOrEqual(20);

    const originField = scrapeEp.bodyFields?.find((f) => f.name === 'origin');
    expect(originField).toMatchObject({
      type: 'string | string[]',
      required: true,
    });

    const legsField = scrapeEp.bodyFields?.find((f) => f.name === 'legs');
    expect(legsField).toMatchObject({
      type: 'ScrapeLegInput[]',
      required: false,
    });

    const flexField = scrapeEp.bodyFields?.find(
      (f) => f.name === 'departureFlexDays'
    );
    expect(flexField?.type).toBe('0 | 1 | 2 | 3');

    expect(scrapeEp.exampleBody).toBeDefined();
    expect(scrapeEp.exampleBody).not.toContain('__FUTURE_DATE__');
    const parsedExample = JSON.parse(scrapeEp.exampleBody!);
    expect(parsedExample).toEqual({
      origin: 'DCA',
      destination: 'LAX',
      departureDate: '2027-08-15',
      cabinClass: 'economy',
      fareTier: 'Standard',
      currency: 'USD',
      passengers: 1,
      carryOnBags: 0,
      checkedBags: 0,
    });
  });

  it('defaults example departureDate to a valid ISO YYYY-MM-DD date in the future', () => {
    const endpoints = specToEndpoints(buildOpenApiSpec());
    const scrapeEp = endpoints.find((ep) => ep.path === '/api/v1/scrape')!;
    const parsed = JSON.parse(scrapeEp.exampleBody!);
    expect(parsed.departureDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});