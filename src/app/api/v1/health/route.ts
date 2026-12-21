import { NextRequest, NextResponse } from 'next/server';
import { logsDb } from '@/db/logs';
import { getMigrationFailure } from '@/db/migration/state';
import { settingsDb } from '@/db/settings';
import { getQueueDepth } from '@/scraper/queueManager';
import { checkPreScrapeAllowance, ENGINE_DEGRADATION_ERROR_THRESHOLD, type RateCheckResult } from '@/scraper/rateLimiter';
import type { EngineConnectionStatus, EngineHealthTelemetry, HealthResponse } from '@/types';
import { authenticateApiKey } from '@/utils/apiKeyAuth';
import { typicalSearchTimes } from '@/scraper/progress/expectedDuration';
import { getHealthUpdateSummary, syncUpdatesFromGitHub } from '@/utils/updateChecker';
import packageInfo from '../../../../../package.json';

export const dynamic = 'force-dynamic';

function buildEngineHealth(
  isPaused: boolean,
  circuitActive: boolean,
  circuitUntil: string | null,
  circuitReason: string | null,
  allowance: RateCheckResult,
  consecutiveErrors: number,
  connection: EngineConnectionStatus
): EngineHealthTelemetry {
  // Every connection resting after a block is a cooldown; no usable proxy in Always mode stops the engine
  const connectionsResting = !isPaused && !circuitActive && connection.state === 'all_resting';
  const noProxy = !isPaused && !circuitActive && connection.state === 'no_proxy';
  if (connectionsResting || noProxy) {
    return {
      state: noProxy ? 'paused' : 'cooldown',
      circuitBreakerActive: false,
      rateLimited: false,
      consecutiveErrors,
      degraded: consecutiveErrors >= ENGINE_DEGRADATION_ERROR_THRESHOLD,
      statusReason: connection.reason,
      retryAfter: connection.retryAfter,
      usage: allowance.usage,
    };
  }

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
      connections: null,
      // The database cannot be trusted while a failed migration pauses work
      typicalSearchMs: {
        google: { oneWayMs: null, roundTripMs: null },
        kayak: { oneWayMs: null, roundTripMs: null },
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

  const settings = settingsDb.getPublic();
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
    logsDb.getConsecutiveErrorCount('google'),
    settings.connectionStatus.google
  );
  const kayakHealth = buildEngineHealth(
    isPaused,
    settings.kayakCircuitBreakerActive,
    settings.kayakCircuitBreakerUntil,
    settings.kayakCircuitBreakerReason,
    kayakAllowance,
    logsDb.getConsecutiveErrorCount('kayak'),
    settings.connectionStatus.kayak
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
  } else if (googleHealth.state === 'paused' && kayakHealth.state === 'paused') {
    // e.g. Always use a proxy with no usable proxy
    overallState = 'paused';
    overallReason = googleHealth.statusReason;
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
    connections: settings.connectionStatus,
    typicalSearchMs: {
      google: typicalSearchTimes('google'),
      kayak: typicalSearchTimes('kayak'),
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