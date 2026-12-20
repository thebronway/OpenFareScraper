export interface BackupScopeOptions {
  settings: boolean;
  secrets: boolean;
  apiKeys: boolean;
  logs: boolean;
}

import type { ConnectionMode, ScraperProvider, ScraperRoutingMode } from '@/types';

export interface BackupSettingsPayload {
  googleMinJitterMs?: number;
  googleMaxJitterMs?: number;
  googleSettleDelayMs?: number;
  googleMaxRequestsPerHour?: number;
  googleMaxRequestsPerDay?: number;
  googleCooldownMinutes?: number;
  browserRecycleScrapes?: number;
  scraperRoutingMode?: ScraperRoutingMode;
  googleFailbackToKayak?: boolean;
  kayakAllowMajorOtas?: boolean;
  kayakAllowOtherOtas?: boolean;
  kayakMinJitterMs?: number;
  kayakMaxJitterMs?: number;
  kayakSettleDelayMs?: number;
  kayakMaxRequestsPerHour?: number;
  kayakMaxRequestsPerDay?: number;
  kayakCooldownMinutes?: number;
  sessionDurationDays?: number;
  githubSyncEnabled?: boolean;
  timeFormat?: '12h' | '24h';
  connectionMode?: ConnectionMode;
  [key: string]: unknown;
}

export interface BackupConnectionEntry {
  name: string;
  proxyUrl: string;
  enabled: boolean;
}

export interface BackupSecretsPayload {
  /** Saved proxies in order. Added in v0.7.13. */
  connections?: BackupConnectionEntry[];
  /** Single proxy from backups made before v0.7.13. Still accepted on import. */
  proxyUrl?: string | null;
  [key: string]: unknown;
}

export interface BackupApiKeyEntry {
  name: string;
  keyPrefix: string;
  keyHash: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  totalRequests: number;
  [key: string]: unknown;
}

export interface BackupScrapeLogEntry {
  provider: ScraperProvider;
  route: string;
  flightNumber: string | null;
  departureDate: string;
  returnDate: string | null;
  cabinClass: string;
  fareTier: string;
  passengers: number;
  carryOnBags: number;
  checkedBags: number;
  status: string;
  statusCode: number;
  itineraryCount: number;
  lowestPrice: number | null;
  currency: string | null;
  errorMessage: string | null;
  durationMs: number;
  pageLoads?: number | null;
  connectionName?: string | null;
  queriedAt: string;
  [key: string]: unknown;
}

export interface OpenFareScraperBackupPayload {
  format: 'openfarescraper-backup';
  schemaVersion: 1;
  appVersion: string;
  exportedAt: string;
  scopes: BackupScopeOptions;
  settings?: BackupSettingsPayload;
  secrets?: BackupSecretsPayload;
  apiKeys?: BackupApiKeyEntry[];
  scrapeLogs?: BackupScrapeLogEntry[];
}

export interface BackupImportSummary {
  settingsUpdated: boolean;
  secretsImported: number;
  apiKeysImported: number;
  scrapeLogsImported: number;
  strippedUnknownFields: number;
  warnings: string[];
}