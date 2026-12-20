import { afterEach, describe, expect, it } from 'vitest';
import { applyLiveScrapeEvent, INITIAL_LIVE_PROGRESS } from '@/components/dashboard/liveScrapeProgress';
import { db } from '@/db';
import { connectionCooldownsDb } from '@/db/connectionCooldowns';
import { connectionsDb } from '@/db/connections';
import { logsDb } from '@/db/logs';
import { settingsDb } from '@/db/settings';
import { withConnectionFailover, type EngineRunner } from '@/scraper/connectionFailover';
import type { ScrapeProgressEvent } from '@/scraper/progress/scrapeProgress';
import { checkPreScrapeAllowance } from '@/scraper/rateLimiter';
import { currentConnection, runOnConnection } from '@/services/connections/connectionContext';
import { isPossibleNetworkError, OFFLINE_REST_MINUTES, reportConnectionBlocked } from '@/services/connections/connectionRests';
import { DIRECT_CONNECTION, selectConnectionForEngine } from '@/services/connections/connectionSelection';
import type { ScrapeExecutionResult, ScrapeRequest, ScrapeStatus } from '@/types';

const REQ = {
  origin: 'DCA',
  destination: 'LAX',
  departureDate: '2027-07-10',
  cabinClass: 'economy',
  fareTier: 'Standard',
  currency: 'USD',
} as unknown as ScrapeRequest;

function result(status: ScrapeStatus, errorMessage: string | null = null): ScrapeExecutionResult {
  return {
    httpStatus: status === 'Success' ? 200 : status === 'RateLimited' ? 429 : 502,
    response: {
      status,
      price: null,
      totalPrice: null,
      currency: 'USD',
      leadingAirline: null,
      leadingFlightNumber: null,
      itineraries: [],
      errorMessage,
      meta: {
        durationMs: 1,
        retryAfter: null,
        rawPayload: null,
        tripType: 'one_way',
        provider: 'google',
        failbackUsed: false,
        failbackReasons: [],
        degradedFilters: [],
        warnings: [],
        jitterMs: 0,
        navigationsRun: 1,
        passengers: 1,
        carryOnBags: 0,
        checkedBags: 0,
        requestedDates: ['2027-07-10'],
        returnDate: null,
      },
    },
  } as ScrapeExecutionResult;
}

/** A runner that plays a script of outcomes and records which connection each attempt used. */
function scriptedRunner(script: Array<'ok' | 'blocked' | 'network' | 'page_error'>) {
  const used: string[] = [];
  const runner: EngineRunner = async () => {
    used.push(currentConnection()?.name ?? 'none');
    const step = script[used.length - 1] ?? 'ok';
    if (step === 'blocked') {
      reportConnectionBlocked('google', 'Google Flights returned HTTP 429.');
      return result('RateLimited', 'Google Flights returned HTTP 429.');
    }
    if (step === 'network') return result('Error', 'page.goto: net::ERR_TUNNEL_CONNECTION_FAILED at https://www.google.com/');
    if (step === 'page_error') return result('Error', 'Timed out waiting for flight results.');
    return result('Success');
  };
  return { runner, used };
}

const noWait = { sleep: async () => undefined, pauseBetweenAttemptsMs: () => 0 };

function addProxy(name: string, enabled = true) {
  return connectionsDb.create({ name, proxyUrl: `socks5://u:p@10.0.0.${connectionsDb.count() + 50}:1080`, enabled });
}

afterEach(() => {
  db.prepare('DELETE FROM connections').run();
  db.prepare('DELETE FROM connection_cooldowns').run();
  db.prepare('DELETE FROM scrape_logs').run();
  settingsDb.setConnectionMode('proxy_when_blocked');
});

describe('v0.7.13 choosing a connection for an engine', () => {
  it('skips connections resting for that engine, or offline, and reports when one is ready', () => {
    const p1 = addProxy('Proxy 1');
    const p2 = addProxy('Proxy 2');
    const soon = new Date(Date.now() + 60_000).toISOString();
    const later = new Date(Date.now() + 120_000).toISOString();
    const rests = [
      { connectionId: 0, scope: 'google' as const, until: later, reason: 'blocked' },
      { connectionId: p1.id, scope: 'offline' as const, until: soon, reason: 'offline' },
    ];

    const google = selectConnectionForEngine('proxy_when_blocked', connectionsDb.list(), 'google', rests);
    expect(google).toMatchObject({ ok: true, connection: { id: p2.id } });

    // A Google block does not stop KAYAK using Direct
    const kayak = selectConnectionForEngine('proxy_when_blocked', connectionsDb.list(), 'kayak', rests);
    expect(kayak).toMatchObject({ ok: true, connection: { kind: 'direct' } });

    const allResting = selectConnectionForEngine('proxy_when_blocked', connectionsDb.list(), 'google', [
      ...rests,
      { connectionId: p2.id, scope: 'google' as const, until: later, reason: 'blocked' },
    ]);
    expect(allResting).toMatchObject({ ok: false, kind: 'all_resting', retryAfter: soon });
  });

  it('refuses searches with a retry time when every connection is resting', () => {
    const until = new Date(Date.now() + 30 * 60_000).toISOString();
    connectionCooldownsDb.set(0, 'google', until, 'blocked');
    expect(checkPreScrapeAllowance('google')).toMatchObject({
      allowed: false,
      paused: false,
      retryAfter: until,
    });
    expect(checkPreScrapeAllowance('kayak').allowed).toBe(true);
  });
});

describe('v0.7.13 resting a blocked connection', () => {
  it('rests only the current connection, for that engine, for the Guardrails cooldown', async () => {
    const proxy = addProxy('Remote');
    const connection = { kind: 'proxy' as const, id: proxy.id, name: 'Remote', proxyUrl: 'socks5://u:p@10.0.0.50:1080' };
    const before = Date.now();
    const { result: done, attempt } = runOnConnection(connection, async () =>
      reportConnectionBlocked('google', 'Google automated traffic sorry page (/sorry/index) triggered.')
    );
    const retryAfter = await done;

    const minutes = settingsDb.get().googleCooldownMinutes;
    expect(Date.parse(retryAfter) - before).toBeGreaterThanOrEqual(minutes * 60_000 - 1000);
    expect(connectionCooldownsDb.listActive()).toEqual([
      expect.objectContaining({ connectionId: proxy.id, scope: 'google' }),
    ]);
    expect(attempt.problem).toMatchObject({ kind: 'blocked' });
    // The whole engine is not paused
    expect(settingsDb.getPublic().googleCircuitBreakerActive).toBe(false);
  });

  it('records the connection on log rows written during an attempt', async () => {
    const { result: done } = runOnConnection(DIRECT_CONNECTION, async () =>
      logsDb.insert({
        apiKeyId: null, provider: 'google', route: 'DCA -> LAX', flightNumber: null,
        departureDate: '2027-07-10', returnDate: null, cabinClass: 'economy', fareTier: 'Standard',
        passengers: 1, carryOnBags: 0, checkedBags: 0, status: 'Success', statusCode: 200,
        itineraryCount: 1, lowestPrice: 100, currency: 'USD', errorMessage: null, durationMs: 1,
        pageLoads: 1, queriedAt: new Date().toISOString(),
      })
    );
    const id = await done;
    expect(db.prepare('SELECT connectionName FROM scrape_logs WHERE id = ?').get(id)).toEqual({ connectionName: 'Direct' });
  });
});

describe('v0.7.13 switching connections during a search', () => {
  it('uses one connection when nothing goes wrong', async () => {
    addProxy('Proxy 1');
    const { runner, used } = scriptedRunner(['ok']);
    const res = await withConnectionFailover('google', runner, noWait)(REQ, null);
    expect(used).toEqual(['Direct']);
    expect(res.response.status).toBe('Success');
  });

  it('retries once on the next connection after a block, and reports the switch', async () => {
    addProxy('Proxy 1');
    const events: ScrapeProgressEvent[] = [];
    const { runner, used } = scriptedRunner(['blocked', 'ok']);
    const res = await withConnectionFailover('google', runner, noWait)(REQ, null, {
      onProgress: (e) => events.push(e),
    });
    expect(used).toEqual(['Direct', 'Proxy 1']);
    expect(res.response.status).toBe('Success');
    expect(events[0]).toMatchObject({
      type: 'connection_switch',
      engine: 'google',
      fromConnection: 'Direct',
      toConnection: 'Proxy 1',
    });

    // The next search goes straight to the proxy while Direct rests
    const next = scriptedRunner(['ok']);
    await withConnectionFailover('google', next.runner, noWait)(REQ, null);
    expect(next.used).toEqual(['Proxy 1']);

    // When the rest ends, searches go back to Direct
    connectionCooldownsDb.clearEngine('google');
    const after = scriptedRunner(['ok']);
    await withConnectionFailover('google', after.runner, noWait)(REQ, null);
    expect(after.used).toEqual(['Direct']);
  });

  it('never tries more than two connections', async () => {
    addProxy('Proxy 1');
    addProxy('Proxy 2');
    const { runner, used } = scriptedRunner(['blocked', 'blocked', 'ok']);
    const res = await withConnectionFailover('google', runner, noWait)(REQ, null);
    expect(used).toEqual(['Direct', 'Proxy 1']);
    expect(res.response.status).toBe('RateLimited');
  });

  it('treats a network error as offline only when a connection test also fails', async () => {
    addProxy('Proxy 1');
    const failing = scriptedRunner(['network', 'ok']);
    await withConnectionFailover('google', failing.runner, {
      ...noWait,
      testConnection: async () => ({ ok: false, publicIp: null, latencyMs: 1, error: 'The proxy refused the connection.' }),
    })(REQ, null);
    expect(failing.used).toEqual(['Direct', 'Proxy 1']);
    const offline = connectionCooldownsDb.listActive().find((r) => r.scope === 'offline');
    expect(offline).toMatchObject({ connectionId: 0 });
    expect(Date.parse(offline!.until) - Date.now()).toBeLessThanOrEqual(OFFLINE_REST_MINUTES * 60_000);

    db.prepare('DELETE FROM connection_cooldowns').run();
    const working = scriptedRunner(['network', 'ok']);
    await withConnectionFailover('google', working.runner, {
      ...noWait,
      testConnection: async () => ({ ok: true, publicIp: '203.0.113.7', latencyMs: 1, error: null }),
    })(REQ, null);
    expect(working.used).toEqual(['Direct']);
    expect(connectionCooldownsDb.listActive()).toEqual([]);
  });

  it('does not switch on page errors that are not blocks', async () => {
    addProxy('Proxy 1');
    const { runner, used } = scriptedRunner(['page_error', 'ok']);
    const res = await withConnectionFailover('google', runner, noWait)(REQ, null);
    expect(used).toEqual(['Direct']);
    expect(res.response.status).toBe('Error');
  });

  it('does not retry a cancelled search, or when no other connection is available', async () => {
    addProxy('Proxy 1');
    const controller = new AbortController();
    const cancelled = scriptedRunner(['blocked', 'ok']);
    const cancelRunner: EngineRunner = async (...args) => {
      const res = await cancelled.runner(...args);
      controller.abort();
      return res;
    };
    await withConnectionFailover('google', cancelRunner, noWait)(REQ, null, { signal: controller.signal });
    expect(cancelled.used).toEqual(['Direct']);

    db.prepare('DELETE FROM connections').run();
    db.prepare('DELETE FROM connection_cooldowns').run();
    const alone = scriptedRunner(['blocked', 'ok']);
    const res = await withConnectionFailover('google', alone.runner, noWait)(REQ, null);
    expect(alone.used).toEqual(['Direct']);
    expect(res.response.status).toBe('RateLimited');
  });

  it('only uses proxies, in order, when always using a proxy', async () => {
    addProxy('Off', false);
    addProxy('Main');
    addProxy('Spare');
    settingsDb.setConnectionMode('always_proxy');
    const { runner, used } = scriptedRunner(['blocked', 'ok']);
    await withConnectionFailover('google', runner, noWait)(REQ, null);
    expect(used).toEqual(['Main', 'Spare']);
  });

  it('recognizes Chromium network errors', () => {
    expect(isPossibleNetworkError('net::ERR_PROXY_CONNECTION_FAILED at https://www.kayak.com')).toBe(true);
    expect(isPossibleNetworkError('page.goto: net::ERR_INTERNET_DISCONNECTED')).toBe(true);
    expect(isPossibleNetworkError('net::ERR_ABORTED')).toBe(false);
    expect(isPossibleNetworkError('Timed out waiting for flight results.')).toBe(false);
    expect(isPossibleNetworkError(null)).toBe(false);
  });
});

describe('v0.7.13 live progress for connection switches', () => {
  it('names the connection and clears results from the failed attempt', () => {
    const at = new Date().toISOString();
    const started = applyLiveScrapeEvent(INITIAL_LIVE_PROGRESS, {
      type: 'engine_started', engine: 'google', totalSteps: 1, connection: 'Direct', at,
    });
    expect(started.detail).toContain('via Direct');

    const withPartial = { ...started, partialItineraries: [{ price: 100 }] as never };
    const switched = applyLiveScrapeEvent(withPartial, {
      type: 'connection_switch', engine: 'google', fromConnection: 'Direct', toConnection: 'Proxy 1',
      detail: 'Google Flights returned HTTP 429.', at,
    });
    expect(switched.partialItineraries).toEqual([]);
    expect(switched.detail).toContain('retrying via Proxy 1');
  });
});
