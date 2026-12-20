import type { Page } from 'playwright';
import { logsDb } from '@/db/logs';
import { connectionCooldownsDb } from '@/db/connectionCooldowns';
import { connectionsDb } from '@/db/connections';
import { getMigrationFailure } from '@/db/migration/state';
import { settingsDb } from '@/db/settings';
import { reportConnectionBlocked } from '@/services/connections/connectionRests';
import { selectConnectionForEngine } from '@/services/connections/connectionSelection';
import type { ScraperProvider, UsageQuotaStats } from '@/types';

export const ENGINE_DEGRADATION_ERROR_THRESHOLD = 3;
export const ENGINE_SOFT_COOLDOWN_MINUTES = 15;

export interface RateCheckResult {
  allowed: boolean;
  paused: boolean;
  reason: string | null;
  retryAfter: string | null;
  usage: UsageQuotaStats;
}

export function getUsageStats(provider: ScraperProvider): UsageQuotaStats {
  const settings = settingsDb.get();
  const counts = logsDb.getRollingUsageCounts(provider);
  const isKayak = provider === 'kayak';
  return {
    hourlyUsed: counts.hourlyUsed,
    hourlyLimit: isKayak
      ? settings.kayakMaxRequestsPerHour
      : settings.googleMaxRequestsPerHour,
    dailyUsed: counts.dailyUsed,
    dailyLimit: isKayak
      ? settings.kayakMaxRequestsPerDay
      : settings.googleMaxRequestsPerDay,
  };
}

export function checkPreScrapeAllowance(
  provider: ScraperProvider
): RateCheckResult {
  const migrationFailure = getMigrationFailure();
  if (migrationFailure) {
    return {
      allowed: false,
      paused: true,
      reason:
        'Scrape execution is paused because an automatic database schema migration failed. Review Settings → Backup & Data to recover.',
      retryAfter: null,
      usage: {
        hourlyUsed: 0,
        hourlyLimit: 1,
        dailyUsed: 0,
        dailyLimit: 1,
      },
    };
  }

  const settings = settingsDb.get();
  const usage = getUsageStats(provider);
  const isKayak = provider === 'kayak';
  const engineLabel = isKayak ? 'KAYAK' : 'Google Flights';

  if (settings.globalPaused) {
    return {
      allowed: false,
      paused: true,
      reason: 'Scraper is globally paused by an administrator.',
      retryAfter: null,
      usage,
    };
  }

  const circuitUntil = isKayak
    ? settings.kayakCircuitBreakerUntil
    : settings.googleCircuitBreakerUntil;
  const circuitReason = isKayak
    ? settings.kayakCircuitBreakerReason
    : settings.googleCircuitBreakerReason;

  if (circuitUntil) {
    const expiresAt = Date.parse(circuitUntil);
    if (!Number.isNaN(expiresAt) && Date.now() < expiresAt) {
      return {
        allowed: false,
        paused: false,
        reason:
          circuitReason ||
          `${engineLabel} circuit breaker active due to upstream rate limiting.`,
        retryAfter: circuitUntil,
        usage,
      };
    }
  }

  const selection = selectConnectionForEngine(
    settings.connectionMode,
    connectionsDb.list(),
    provider,
    connectionCooldownsDb.listActive()
  );
  if (!selection.ok) {
    // No proxy to use in Always mode stops searches; every connection resting is a cooldown
    return {
      allowed: false,
      paused: selection.kind === 'no_proxy',
      reason: selection.reason,
      retryAfter: selection.retryAfter,
      usage,
    };
  }

  if (usage.hourlyUsed >= usage.hourlyLimit) {
    const retryAfter = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    return {
      allowed: false,
      paused: false,
      reason: `${engineLabel} hourly scrape limit reached (${usage.hourlyUsed}/${usage.hourlyLimit}).`,
      retryAfter,
      usage,
    };
  }

  if (usage.dailyUsed >= usage.dailyLimit) {
    const retryAfter = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    return {
      allowed: false,
      paused: false,
      reason: `${engineLabel} daily scrape limit reached (${usage.dailyUsed}/${usage.dailyLimit}).`,
      retryAfter,
      usage,
    };
  }

  return {
    allowed: true,
    paused: false,
    reason: null,
    retryAfter: null,
    usage,
  };
}

export async function inspectForGoogleUpstreamBlock(
  page: Page,
  httpStatus: number | null,
  hasParsedFlights: boolean
): Promise<{ blocked: boolean; reason: string | null; retryAfter: string | null }> {
  if (httpStatus === 429 || httpStatus === 403) {
    const reason = `Google Flights returned HTTP ${httpStatus}.`;
    const retryAfter = reportConnectionBlocked('google', reason);
    return { blocked: true, reason, retryAfter };
  }

  const currentUrl = page.url().toLowerCase();
  if (currentUrl.includes('/sorry/index')) {
    const reason = 'Google automated traffic sorry page (/sorry/index) triggered.';
    const retryAfter = reportConnectionBlocked('google', reason);
    return { blocked: true, reason, retryAfter };
  }

  if (currentUrl.includes('consent.google.com')) {
    const reason = 'Navigation remained blocked on consent.google.com interstitial.';
    const retryAfter = reportConnectionBlocked('google', reason);
    return { blocked: true, reason, retryAfter };
  }

  if (!hasParsedFlights) {
    const html = await page.content();
    const lowerHtml = html.toLowerCase();

    if (
      lowerHtml.includes('unusual traffic') ||
      lowerHtml.includes('systems have detected unusual traffic')
    ) {
      const reason = 'Google detected unusual traffic from this egress IP.';
      const retryAfter = reportConnectionBlocked('google', reason);
      return { blocked: true, reason, retryAfter };
    }

    const hasRecaptcha = await page
      .locator('iframe[src*="recaptcha"]')
      .count()
      .catch(() => 0);

    if (hasRecaptcha > 0) {
      const reason = 'Google served a reCAPTCHA challenge with no flight payload.';
      const retryAfter = reportConnectionBlocked('google', reason);
      return { blocked: true, reason, retryAfter };
    }
  }

  return { blocked: false, reason: null, retryAfter: null };
}

export async function inspectForKayakUpstreamBlock(
  page: Page,
  httpStatus: number | null,
  hasParsedFlights: boolean
): Promise<{ blocked: boolean; reason: string | null; retryAfter: string | null }> {
  if (httpStatus === 429 || httpStatus === 403) {
    const reason = `KAYAK returned HTTP ${httpStatus}.`;
    const retryAfter = reportConnectionBlocked('kayak', reason);
    return { blocked: true, reason, retryAfter };
  }

  const currentUrl = page.url().toLowerCase();
  const title = (await page.title().catch(() => '')).toLowerCase();

  if (
    currentUrl.includes('sitecaptcha') ||
    currentUrl.includes('/security/check') ||
    title.includes('access denied') ||
    title.includes('robot') ||
    title.includes('security check')
  ) {
    const reason = `KAYAK anti-bot challenge triggered (${currentUrl || title}).`;
    const retryAfter = reportConnectionBlocked('kayak', reason);
    return { blocked: true, reason, retryAfter };
  }

  if (!hasParsedFlights) {
    const bodySnippet = await page
      .evaluate(() => (document.body?.innerText || '').slice(0, 1500).toLowerCase())
      .catch(() => '');

    if (
      bodySnippet.includes('confirm that you are a real') ||
      bodySnippet.includes('please verify you are a human') ||
      bodySnippet.includes('access to this page has been denied') ||
      bodySnippet.includes('reference #') ||
      bodySnippet.includes('perimeterx') ||
      bodySnippet.includes('px-captcha')
    ) {
      const reason = 'KAYAK Akamai/PerimeterX human verification challenge triggered.';
      const retryAfter = reportConnectionBlocked('kayak', reason);
      return { blocked: true, reason, retryAfter };
    }
  }

  return { blocked: false, reason: null, retryAfter: null };
}

export function evaluateEngineSoftCooldown(
  provider: ScraperProvider,
  lastErrorReason?: string | null,
  options?: { threshold?: number; cooldownMinutes?: number }
): { tripped: boolean; consecutiveErrors: number; retryAfter: string | null } {
  const threshold = Math.max(
    1,
    Math.round(options?.threshold ?? ENGINE_DEGRADATION_ERROR_THRESHOLD)
  );
  const cooldownMinutes = Math.max(
    1,
    Math.round(options?.cooldownMinutes ?? ENGINE_SOFT_COOLDOWN_MINUTES)
  );
  const consecutiveErrors = logsDb.getConsecutiveErrorCount(provider, threshold + 5);

  if (consecutiveErrors < threshold) {
    return { tripped: false, consecutiveErrors, retryAfter: null };
  }

  const engineLabel = provider === 'kayak' ? 'KAYAK' : 'Google Flights';
  const detail = lastErrorReason?.trim()
    ? ` Last error: ${lastErrorReason.trim().slice(0, 180)}`
    : '';
  const reason = `${engineLabel} entered a ${cooldownMinutes}m soft cooldown after ${consecutiveErrors} consecutive errors.${detail}`;

  const retryAfter =
    provider === 'kayak'
      ? settingsDb.tripKayakCircuitBreaker(reason, cooldownMinutes)
      : settingsDb.tripGoogleCircuitBreaker(reason, cooldownMinutes);

  return { tripped: true, consecutiveErrors, retryAfter };
}