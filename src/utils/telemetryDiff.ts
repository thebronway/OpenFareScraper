import type { ApiKeyRecord, DualEngineUsageStats, OverallApiKeyUsage, PublicConnection, PublicScraperSettings, ScrapeLogEntry, UsageQuotaStats } from '@/types';

export interface BrowserSessionStats {
  active: boolean;
  scrapesSinceLaunch: number;
}

export function areConnectionListsEqual(
  a: PublicConnection[],
  b: PublicConnection[]
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  return a.every((c, i) => {
    const d = b[i];
    return (
      c.id === d.id &&
      c.name === d.name &&
      c.maskedUrl === d.maskedUrl &&
      c.enabled === d.enabled &&
      c.position === d.position &&
      c.unreadable === d.unreadable
    );
  });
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
    a.googleMinJitterMs === b.googleMinJitterMs &&
    a.googleMaxJitterMs === b.googleMaxJitterMs &&
    a.googleSettleDelayMs === b.googleSettleDelayMs &&
    a.googleMaxRequestsPerHour === b.googleMaxRequestsPerHour &&
    a.googleMaxRequestsPerDay === b.googleMaxRequestsPerDay &&
    a.googleCooldownMinutes === b.googleCooldownMinutes &&
    a.browserRecycleScrapes === b.browserRecycleScrapes &&
    a.googleCircuitBreakerActive === b.googleCircuitBreakerActive &&
    a.googleCircuitBreakerUntil === b.googleCircuitBreakerUntil &&
    a.googleCircuitBreakerReason === b.googleCircuitBreakerReason &&
    a.scraperRoutingMode === b.scraperRoutingMode &&
    a.googleFailbackToKayak === b.googleFailbackToKayak &&
    a.kayakAllowMajorOtas === b.kayakAllowMajorOtas &&
    a.kayakAllowOtherOtas === b.kayakAllowOtherOtas &&
    a.kayakMinJitterMs === b.kayakMinJitterMs &&
    a.kayakMaxJitterMs === b.kayakMaxJitterMs &&
    a.kayakSettleDelayMs === b.kayakSettleDelayMs &&
    a.kayakMaxRequestsPerHour === b.kayakMaxRequestsPerHour &&
    a.kayakMaxRequestsPerDay === b.kayakMaxRequestsPerDay &&
    a.kayakCooldownMinutes === b.kayakCooldownMinutes &&
    a.kayakCircuitBreakerActive === b.kayakCircuitBreakerActive &&
    a.kayakCircuitBreakerUntil === b.kayakCircuitBreakerUntil &&
    a.kayakCircuitBreakerReason === b.kayakCircuitBreakerReason &&
    a.globalPaused === b.globalPaused &&
    a.globalPausedAt === b.globalPausedAt &&
    a.connectionMode === b.connectionMode &&
    areConnectionListsEqual(a.connections, b.connections) &&
    JSON.stringify(a.connectionStatus) === JSON.stringify(b.connectionStatus) &&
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

export function areDualEngineUsageEqual(
  a: DualEngineUsageStats | null,
  b: DualEngineUsageStats | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;

  return (
    areUsageQuotaEqual(a.google, b.google) &&
    areUsageQuotaEqual(a.kayak, b.kayak)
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