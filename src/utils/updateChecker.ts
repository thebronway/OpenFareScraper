import { z } from 'zod';
import { getConsecutiveErrorCount } from '@/db/logs';
import { getMigrationFailure } from '@/db/migration/state';
import { getReleaseSyncState, saveReleaseSyncResult, type ReleaseSyncStatus } from '@/db/releaseSync';
import { getSettings } from '@/db/settings';
import { ENGINE_DEGRADATION_ERROR_THRESHOLD } from '@/scraper/rateLimiter';
import { hasEncryptionKeyMismatch } from '@/services/crypto';
import type { AnnouncementItem, DegradedEngineBannerItem, ScraperProvider, UpdateBannerStatus } from '@/types';
import { isNewerVersion, isVersionAtMost } from '@/utils/semver';
import packageInfo from '../../package.json';

const GITHUB_PACKAGE_URL =
  'https://raw.githubusercontent.com/thebronway/OpenFareScraper/main/package.json';
const GITHUB_ANNOUNCEMENTS_URL =
  'https://raw.githubusercontent.com/thebronway/OpenFareScraper/main/.github/announcements.json';
const SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
const FETCH_TIMEOUT_MS = 5_000;

let inFlightSync: Promise<void> | null = null;

const announcementSchema = z.object({
  id: z.string().trim().min(1).max(128),
  active: z.boolean(),
  severity: z.enum(['info', 'warning']).default('info'),
  title: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(2000),
  linkUrl: z.string().trim().max(512).nullable().optional(),
  linkText: z.string().trim().max(120).nullable().optional(),
  maxVersion: z.string().trim().max(32).nullable().optional(),
  expiresAt: z.string().trim().max(64).nullable().optional(),
});

const announcementsArraySchema = z.array(announcementSchema).max(50);

function parseJsonArray<T>(raw: string | null): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function filterActiveAnnouncements(
  items: AnnouncementItem[],
  currentVersion: string,
  dismissedIds?: Set<string>
): AnnouncementItem[] {
  const nowMs = Date.now();
  return items.filter((item) => {
    if (!item.active) return false;
    if (dismissedIds && dismissedIds.has(item.id)) return false;

    if (item.expiresAt) {
      const expiresMs = Date.parse(item.expiresAt);
      if (!Number.isNaN(expiresMs) && nowMs >= expiresMs) {
        return false;
      }
    }

    if (item.maxVersion && !isVersionAtMost(currentVersion, item.maxVersion)) {
      return false;
    }

    return true;
  });
}

async function performGitHubSync(): Promise<void> {
  const currentSync = getReleaseSyncState();
  let latestVersion = currentSync.latestVersion ?? null;
  let announcementsJson = currentSync.announcementsJson ?? '[]';
  let anySucceeded = false;
  let anyNetworkFailure = false;

  const [pkgRes, annRes] = await Promise.allSettled([
    fetch(GITHUB_PACKAGE_URL, {
      cache: 'no-store',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }),
    fetch(GITHUB_ANNOUNCEMENTS_URL, {
      cache: 'no-store',
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    }),
  ]);

  if (pkgRes.status === 'fulfilled' && pkgRes.value.ok) {
    try {
      const pkgData = (await pkgRes.value.json()) as { version?: unknown };
      if (typeof pkgData.version === 'string' && pkgData.version.trim()) {
        latestVersion = pkgData.version.trim();
        anySucceeded = true;
      }
    } catch {
      // Retain previous latestVersion on malformed JSON
    }
  } else if (pkgRes.status === 'rejected') {
    anyNetworkFailure = true;
  }

  if (annRes.status === 'fulfilled' && annRes.value.ok) {
    try {
      const rawAnnouncements = await annRes.value.json();
      const parsed = announcementsArraySchema.safeParse(rawAnnouncements);
      if (parsed.success) {
        announcementsJson = JSON.stringify(parsed.data);
        anySucceeded = true;
      }
    } catch {
      // Retain previous announcementsJson on malformed JSON
    }
  } else if (annRes.status === 'rejected') {
    anyNetworkFailure = true;
  }

  const lastSyncStatus: ReleaseSyncStatus = anySucceeded
    ? 'ok'
    : anyNetworkFailure
      ? 'offline'
      : 'error';

  saveReleaseSyncResult({
    checkedAt: new Date().toISOString(),
    latestVersion,
    announcementsJson,
    lastSyncStatus,
  });
}

export async function syncUpdatesFromGitHub(force = false): Promise<void> {
  const settings = getSettings();
  if (!force && !settings.githubSyncEnabled) {
    return;
  }

  const syncState = getReleaseSyncState();
  if (!force && syncState.lastCheckedAt) {
    const lastMs = Date.parse(syncState.lastCheckedAt);
    if (!Number.isNaN(lastMs) && Date.now() - lastMs < SYNC_INTERVAL_MS) {
      return;
    }
  }

  if (!inFlightSync) {
    inFlightSync = performGitHubSync().finally(() => {
      inFlightSync = null;
    });
  }

  await inFlightSync;
}

export function buildUpdateBannerStatus(): UpdateBannerStatus {
  const migrationFailure = getMigrationFailure();
  const currentVersion = packageInfo.version;
  if (migrationFailure) {
    return {
      currentVersion,
      latestVersion: null,
      updateAvailable: false,
      showUpdateBanner: false,
      updateCheckEnabled: false,
      lastCheckedAt: null,
      announcements: [],
      degradedEngines: [],
      encryptionKeyMismatch: hasEncryptionKeyMismatch(),
      migrationFailure,
    };
  }

  const settings = getSettings();
  const degradedEngines: DegradedEngineBannerItem[] = [];
  const checkEngine = (
    provider: ScraperProvider,
    circuitBreakerUntil: string | null
  ) => {
    const consecutiveErrors = getConsecutiveErrorCount(provider);
    if (consecutiveErrors >= ENGINE_DEGRADATION_ERROR_THRESHOLD) {
      const circuitBreakerActive = Boolean(
        circuitBreakerUntil && Date.parse(circuitBreakerUntil) > Date.now()
      );
      degradedEngines.push({
        provider,
        consecutiveErrors,
        circuitBreakerActive,
        retryAfter: circuitBreakerActive ? circuitBreakerUntil : null,
      });
    }
  };
  checkEngine('google', settings.googleCircuitBreakerUntil);
  checkEngine('kayak', settings.kayakCircuitBreakerUntil);

  const syncState = getReleaseSyncState();
  const latestVersion = syncState.latestVersion ?? null;
  const updateAvailable = Boolean(
    latestVersion && isNewerVersion(latestVersion, currentVersion)
  );

  let showUpdateBanner = updateAvailable;
  if (
    showUpdateBanner &&
    latestVersion &&
    syncState.dismissedUpdateVersion === latestVersion
  ) {
    if (!syncState.dismissedUpdateUntil) {
      // Permanently dismissed for this version
      showUpdateBanner = false;
    } else {
      const untilMs = Date.parse(syncState.dismissedUpdateUntil);
      if (!Number.isNaN(untilMs) && Date.now() < untilMs) {
        showUpdateBanner = false;
      }
    }
  }

  const dismissedIds = new Set(
    parseJsonArray<string>(syncState.dismissedAnnouncementIds)
  );
  const allAnnouncements = parseJsonArray<AnnouncementItem>(
    syncState.announcementsJson
  );
  const announcements = filterActiveAnnouncements(
    allAnnouncements,
    currentVersion,
    dismissedIds
  );

  return {
    currentVersion,
    latestVersion,
    updateAvailable,
    showUpdateBanner,
    updateCheckEnabled: Boolean(settings.githubSyncEnabled),
    lastCheckedAt: syncState.lastCheckedAt ?? null,
    announcements,
    degradedEngines,
    encryptionKeyMismatch: hasEncryptionKeyMismatch(),
    migrationFailure: null,
  };
}

export function getHealthUpdateSummary(): {
  latestVersion: string | null;
  updateAvailable: boolean;
  announcements: AnnouncementItem[];
} {
  const syncState = getReleaseSyncState();
  const currentVersion = packageInfo.version;
  const latestVersion = syncState.latestVersion ?? null;
  const updateAvailable = Boolean(
    latestVersion && isNewerVersion(latestVersion, currentVersion)
  );
  const allAnnouncements = parseJsonArray<AnnouncementItem>(
    syncState.announcementsJson
  );
  const announcements = filterActiveAnnouncements(
    allAnnouncements,
    currentVersion
  );

  return {
    latestVersion,
    updateAvailable,
    announcements,
  };
}