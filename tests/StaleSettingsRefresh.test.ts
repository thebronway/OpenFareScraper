import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import type { PublicScraperSettings } from '@/types';
import { fetchLatestPublicSettings } from '@/utils/latestSettings';

const require = createRequire(import.meta.url);

function fakeFetch(status: number, body: unknown): typeof fetch {
  return (async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch;
}

describe('v0.7.13 saved settings show up when returning to a page', () => {
  it('turns off the 30-second client cache for dynamic pages', () => {
    const nextConfig = require('../next.config.js');
    expect(nextConfig.experimental.staleTimes).toEqual({ dynamic: 0 });
  });

  it('returns the current settings from the server', async () => {
    const settings = { googleMaxRequestsPerHour: 12 } as PublicScraperSettings;
    await expect(
      fetchLatestPublicSettings(fakeFetch(200, { settings }))
    ).resolves.toEqual({ kind: 'ok', settings });
  });

  it('reports a signed-out session and leaves the page alone on errors', async () => {
    await expect(fetchLatestPublicSettings(fakeFetch(401, {}))).resolves.toEqual({ kind: 'unauthorized' });
    await expect(fetchLatestPublicSettings(fakeFetch(500, {}))).resolves.toEqual({ kind: 'unavailable' });
    await expect(fetchLatestPublicSettings(fakeFetch(200, {}))).resolves.toEqual({ kind: 'unavailable' });
    const failing = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    await expect(fetchLatestPublicSettings(failing)).resolves.toEqual({ kind: 'unavailable' });
  });
});
