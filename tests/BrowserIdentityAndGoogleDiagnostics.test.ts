import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { getConsecutiveErrorCount, insertScrapeLog } from '@/db/logs';
import { resetGoogleCircuitBreaker, resetKayakCircuitBreaker } from '@/db/settings';
import { resolveChromiumIdentity } from '@/scraper/browserIdentity';
import { clearStaleChromiumProfileLocks } from '@/scraper/browserManager';
import { getMaxGoogleNavigationAttempts, isGoogleHomepageFallback, shouldRetryGoogleNavigationAttempt, shouldShortCircuitRemainingGoogleDates } from '@/scraper/google/googleNavigationAttempt';
import { checkPreScrapeAllowance, ENGINE_DEGRADATION_ERROR_THRESHOLD, ENGINE_SOFT_COOLDOWN_MINUTES, evaluateEngineSoftCooldown } from '@/scraper/rateLimiter';

describe('Chromium Identity & Client Hints Resolution', () => {
  it('derives matching UA, brands, and fullVersionList from a live Chromium version string', () => {
    const identity = resolveChromiumIdentity('156.0.8078.4');

    expect(identity.majorVersion).toBe('156');
    expect(identity.fullVersion).toBe('156.0.8078.4');
    expect(identity.userAgent).toContain('Chrome/156.0.0.0');
    expect(identity.userAgent).not.toContain('HeadlessChrome');
    expect(identity.userAgentMetadata.fullVersion).toBe('156.0.8078.4');
    expect(identity.userAgentMetadata.brands).toEqual([
      { brand: 'Chromium', version: '156' },
      { brand: 'Google Chrome', version: '156' },
      { brand: 'Not?A_Brand', version: '99' },
    ]);
    expect(identity.userAgentMetadata.fullVersionList).toEqual([
      { brand: 'Chromium', version: '156.0.8078.4' },
      { brand: 'Google Chrome', version: '156.0.8078.4' },
      { brand: 'Not?A_Brand', version: '99.0.0.0' },
    ]);
  });

  it('falls back cleanly when browser version is missing or malformed', () => {
    const missing = resolveChromiumIdentity(undefined);
    const malformed = resolveChromiumIdentity('not-a-version');

    expect(missing.majorVersion).toMatch(/^\d+$/);
    expect(missing.fullVersion).toMatch(/^\d+\.\d+\.\d+\.\d+$/);
    expect(missing.userAgent).not.toContain('HeadlessChrome');
    expect(malformed).toEqual(missing);
  });
});

describe('Google Flights Homepage Fallback Detection', () => {
  it('detects silent homepage bounces via title or AI-deals body copy when no result cards exist', () => {
    expect(
      isGoogleHomepageFallback(
        'Find Cheap Flights Worldwide & Book Your Ticket - Google Flights',
        'Some landing text',
        false
      )
    ).toBe(true);

    expect(
      isGoogleHomepageFallback(
        'Google Flights',
        'Flexible? Discover the best flight deals with AI\nExplore deals with AI',
        false
      )
    ).toBe(true);
  });

  it('does not flag genuine results pages or confirmed empty-results notices as homepage bounces', () => {
    expect(
      isGoogleHomepageFallback(
        'Find Cheap Flights Worldwide & Book Your Ticket - Google Flights',
        'Explore deals with AI',
        true
      )
    ).toBe(false);

    expect(
      isGoogleHomepageFallback(
        'Denver to Baltimore | Google Flights',
        'No matching flights found for your search criteria.',
        false
      )
    ).toBe(false);
  });
});

describe('Google Flights Navigation Retry Policy', () => {
  it('retries general route scrapes when View more flights expansion XHR fails', () => {
    expect(
      shouldRetryGoogleNavigationAttempt({
        extractedCount: 10,
        confirmedEmptyResults: false,
        moreXhrFailed: true,
        sawShoppingError: true,
        needsSpecificFlightMatch: false,
        filteredCount: 10,
      })
    ).toBe(true);
  });

  it('does not retry when itineraries loaded cleanly or empty results are confirmed', () => {
    expect(
      shouldRetryGoogleNavigationAttempt({
        extractedCount: 10,
        confirmedEmptyResults: false,
        moreXhrFailed: false,
        sawShoppingError: false,
        needsSpecificFlightMatch: false,
        filteredCount: 10,
      })
    ).toBe(false);

    expect(
      shouldRetryGoogleNavigationAttempt({
        extractedCount: 0,
        confirmedEmptyResults: true,
        moreXhrFailed: false,
        sawShoppingError: false,
        needsSpecificFlightMatch: false,
        filteredCount: 0,
      })
    ).toBe(false);
  });

  it('retries when a specific flight filter misses after a shopping error', () => {
    expect(
      shouldRetryGoogleNavigationAttempt({
        extractedCount: 10,
        confirmedEmptyResults: false,
        moreXhrFailed: false,
        sawShoppingError: true,
        needsSpecificFlightMatch: true,
        filteredCount: 0,
      })
    ).toBe(true);
  });
});

describe('Chromium Persistent Profile Stale Lock Cleanup', () => {
  it('removes dangling SingletonLock/Cookie/Socket symlinks while preserving profile data', () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofs-chrome-lock-'));
    try {
      fs.symlinkSync('old-container-20', path.join(tempDir, 'SingletonLock'));
      fs.symlinkSync('1234567890', path.join(tempDir, 'SingletonCookie'));
      fs.symlinkSync(
        '/tmp/.org.chromium.Chromium.dead/SingletonSocket',
        path.join(tempDir, 'SingletonSocket')
      );
      fs.writeFileSync(path.join(tempDir, 'Local State'), '{}', 'utf8');

      clearStaleChromiumProfileLocks(tempDir);

      for (const lockName of ['SingletonLock', 'SingletonCookie', 'SingletonSocket']) {
        expect(() => fs.lstatSync(path.join(tempDir, lockName))).toThrow();
      }
      expect(fs.existsSync(path.join(tempDir, 'Local State'))).toBe(true);
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

describe('v0.7.3 Fast-Failover & Consecutive-Error Soft Cooldown', () => {
  afterEach(() => {
    db.prepare('DELETE FROM scrape_logs').run();
    resetGoogleCircuitBreaker();
    resetKayakCircuitBreaker();
  });

  function logEngineOutcome(
    provider: 'google' | 'kayak',
    status: 'Success' | 'SoldOut' | 'RateLimited' | 'Paused' | 'Error',
    offsetMs: number
  ) {
    insertScrapeLog({
      apiKeyId: null,
      provider,
      route: 'DCA -> LAX',
      flightNumber: null,
      departureDate: '2027-06-10',
      returnDate: null,
      cabinClass: 'economy',
      fareTier: 'Standard',
      passengers: 1,
      carryOnBags: 0,
      checkedBags: 0,
      status,
      statusCode: status === 'Error' ? 502 : status === 'RateLimited' ? 429 : 200,
      itineraryCount: status === 'Success' ? 5 : 0,
      lowestPrice: status === 'Success' ? 220 : null,
      currency: 'USD',
      errorMessage: status === 'Error' ? 'homepageBounce=true' : null,
      durationMs: 4200,
      queriedAt: new Date(Date.now() + offsetMs).toISOString(),
    });
  }

  it('caps Google navigation retries at 2 attempts and short-circuits remaining dates on confirmed homepageBounce', () => {
    expect(getMaxGoogleNavigationAttempts(true)).toBe(2);
    expect(getMaxGoogleNavigationAttempts(false)).toBe(3);

    expect(
      shouldShortCircuitRemainingGoogleDates({
        dateItineraryCount: 0,
        homepageBounce: true,
      })
    ).toBe(true);
    expect(
      shouldShortCircuitRemainingGoogleDates({
        dateItineraryCount: 4,
        homepageBounce: true,
      })
    ).toBe(false);
    expect(
      shouldShortCircuitRemainingGoogleDates({
        dateItineraryCount: 0,
        homepageBounce: false,
      })
    ).toBe(false);
  });

  it('tracks consecutive Error streaks per engine (ignoring RateLimited/Paused) and trips a brief soft cooldown at threshold', () => {
    logEngineOutcome('google', 'Success', -5000);
    logEngineOutcome('google', 'Error', -4000);
    logEngineOutcome('google', 'RateLimited', -3000);
    logEngineOutcome('google', 'Error', -2000);
    logEngineOutcome('kayak', 'Success', -1500);

    expect(getConsecutiveErrorCount('google')).toBe(2);
    expect(getConsecutiveErrorCount('kayak')).toBe(0);

    const belowThreshold = evaluateEngineSoftCooldown('google', 'homepageBounce=true');
    expect(belowThreshold.tripped).toBe(false);
    expect(belowThreshold.consecutiveErrors).toBe(2);
    expect(checkPreScrapeAllowance('google').allowed).toBe(true);

    logEngineOutcome('google', 'Error', -1000);
    expect(getConsecutiveErrorCount('google')).toBe(ENGINE_DEGRADATION_ERROR_THRESHOLD);

    const tripped = evaluateEngineSoftCooldown('google', 'homepageBounce=true');
    expect(tripped.tripped).toBe(true);
    expect(tripped.consecutiveErrors).toBe(ENGINE_DEGRADATION_ERROR_THRESHOLD);
    expect(tripped.retryAfter).not.toBeNull();

    const remainingMinutes =
      (Date.parse(tripped.retryAfter!) - Date.now()) / 60_000;
    expect(remainingMinutes).toBeGreaterThan(ENGINE_SOFT_COOLDOWN_MINUTES - 1);
    expect(remainingMinutes).toBeLessThanOrEqual(ENGINE_SOFT_COOLDOWN_MINUTES + 0.5);

    const googleAllowance = checkPreScrapeAllowance('google');
    expect(googleAllowance.allowed).toBe(false);
    expect(googleAllowance.reason).toContain('soft cooldown');
    expect(checkPreScrapeAllowance('kayak').allowed).toBe(true);

    // Next successful scrape clears the consecutive error streak
    logEngineOutcome('google', 'Success', 0);
    expect(getConsecutiveErrorCount('google')).toBe(0);
  });
});