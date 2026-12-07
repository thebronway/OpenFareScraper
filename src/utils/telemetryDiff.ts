import type { ApiKeyRecord, OverallApiKeyUsage, PublicScraperSettings, ScrapeLogEntry, UsageQuotaStats } from '@/types';

export interface BrowserSessionStats {
  active: boolean;
  scrapesSinceLaunch: number;
}

export function arePublicSettingsEqual(
  a: PublicScraperSettings | null,
  b: PublicScraperSettings | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;

  return (
    a.adminUsername === b.adminUsername &&
    a.hasAdminPassword === b.hasAdminPassword &&
    a.sessionTtlDays === b.sessionTtlDays &&
    a.minJitterMs === b.minJitterMs &&
    a.maxJitterMs === b.maxJitterMs &&
    a.settleDelayMs === b.settleDelayMs &&
    a.maxRequestsPerHour === b.maxRequestsPerHour &&
    a.maxRequestsPerDay === b.maxRequestsPerDay &&
    a.cooldownMinutes === b.cooldownMinutes &&
    a.browserRecycleScrapes === b.browserRecycleScrapes &&
    a.circuitBreakerActive === b.circuitBreakerActive &&
    a.circuitBreakerUntil === b.circuitBreakerUntil &&
    a.circuitBreakerReason === b.circuitBreakerReason &&
    a.globalPaused === b.globalPaused &&
    a.globalPausedAt === b.globalPausedAt &&
    a.hasProxy === b.hasProxy &&
    a.maskedProxyUrl === b.maskedProxyUrl &&
    a.updateCheckEnabled === b.updateCheckEnabled &&
    a.onboardingCompleted === b.onboardingCompleted &&
    a.timeFormat === b.timeFormat &&
    a.lastUpdateCheckAt === b.lastUpdateCheckAt &&
    a.latestVersion === b.latestVersion &&
    a.updatedAt === b.updatedAt
  );
}

export function areBrowserStatsEqual(
  a: BrowserSessionStats,
  b: BrowserSessionStats
): boolean {
  return (
    a.active === b.active &&
    a.scrapesSinceLaunch === b.scrapesSinceLaunch
  );
}

export function areOverallUsageEqual(
  a: OverallApiKeyUsage,
  b: OverallApiKeyUsage
): boolean {
  return (
    a.last1h === b.last1h &&
    a.last24h === b.last24h &&
    a.total === b.total &&
    a.activeKeys === b.activeKeys &&
    a.revokedKeys === b.revokedKeys
  );
}

export function areUsageQuotaEqual(
  a: UsageQuotaStats | null,
  b: UsageQuotaStats | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;

  return (
    a.hourlyUsed === b.hourlyUsed &&
    a.hourlyLimit === b.hourlyLimit &&
    a.dailyUsed === b.dailyUsed &&
    a.dailyLimit === b.dailyLimit
  );
}

export function areScrapeLogsEqual(
  a: ScrapeLogEntry[],
  b: ScrapeLogEntry[]
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  if (a.length === 0) return true;

  const latestA = a[0];
  const latestB = b[0];
  return (
    latestA.id === latestB.id &&
    latestA.queriedAt === latestB.queriedAt
  );
}

export function areApiKeyListsEqual(
  a: ApiKeyRecord[],
  b: ApiKeyRecord[]
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;

  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.id !== y.id ||
      x.name !== y.name ||
      x.revokedAt !== y.revokedAt ||
      x.lastUsedAt !== y.lastUsedAt ||
      x.usage.last1h !== y.usage.last1h ||
      x.usage.last24h !== y.usage.last24h ||
      x.usage.total !== y.usage.total
    ) {
      return false;
    }
  }
  return true;
}