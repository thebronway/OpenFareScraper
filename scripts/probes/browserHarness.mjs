import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const DEFAULT_CHROMIUM_FULL_VERSION = '156.0.8078.4';

function resolveProbeChromiumIdentity(rawBrowserVersion) {
  const cleaned = String(rawBrowserVersion || '').trim();
  const match = cleaned.match(/^(\d+)\.\d+\.\d+\.\d+$/);
  const fullVersion = match ? cleaned : DEFAULT_CHROMIUM_FULL_VERSION;
  const majorVersion = match
    ? match[1]
    : DEFAULT_CHROMIUM_FULL_VERSION.split('.')[0];

  return {
    majorVersion,
    fullVersion,
    userAgent: `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${majorVersion}.0.0.0 Safari/537.36`,
  };
}

const BLOCKED_THIRD_PARTY_TRACKERS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googletagmanager.com',
  'google-analytics.com',
  'facebook.net',
  'facebook.com',
  'tiktok.com',
  'bing.com',
  'criteo.com',
  'taboola.com',
  'outbrain.com',
];

async function applyCleanClientHints(context, page) {
  try {
    const identity = resolveProbeChromiumIdentity(context.browser()?.version());
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setUserAgentOverride', {
      userAgent: identity.userAgent,
      acceptLanguage: 'en-US,en;q=0.9',
      platform: 'Linux x86_64',
      userAgentMetadata: {
        brands: [
          { brand: 'Chromium', version: identity.majorVersion },
          { brand: 'Google Chrome', version: identity.majorVersion },
          { brand: 'Not?A_Brand', version: '99' },
        ],
        fullVersionList: [
          { brand: 'Chromium', version: identity.fullVersion },
          { brand: 'Google Chrome', version: identity.fullVersion },
          { brand: 'Not?A_Brand', version: '99.0.0.0' },
        ],
        fullVersion: identity.fullVersion,
        platform: 'Linux',
        platformVersion: '6.1.0',
        architecture: 'x86',
        model: '',
        mobile: false,
        bitness: '64',
        wow64: false,
      },
    });
    await cdp.detach().catch(() => null);
  } catch {
    // Fallback to context userAgent if CDP override fails
  }
}

async function seedGoogleConsentCookies(context) {
  const expires = Math.floor(Date.now() / 1000) + 90 * 24 * 60 * 60;
  await context.addCookies([
    {
      name: 'SOCS',
      value: 'CAISHAgCEhJnd3NfMjAyNDA4MTUtMF9SQzIaAmVuIAEaBgiA_LyaBg',
      domain: '.google.com',
      path: '/',
      expires,
      httpOnly: false,
      secure: true,
      sameSite: 'Lax',
    },
  ]);
}

export async function createResearchBrowserSession(proxyUrl = null) {
  const baseDir = fs.existsSync('/app/data') ? '/app/data/research' : os.tmpdir();
  fs.mkdirSync(baseDir, { recursive: true });
  const profileDir = path.join(baseDir, '.research-chrome-profile');
  fs.mkdirSync(profileDir, { recursive: true });

  const fallbackIdentity = resolveProbeChromiumIdentity();
  const context = await chromium.launchPersistentContext(profileDir, {
    channel: 'chromium',
    headless: true,
    viewport: { width: 1366, height: 768 },
    locale: 'en-US',
    timezoneId: process.env.TZ || 'America/New_York',
    userAgent: fallbackIdentity.userAgent,
    proxy: proxyUrl ? { server: proxyUrl } : undefined,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-blink-features=AutomationControlled',
      '--disable-gpu',
      '--no-first-run',
      '--no-default-browser-check',
    ],
  });

  await seedGoogleConsentCookies(context);

  return {
    context,
    dataDir: baseDir,
    async openGooglePage() {
      const page = await context.newPage();
      await applyCleanClientHints(context, page);
      await page.route('**/*', async (route) => {
        const req = route.request();
        const urlStr = req.url();
        const type = req.resourceType();

        if (urlStr.startsWith('data:') || urlStr.startsWith('blob:') || urlStr === 'about:blank') {
          await route.continue();
          return;
        }

        let parsed;
        try {
          parsed = new URL(urlStr);
        } catch {
          await route.abort('blockedbyclient');
          return;
        }

        const host = parsed.hostname.toLowerCase();
        const allowed =
          parsed.protocol === 'https:' &&
          (host === 'google.com' ||
            host.endsWith('.google.com') ||
            host.endsWith('.gstatic.com') ||
            host.endsWith('.googleapis.com'));

        if (!allowed || type === 'image' || type === 'media' || type === 'font') {
          await route.abort('blockedbyclient');
          return;
        }
        await route.continue();
      });
      return page;
    },

    async openKayakPage() {
      const page = await context.newPage();
      await applyCleanClientHints(context, page);
      await page.route('**/*', async (route) => {
        const req = route.request();
        const urlStr = req.url();
        const type = req.resourceType();

        if (urlStr.startsWith('data:') || urlStr.startsWith('blob:') || urlStr === 'about:blank') {
          await route.continue();
          return;
        }

        let parsed;
        try {
          parsed = new URL(urlStr);
        } catch {
          await route.abort('blockedbyclient');
          return;
        }

        if (parsed.protocol !== 'https:') {
          await route.abort('blockedbyclient');
          return;
        }

        const host = parsed.hostname.toLowerCase();
        const isAdTracker = BLOCKED_THIRD_PARTY_TRACKERS.some(
          (domain) => host === domain || host.endsWith(`.${domain}`)
        );

        // Allow KAYAK, its R9 CDN, and any first-party/edge anti-bot sensor scripts; block ad bloat & heavy media
        if (isAdTracker || type === 'media' || type === 'font') {
          await route.abort('blockedbyclient');
          return;
        }

        if (type === 'image' && !host.includes('kayak.') && !host.endsWith('.r9cdn.net')) {
          await route.abort('blockedbyclient');
          return;
        }

        await route.continue();
      });
      return page;
    },

    async close() {
      await context.close().catch(() => null);
    },
  };
}

export async function inspectPageBlockState(page, provider, httpStatus, hasParsedFlights) {
  const currentUrl = page.url().toLowerCase();
  const title = (await page.title().catch(() => '')).toLowerCase();

  if (httpStatus === 429 || httpStatus === 403) {
    return { blocked: true, reason: `${provider} returned HTTP ${httpStatus} (${currentUrl})` };
  }

  if (provider === 'google') {
    if (currentUrl.includes('/sorry/index')) {
      return { blocked: true, reason: 'Google /sorry/index automated traffic block.' };
    }
    if (!hasParsedFlights) {
      const html = (await page.content().catch(() => '')).toLowerCase();
      if (html.includes('systems have detected unusual traffic')) {
        return { blocked: true, reason: 'Google unusual traffic interstitial detected.' };
      }
    }
  }

  if (provider === 'kayak') {
    if (
      currentUrl.includes('sitecaptcha') ||
      currentUrl.includes('/security/check') ||
      title.includes('access denied') ||
      title.includes('robot') ||
      title.includes('security check')
    ) {
      return { blocked: true, reason: `KAYAK anti-bot challenge triggered (${currentUrl || title}).` };
    }

    if (!hasParsedFlights) {
      const bodySnippet = await page
        .evaluate(() => (document.body?.innerText || '').slice(0, 1500).toLowerCase())
        .catch(() => '');
      if (
        bodySnippet.includes('confirm that you are a real') ||
        bodySnippet.includes('please verify you are a human') ||
        bodySnippet.includes('access to this page has been denied') ||
        bodySnippet.includes('reference #')
      ) {
        return { blocked: true, reason: 'KAYAK Akamai/PerimeterX human verification challenge.' };
      }
    }
  }

  return { blocked: false, reason: null };
}