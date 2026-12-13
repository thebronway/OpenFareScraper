import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';

const CHROME_MAJOR = '130';
const CHROME_FULL_VERSION = '130.0.6723.31';
const CHROME_USER_AGENT = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_MAJOR}.0.0.0 Safari/537.36`;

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
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setUserAgentOverride', {
      userAgent: CHROME_USER_AGENT,
      acceptLanguage: 'en-US,en;q=0.9',
      platform: 'Linux x86_64',
      userAgentMetadata: {
        brands: [
          { brand: 'Chromium', version: CHROME_MAJOR },
          { brand: 'Google Chrome', version: CHROME_MAJOR },
          { brand: 'Not?A_Brand', version: '99' },
        ],
        fullVersionList: [
          { brand: 'Chromium', version: CHROME_FULL_VERSION },
          { brand: 'Google Chrome', version: CHROME_FULL_VERSION },
          { brand: 'Not?A_Brand', version: '99.0.0.0' },
        ],
        fullVersion: CHROME_FULL_VERSION,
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

  const context = await chromium.launchPersistentContext(profileDir, {
    headless: true,
    viewport: { width: 1366, height: 768 },
    locale: 'en-US',
    timezoneId: process.env.TZ || 'America/New_York',
    userAgent: CHROME_USER_AGENT,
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