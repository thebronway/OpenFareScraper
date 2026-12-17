import { describe, expect, it } from 'vitest';
import { resolveChromiumIdentity } from '@/scraper/browserIdentity';
import { isGoogleHomepageFallback } from '@/scraper/google/googleNavigationAttempt';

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