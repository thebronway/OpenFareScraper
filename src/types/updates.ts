import type { ScraperProvider } from './settings';

export interface AnnouncementItem {
  id: string;
  active: boolean;
  severity: 'info' | 'warning';
  title: string;
  message: string;
  linkUrl?: string | null;
  linkText?: string | null;
  maxVersion?: string | null;
  expiresAt?: string | null;
}

export interface MigrationFailureBanner {
  failedAt: string;
  reason: string;
  snapshotFilename: string | null;
}

export interface DegradedEngineBannerItem {
  provider: ScraperProvider;
  consecutiveErrors: number;
  circuitBreakerActive: boolean;
  retryAfter: string | null;
}

export interface UpdateBannerStatus {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  showUpdateBanner: boolean;
  updateCheckEnabled: boolean;
  lastCheckedAt: string | null;
  announcements: AnnouncementItem[];
  degradedEngines?: DegradedEngineBannerItem[];
  encryptionKeyMismatch?: boolean;
  migrationFailure?: MigrationFailureBanner | null;
}