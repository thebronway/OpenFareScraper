import { NextRequest, NextResponse } from 'next/server';
import { getPublicSettings } from '@/db/settings';
import { getQueueDepth } from '@/scraper/queueManager';
import { checkPreScrapeAllowance } from '@/scraper/rateLimiter';
import type { HealthResponse } from '@/types';
import { authenticateApiKey } from '@/utils/apiKeyAuth';
import { getHealthUpdateSummary, syncUpdatesFromGitHub } from '@/utils/updateChecker';
import packageInfo from '../../../../../package.json';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = authenticateApiKey(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Trigger non-blocking 24-hour GitHub sync if stale
  void syncUpdatesFromGitHub(false).catch(() => null);

  const settings = getPublicSettings();
  const allowance = checkPreScrapeAllowance();
  const queueDepth = getQueueDepth();
  const updateSummary = getHealthUpdateSummary();

  const isPaused = settings.globalPaused;
  const isCooldown = !isPaused && settings.googleCircuitBreakerActive;
  const isRateLimited = !isPaused && !isCooldown && !allowance.allowed;

  const status: HealthResponse['status'] = isPaused
    ? 'paused'
    : isCooldown
      ? 'cooldown'
      : isRateLimited
        ? 'rate_limited'
        : 'ok';

  const state: HealthResponse['state'] = isPaused
    ? 'paused'
    : isCooldown
      ? 'cooldown'
      : isRateLimited
        ? 'rate_limited'
        : 'ready';

  const statusReason = isPaused
    ? 'Scraper is globally paused by an administrator.'
    : isCooldown
      ? settings.googleCircuitBreakerReason || 'Circuit breaker active due to upstream rate limiting.'
      : isRateLimited
        ? allowance.reason
        : null;

  const payload: HealthResponse = {
    status,
    state,
    version: packageInfo.version,
    apiVersion: 'v1',
    latestVersion: updateSummary.latestVersion,
    updateAvailable: updateSummary.updateAvailable,
    announcements: updateSummary.announcements,
    paused: settings.globalPaused,
    circuitBreakerActive: settings.googleCircuitBreakerActive,
    rateLimited: isRateLimited,
    statusReason,
    retryAfter: isPaused
      ? null
      : settings.googleCircuitBreakerActive
        ? settings.googleCircuitBreakerUntil
        : allowance.retryAfter,
    queueDepth,
    usage: allowance.usage,
  };

  return NextResponse.json(payload, {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}