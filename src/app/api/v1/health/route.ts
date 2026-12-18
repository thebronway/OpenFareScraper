import { NextRequest, NextResponse } from 'next/server';
import { getConsecutiveErrorCount } from '@/db/logs';
import { getMigrationFailure } from '@/db/migration/state';
import { getPublicSettings } from '@/db/settings';
import { getQueueDepth } from '@/scraper/queueManager';
import { checkPreScrapeAllowance, ENGINE_DEGRADATION_ERROR_THRESHOLD, type RateCheckResult } from '@/scraper/rateLimiter';
import type { EngineHealthTelemetry, HealthResponse } from '@/types';
import { authenticateApiKey } from '@/utils/apiKeyAuth';
import { getHealthUpdateSummary, syncUpdatesFromGitHub } from '@/utils/updateChecker';
import packageInfo from '../../../../../package.json';

export const dynamic = 'force-dynamic';

function buildEngineHealth(
  isPaused: boolean,
  circuitActive: boolean,
  circuitUntil: string | null,
  circuitReason: string | null,
  allowance: RateCheckResult,
  consecutiveErrors: number
): EngineHealthTelemetry {
  const isCooldown = !isPaused && circuitActive;
  const isRateLimited = !isPaused && !isCooldown && !allowance.allowed;
  const degraded = consecutiveErrors >= ENGINE_DEGRADATION_ERROR_THRESHOLD;

  const state: EngineHealthTelemetry['state'] = isPaused
    ? 'paused'
    : isCooldown
      ? 'cooldown'
      : isRateLimited
        ? 'rate_limited'
        : 'ready';

  const statusReason = isPaused
    ? 'Scraper is globally paused by an administrator.'
    : isCooldown
      ? circuitReason || 'Circuit breaker active due to upstream rate limiting.'
      : isRateLimited
        ? allowance.reason
        : null;

  return {
    state,
    circuitBreakerActive: circuitActive,
    rateLimited: isRateLimited,
    consecutiveErrors,
    degraded,
    statusReason,
    retryAfter: isPaused ? null : isCooldown ? circuitUntil : allowance.retryAfter,
    usage: allowance.usage,
  };
}

export async function GET(req: NextRequest) {
  const auth = authenticateApiKey(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const migrationFailure = getMigrationFailure();
  if (migrationFailure) {
    const reason =
      'Scrape execution is paused because an automatic database schema migration failed. Review Settings → Backup & Data to recover.';
    const emptyUsage = {
      hourlyUsed: 0,
      hourlyLimit: 1,
      dailyUsed: 0,
      dailyLimit: 1,
    };
    const pausedEngine: EngineHealthTelemetry = {
      state: 'paused',
      circuitBreakerActive: false,
      rateLimited: false,
      consecutiveErrors: 0,
      degraded: false,
      statusReason: reason,
      retryAfter: null,
      usage: emptyUsage,
    };
    const pausedPayload: HealthResponse = {
      status: 'paused',
      state: 'paused',
      version: packageInfo.version,
      apiVersion: 'v1',
      latestVersion: null,
      updateAvailable: false,
      announcements: [],
      paused: true,
      statusReason: reason,
      retryAfter: null,
      queueDepth: getQueueDepth(),
      routingMode: 'us_ca_google_else_kayak',
      googleFailbackToKayak: true,
      pacing: {
        google: { minJitterMs: 4000, maxJitterMs: 9000, settleDelayMs: 2500 },
        kayak: { minJitterMs: 5000, maxJitterMs: 12000, settleDelayMs: 3500 },
      },
      engines: {
        google: pausedEngine,
        kayak: pausedEngine,
      },
    };
    return NextResponse.json(pausedPayload, {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    });
  }

  // Trigger non-blocking 24-hour GitHub sync if stale
  void syncUpdatesFromGitHub(false).catch(() => null);

  const settings = getPublicSettings();
  const googleAllowance = checkPreScrapeAllowance('google');
  const kayakAllowance = checkPreScrapeAllowance('kayak');
  const queueDepth = getQueueDepth();
  const updateSummary = getHealthUpdateSummary();

  const isPaused = settings.globalPaused;
  const googleHealth = buildEngineHealth(
    isPaused,
    settings.googleCircuitBreakerActive,
    settings.googleCircuitBreakerUntil,
    settings.googleCircuitBreakerReason,
    googleAllowance,
    getConsecutiveErrorCount('google')
  );
  const kayakHealth = buildEngineHealth(
    isPaused,
    settings.kayakCircuitBreakerActive,
    settings.kayakCircuitBreakerUntil,
    settings.kayakCircuitBreakerReason,
    kayakAllowance,
    getConsecutiveErrorCount('kayak')
  );

  const routingMode = settings.scraperRoutingMode;

  let overallState: HealthResponse['state'];
  let overallReason: string | null = null;
  let overallRetryAfter: string | null = null;

  if (isPaused) {
    overallState = 'paused';
    overallReason = 'Scraper is globally paused by an administrator.';
  } else if (routingMode === 'kayak_only') {
    overallState = kayakHealth.state;
    overallReason = kayakHealth.statusReason;
    overallRetryAfter = kayakHealth.retryAfter;
  } else if (routingMode === 'google_only' && !settings.googleFailbackToKayak) {
    overallState = googleHealth.state;
    overallReason = googleHealth.statusReason;
    overallRetryAfter = googleHealth.retryAfter;
  } else if (googleHealth.state === 'ready' || kayakHealth.state === 'ready') {
    overallState = 'ready';
    overallReason = null;
    overallRetryAfter = null;
  } else if (
    googleHealth.state === 'cooldown' ||
    kayakHealth.state === 'cooldown'
  ) {
    overallState = 'cooldown';
    overallReason = googleHealth.statusReason ?? kayakHealth.statusReason;
    overallRetryAfter = googleHealth.retryAfter ?? kayakHealth.retryAfter;
  } else {
    overallState = 'rate_limited';
    overallReason = googleHealth.statusReason ?? kayakHealth.statusReason;
    overallRetryAfter = googleHealth.retryAfter ?? kayakHealth.retryAfter;
  }

  const status: HealthResponse['status'] =
    overallState === 'ready' ? 'ok' : overallState;

  const payload: HealthResponse = {
    status,
    state: overallState,
    version: packageInfo.version,
    apiVersion: 'v1',
    latestVersion: updateSummary.latestVersion,
    updateAvailable: updateSummary.updateAvailable,
    announcements: updateSummary.announcements,
    paused: settings.globalPaused,
    statusReason: overallReason,
    retryAfter: overallRetryAfter,
    queueDepth,
    routingMode,
    googleFailbackToKayak: settings.googleFailbackToKayak,
    pacing: {
      google: {
        minJitterMs: settings.googleMinJitterMs,
        maxJitterMs: settings.googleMaxJitterMs,
        settleDelayMs: settings.googleSettleDelayMs,
      },
      kayak: {
        minJitterMs: settings.kayakMinJitterMs,
        maxJitterMs: settings.kayakMaxJitterMs,
        settleDelayMs: settings.kayakSettleDelayMs,
      },
    },
    engines: {
      google: googleHealth,
      kayak: kayakHealth,
    },
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}