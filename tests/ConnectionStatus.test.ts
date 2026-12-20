import { afterEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getV1Health } from '@/app/api/v1/health/route';
import { db } from '@/db';
import { apiKeysDb } from '@/db/apiKeys';
import { connectionCooldownsDb } from '@/db/connectionCooldowns';
import { connectionsDb } from '@/db/connections';
import { settingsDb } from '@/db/settings';
import { buildConnectionsStatus } from '@/services/connections/connectionStatus';
import { generateApiKey } from '@/utils/apiKeyAuth';

function minutesFromNow(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

async function fetchHealth() {
  const { rawKey, keyPrefix, keyHash } = generateApiKey();
  apiKeysDb.create('Vitest Connections Key', keyPrefix, keyHash);
  const res = await getV1Health(
    new NextRequest('http://localhost:4001/api/v1/health', { headers: { Authorization: `Bearer ${rawKey}` } })
  );
  return res.json();
}

afterEach(() => {
  db.prepare('DELETE FROM connections').run();
  db.prepare('DELETE FROM connection_cooldowns').run();
  settingsDb.setConnectionMode('proxy_when_blocked');
});

describe('v0.7.13 connection status', () => {
  it('reports the backup in use, why, and when the preferred connection is ready again', () => {
    const proxy = connectionsDb.create({ name: 'Proxy 1', proxyUrl: 'socks5://u:secret@10.0.0.9:1080', enabled: true });
    const until = minutesFromNow(30);
    const status = buildConnectionsStatus('proxy_when_blocked', connectionsDb.list(), [
      { connectionId: 0, scope: 'google', until, reason: 'Google Flights returned HTTP 429.' },
    ]);

    expect(status.google).toEqual({
      state: 'ready',
      connection: 'Proxy 1',
      usingBackup: true,
      reason: 'Google Flights returned HTTP 429.',
      retryAfter: until,
    });
    expect(status.kayak).toMatchObject({ state: 'ready', connection: 'Direct', usingBackup: false, reason: null });
    expect(status.connections).toEqual([
      expect.objectContaining({ id: null, kind: 'direct', usable: true, rests: [expect.objectContaining({ scope: 'google' })] }),
      expect.objectContaining({ id: proxy.id, kind: 'proxy', name: 'Proxy 1', usable: true, rests: [] }),
    ]);
    // Never includes the proxy address or login
    expect(JSON.stringify(status)).not.toContain('secret');
    expect(JSON.stringify(status)).not.toContain('10.0.0.9');
  });

  it('marks Direct unused when always using a proxy, and no_proxy when none is usable', () => {
    connectionsDb.create({ name: 'Off', proxyUrl: 'http://10.0.0.9:8080', enabled: false });
    const status = buildConnectionsStatus('always_proxy', connectionsDb.list(), []);
    expect(status.connections[0]).toMatchObject({ kind: 'direct', usable: false });
    expect(status.google).toMatchObject({ state: 'no_proxy', connection: null });
  });

  it('shows connection status in GET /api/v1/health, and every connection resting as a cooldown', async () => {
    const until = minutesFromNow(20);
    connectionCooldownsDb.set(0, 'google', until, 'Google automated traffic sorry page (/sorry/index) triggered.');

    const body = await fetchHealth();
    expect(body.connections.mode).toBe('proxy_when_blocked');
    expect(body.connections.google).toMatchObject({ state: 'all_resting', connection: null, retryAfter: until });
    expect(body.engines.google).toMatchObject({
      state: 'cooldown',
      circuitBreakerActive: false,
      rateLimited: false,
      retryAfter: until,
    });
    expect(body.engines.kayak.state).toBe('ready');
    // KAYAK is still usable, so the instance as a whole is ready
    expect(body.state).toBe('ready');
  });

  it('reports the engine as paused when Always use a proxy has no usable proxy', async () => {
    db.prepare("UPDATE settings SET connectionMode = 'always_proxy' WHERE id = 1").run();
    const body = await fetchHealth();
    expect(body.connections.google.state).toBe('no_proxy');
    expect(body.engines.google.state).toBe('paused');
    expect(body.engines.kayak.state).toBe('paused');
    expect(body.state).toBe('paused');
    expect(body.status).toBe('paused');
    expect(body.statusReason).toContain('Always use a proxy');
  });
});
