import { describe, expect, it } from 'vitest';
import { DOCS_LINKS } from '@/utils/docsLinks';

describe('v0.7.7 Documentation Links', () => {
  it('points website and documentation links to the OpenFareScraper pages on flightsentry.app', () => {
    expect(DOCS_LINKS.website).toBe('https://flightsentry.app/openfarescraper/');
    expect(DOCS_LINKS.docs).toBe('https://flightsentry.app/docs/openfarescraper/');
    expect(DOCS_LINKS.apiDocs).toBe('https://flightsentry.app/docs/api/openfarescraper/');
    expect(DOCS_LINKS.gettingStarted).toBe(
      'https://flightsentry.app/docs/getting-started/openfarescraper/'
    );
  });

  it('keeps the GitHub and Docker Hub links', () => {
    expect(DOCS_LINKS.repo).toBe('https://github.com/thebronway/OpenFareScraper');
    expect(DOCS_LINKS.issues).toBe(`${DOCS_LINKS.repo}/issues`);
    expect(DOCS_LINKS.changelog).toBe(`${DOCS_LINKS.repo}/blob/main/CHANGELOG.md`);
    expect(DOCS_LINKS.dockerHub).toBe(
      'https://hub.docker.com/r/thebronway/openfarescraper'
    );
  });
});
