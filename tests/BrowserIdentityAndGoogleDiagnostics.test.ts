import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveChromiumIdentity } from '@/scraper/browserIdentity';
import { clearStaleChromiumProfileLocks } from '@/scraper/browserManager';
import { isGoogleHomepageFallback, shouldRetryGoogleNavigationAttempt } from '@/scraper/google/googleNavigationAttempt';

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