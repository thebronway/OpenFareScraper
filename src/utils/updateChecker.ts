import { z } from 'zod';
import { getSettings, saveUpdateCheckResult } from '@/db/settings';
import type { AnnouncementItem, UpdateBannerStatus } from '@/types';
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
  const currentSettings = getSettings();
  let latestVersion = currentSettings.latestVersion ?? null;
  let announcementsJson = currentSettings.cachedAnnouncements ?? '[]';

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
      }
    } catch {
      // Retain previous latestVersion on malformed JSON
    }
  }

  if (annRes.status === 'fulfilled' && annRes.value.ok) {
    try {
      const rawAnnouncements = await annRes.value.json();
      const parsed = announcementsArraySchema.safeParse(rawAnnouncements);
      if (parsed.success) {
        announcementsJson = JSON.stringify(parsed.data);
      }
    } catch {
      // Retain previous cachedAnnouncements on malformed JSON
    }
  }

  saveUpdateCheckResult({
    checkedAt: new Date().toISOString(),
    latestVersion,
    announcementsJson,
  });
}

export async function syncUpdatesFromGitHub(force = false): Promise<void> {
  const settings = getSettings();
  if (!force && !settings.updateCheckEnabled) {
    return;
  }

  if (!force && settings.lastUpdateCheckAt) {
    const lastMs = Date.parse(settings.lastUpdateCheckAt);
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
  const settings = getSettings();
  const currentVersion = packageInfo.version;
  const latestVersion = settings.latestVersion ?? null;
  const updateAvailable = Boolean(
    latestVersion && isNewerVersion(latestVersion, currentVersion)
  );

  let showUpdateBanner = updateAvailable;
  if (
    showUpdateBanner &&
    latestVersion &&
    settings.dismissedUpdateVersion === latestVersion
  ) {
    if (!settings.dismissedUpdateUntil) {
      // Permanently dismissed for this version
      showUpdateBanner = false;
    } else {
      const untilMs = Date.parse(settings.dismissedUpdateUntil);
      if (!Number.isNaN(untilMs) && Date.now() < untilMs) {
        showUpdateBanner = false;
      }
    }
  }

  const dismissedIds = new Set(
    parseJsonArray<string>(settings.dismissedAnnouncementIds)
  );
  const allAnnouncements = parseJsonArray<AnnouncementItem>(
    settings.cachedAnnouncements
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
    updateCheckEnabled: Boolean(settings.updateCheckEnabled),
    lastCheckedAt: settings.lastUpdateCheckAt ?? null,
    announcements,
  };
}

export function getHealthUpdateSummary(): {
  latestVersion: string | null;
  updateAvailable: boolean;
  announcements: AnnouncementItem[];
} {
  const settings = getSettings();
  const currentVersion = packageInfo.version;
  const latestVersion = settings.latestVersion ?? null;
  const updateAvailable = Boolean(
    latestVersion && isNewerVersion(latestVersion, currentVersion)
  );
  const allAnnouncements = parseJsonArray<AnnouncementItem>(
    settings.cachedAnnouncements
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