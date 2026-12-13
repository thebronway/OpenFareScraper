import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getV1Health } from '@/app/api/v1/health/route';
import { POST as resetCircuitBreakerRoute } from '@/app/api/admin/circuit-breaker/route';
import { createApiKey } from '@/db/apiKeys';
import { setInitialAdminCredentials } from '@/db/authConfig';
import { createAdminSession } from '@/db/sessions';
import { getPublicSettings, resetGoogleCircuitBreaker, resetKayakCircuitBreaker, tripGoogleCircuitBreaker, tripKayakCircuitBreaker } from '@/db/settings';
import { generateApiKey } from '@/utils/apiKeyAuth';
import { ADMIN_COOKIE_NAME, hashPassword, hashSessionToken } from '@/utils/auth';
import { buildOpenApiSpec } from '@/utils/openapi';

function mintTestApiKey(): string {
  const { rawKey, keyPrefix, keyHash } = generateApiKey();
  createApiKey('Vitest Health Key', keyPrefix, keyHash);
  return rawKey;
}

function mintAdminSessionToken(): string {
  const { passwordHash, passwordSalt } = hashPassword('VitestStrongPass123!');
  setInitialAdminCredentials('admin', passwordHash, passwordSalt);
  const rawToken = 'a'.repeat(64);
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

describe('v0.6.4 OpenAPI 3.1 Spec Coverage', () => {
  it('documents pacing, engines, multi-date departureDates, passengers, bags, and provider', () => {
    const spec = buildOpenApiSpec();
    const healthProps = spec.components.schemas.HealthResponse.properties;
    expect(healthProps.pacing).toBeDefined();
    expect(healthProps.engines).toBeDefined();
    expect(healthProps.routingMode).toBeDefined();

    const scrapeProps =
      spec.paths['/api/v1/scrape'].post.requestBody.content['application/json']
        .schema.properties;
    expect(scrapeProps.departureDates).toBeDefined();
    expect(scrapeProps.passengers).toBeDefined();
    expect(scrapeProps.carryOnBags).toBeDefined();
    expect(scrapeProps.checkedBags).toBeDefined();
    expect(scrapeProps.provider).toBeDefined();
  });
});