import type { PublicScraperSettings } from '@/types';

export type LatestSettingsResult =
  | { kind: 'ok'; settings: PublicScraperSettings }
  | { kind: 'unauthorized' }
  | { kind: 'unavailable' };

/**
 * Reads the current settings from the server. Pages call this when they appear, because
 * Back and Forward restore a cached copy of the page with the settings from the earlier visit.
 */
export async function fetchLatestPublicSettings(
  fetchImpl: typeof fetch = fetch
): Promise<LatestSettingsResult> {
  try {
    const res = await fetchImpl('/api/admin/settings', { cache: 'no-store' });
    if (res.status === 401) return { kind: 'unauthorized' };
    if (!res.ok) return { kind: 'unavailable' };
    const data = (await res.json()) as { settings?: PublicScraperSettings };
    return data.settings
      ? { kind: 'ok', settings: data.settings }
      : { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}
