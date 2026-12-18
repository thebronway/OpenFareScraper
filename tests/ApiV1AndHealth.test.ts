import crypto from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getAdminAuth } from '@/app/api/admin/auth/route';
import { POST as resetCircuitBreakerRoute } from '@/app/api/admin/circuit-breaker/route';
import { GET as getAdminLogs } from '@/app/api/admin/logs/route';
import { GET as getLivenessHealth } from '@/app/api/health/route';
import { GET as getV1Health } from '@/app/api/v1/health/route';
import packageInfo from '../package.json';
import { createApiKey } from '@/db/apiKeys';
import { setInitialAdminCredentials } from '@/db/authConfig';
import { createAdminSession } from '@/db/sessions';
import { getPublicSettings, resetGoogleCircuitBreaker, resetKayakCircuitBreaker, tripGoogleCircuitBreaker, tripKayakCircuitBreaker } from '@/db/settings';
import { generateApiKey } from '@/utils/apiKeyAuth';
import { ADMIN_COOKIE_NAME, hashPassword, hashSessionToken } from '@/utils/auth';
import { buildOpenApiSpec } from '@/utils/openapi';
import { areDualEngineUsageEqual } from '@/utils/telemetryDiff';

function mintTestApiKey(): string {
  const { rawKey, keyPrefix, keyHash } = generateApiKey();
  createApiKey('Vitest Health Key', keyPrefix, keyHash);
  return rawKey;
}

function mintAdminSessionToken(): string {
  const { passwordHash, passwordSalt } = hashPassword('VitestStrongPass123!');
  setInitialAdminCredentials('admin', passwordHash, passwordSalt);
  const rawToken = crypto.randomBytes(32).toString('hex');
  createAdminSession({
    tokenHash: hashSessionToken(rawToken),
    username: 'admin',
    deviceLabel: 'Vitest',
    ipAddress: '127.0.0.1',
    userAgent: 'Vitest',
    ttlDays: 1,
  });
  return rawToken;
}

describe('v0.6.4 GET /api/v1/health Pacing & Dual-Engine Telemetry', () => {
  afterEach(() => {
    resetGoogleCircuitBreaker();
    resetKayakCircuitBreaker();
  });

  it('exposes per-engine pacing settings and independent engine states', async () => {
    const rawKey = mintTestApiKey();
    tripGoogleCircuitBreaker('Google 429 test');

    const req = new NextRequest('http://localhost:4001/api/v1/health', {
      headers: { Authorization: `Bearer ${rawKey}` },
    });
    const res = await getV1Health(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    // Overall stays ready because KAYAK is healthy and googleFailbackToKayak is true
    expect(body.status).toBe('ok');
    expect(body.state).toBe('ready');
    expect(body.routingMode).toBe('us_ca_google_else_kayak');
    expect(body.googleFailbackToKayak).toBe(true);
    expect(body.pacing).toEqual({
      google: {
        minJitterMs: 4000,
        maxJitterMs: 9000,
        settleDelayMs: 2500,
      },
      kayak: {
        minJitterMs: 5000,
        maxJitterMs: 12000,
        settleDelayMs: 3500,
      },
    });
    expect(body.engines.google.state).toBe('cooldown');
    expect(body.engines.google.circuitBreakerActive).toBe(true);
    expect(body.engines.kayak.state).toBe('ready');
    expect(body.engines.kayak.circuitBreakerActive).toBe(false);
    // Legacy single-engine top-level aliases removed in v0.7.1
    expect(body.usage).toBeUndefined();
    expect(body.circuitBreakerActive).toBeUndefined();
    expect(body.rateLimited).toBeUndefined();
  });

  it('reports cooldown overall when both Google and KAYAK circuit breakers are active', async () => {
    const rawKey = mintTestApiKey();
    tripGoogleCircuitBreaker('Google 429');
    tripKayakCircuitBreaker('KAYAK 403');

    const req = new NextRequest('http://localhost:4001/api/v1/health', {
      headers: { 'X-API-Key': rawKey },
    });
    const res = await getV1Health(req);
    const body = await res.json();

    expect(body.status).toBe('cooldown');
    expect(body.state).toBe('cooldown');
    expect(body.engines.google.state).toBe('cooldown');
    expect(body.engines.kayak.state).toBe('cooldown');
  });
});

describe('v0.6.4 POST /api/admin/circuit-breaker Per-Engine Reset', () => {
  afterEach(() => {
    resetGoogleCircuitBreaker();
    resetKayakCircuitBreaker();
  });

  it('resets Google, KAYAK, or both circuit breakers independently', async () => {
    const sessionToken = mintAdminSessionToken();
    tripGoogleCircuitBreaker('Google cooldown');
    tripKayakCircuitBreaker('KAYAK cooldown');

    const resetGoogleReq = new NextRequest(
      'http://localhost:4001/api/admin/circuit-breaker',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${ADMIN_COOKIE_NAME}=${sessionToken}`,
        },
        body: JSON.stringify({ provider: 'google' }),
      }
    );
    const res1 = await resetCircuitBreakerRoute(resetGoogleReq);
    expect(res1.status).toBe(200);
    const afterGoogle = getPublicSettings();
    expect(afterGoogle.googleCircuitBreakerActive).toBe(false);
    expect(afterGoogle.kayakCircuitBreakerActive).toBe(true);

    const resetKayakReq = new NextRequest(
      'http://localhost:4001/api/admin/circuit-breaker',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: `${ADMIN_COOKIE_NAME}=${sessionToken}`,
        },
        body: JSON.stringify({ provider: 'kayak' }),
      }
    );
    const res2 = await resetCircuitBreakerRoute(resetKayakReq);
    expect(res2.status).toBe(200);
    expect(getPublicSettings().kayakCircuitBreakerActive).toBe(false);
  });
});

describe('v0.6.4–v0.6.7 OpenAPI 3.1 Spec Coverage', () => {
  it('documents dual-engine info, pacing, engines, scrape request/response schemas, and degradedFilters', () => {
    const spec = buildOpenApiSpec();
    expect(spec.info.description).toContain('Google Flights');
    expect(spec.info.description).toContain('KAYAK');

    const healthProps = spec.components.schemas.HealthResponse.properties;
    expect(healthProps.pacing).toBeDefined();
    expect(healthProps.engines).toBeDefined();
    expect(healthProps.routingMode).toBeDefined();
    expect((healthProps as Record<string, unknown>).usage).toBeUndefined();
    expect((healthProps as Record<string, unknown>).circuitBreakerActive).toBeUndefined();
    expect((healthProps as Record<string, unknown>).rateLimited).toBeUndefined();

    expect(spec.components.schemas.ScrapeLegInput).toBeDefined();
    expect(spec.components.schemas.RouteSegment).toBeDefined();
    expect(spec.components.schemas.ReturnFlightSlice).toBeDefined();
    expect(spec.components.schemas.RouteItinerary.required).toEqual(
      expect.arrayContaining(['totalPrice', 'provider'])
    );
    expect(spec.components.schemas.ScrapeMeta.properties.degradedFilters).toBeDefined();
    expect(spec.components.schemas.ScrapeMeta.required).toEqual(
      expect.arrayContaining(['tripType', 'provider', 'failbackUsed', 'degradedFilters'])
    );
    expect(spec.components.schemas.ScrapeResponse.required).toContain('totalPrice');

    const scrapeProps =
      spec.paths['/api/v1/scrape'].post.requestBody.content['application/json']
        .schema.properties;
    expect(scrapeProps.departureDates).toBeDefined();
    expect(scrapeProps.departureFlexDays).toBeDefined();
    expect(scrapeProps.returnDate).toBeDefined();
    expect(scrapeProps.returnAirline).toBeDefined();
    expect(scrapeProps.returnFlightNumber).toBeDefined();
    expect(scrapeProps.returnLegs).toBeDefined();
    expect(scrapeProps.passengers).toBeDefined();
    expect(scrapeProps.carryOnBags).toBeDefined();
    expect(scrapeProps.checkedBags).toBeDefined();
    expect(scrapeProps.provider).toBeDefined();
  });
});

describe('v0.6.5 Admin Dual-Engine Telemetry (/api/admin/auth & /api/admin/logs)', () => {
  it('redacts engineUsage when unauthenticated and returns independent Google/KAYAK quotas when authenticated', async () => {
    const unauthReq = new NextRequest('http://localhost:4001/api/admin/auth');
    const unauthRes = await getAdminAuth(unauthReq);
    expect(unauthRes.status).toBe(200);
    const unauthBody = await unauthRes.json();
    expect(unauthBody.authenticated).toBe(false);
    expect(unauthBody.engineUsage).toBeNull();

    const sessionToken = mintAdminSessionToken();
    const authReq = new NextRequest('http://localhost:4001/api/admin/auth', {
      headers: { Cookie: `${ADMIN_COOKIE_NAME}=${sessionToken}` },
    });
    const authRes = await getAdminAuth(authReq);
    expect(authRes.status).toBe(200);
    const authBody = await authRes.json();
    expect(authBody.authenticated).toBe(true);
    expect(authBody.usage).toBeUndefined();
    expect(authBody.engineUsage.google.hourlyLimit).toBe(20);
    expect(authBody.engineUsage.google.dailyLimit).toBe(150);
    expect(authBody.engineUsage.kayak.hourlyLimit).toBe(15);
    expect(authBody.engineUsage.kayak.dailyLimit).toBe(100);

    const logsReq = new NextRequest('http://localhost:4001/api/admin/logs?limit=10', {
      headers: { Cookie: `${ADMIN_COOKIE_NAME}=${sessionToken}` },
    });
    const logsRes = await getAdminLogs(logsReq);
    expect(logsRes.status).toBe(200);
    const logsBody = await logsRes.json();
    expect(logsBody.usage).toBeUndefined();
    expect(logsBody.engineUsage).toEqual(authBody.engineUsage);
    expect(areDualEngineUsageEqual(logsBody.engineUsage, authBody.engineUsage)).toBe(true);
    expect(
      areDualEngineUsageEqual(logsBody.engineUsage, {
        ...authBody.engineUsage,
        kayak: { ...authBody.engineUsage.kayak, hourlyUsed: 99 },
      })
    ).toBe(false);
  });
});

describe('v0.7.0 Unauthenticated Liveness Probe (GET /api/health)', () => {
  it('returns status ok, current version, and Cache-Control: no-store without auth', async () => {
    const res = await getLivenessHealth();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(await res.json()).toEqual({
      status: 'ok',
      version: packageInfo.version,
    });
  });
});