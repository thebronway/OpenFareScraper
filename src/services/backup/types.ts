export interface BackupScopeOptions {
  settings: boolean;
  secrets: boolean;
  apiKeys: boolean;
  logs: boolean;
}

export interface BackupSettingsPayload {
  minJitterMs?: number;
  maxJitterMs?: number;
  settleDelayMs?: number;
  maxRequestsPerHour?: number;
  maxRequestsPerDay?: number;
  cooldownMinutes?: number;
  browserRecycleScrapes?: number;
  sessionTtlDays?: number;
  updateCheckEnabled?: boolean;
  timeFormat?: '12h' | '24h';
  [key: string]: unknown;
}

export interface BackupSecretsPayload {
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
  route: string;
  flightNumber: string | null;
  departureDate: string;
  cabinClass: string;
  fareTier: string;
  status: string;
  statusCode: number;
  itineraryCount: number;
  lowestPrice: number | null;
  currency: string | null;
  errorMessage: string | null;
  durationMs: number;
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