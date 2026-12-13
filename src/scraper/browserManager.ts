import fs from 'fs';
import path from 'path';
import { chromium, type BrowserContext, type Page } from 'playwright';
import { getSettings } from '@/db/settings';

const PROFILE_DIR = process.env.CHROME_PROFILE_PATH || '/app/data/chrome-profile';
const MAX_CACHE_BYTES = 250 * 1024 * 1024; // 250 MB HTTP disk cache ceiling
const CHROME_MAJOR = '130';
const CHROME_FULL_VERSION = '130.0.6723.31';
const CHROME_USER_AGENT = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_MAJOR}.0.0.0 Safari/537.36`;

const BLOCKED_KAYAK_TRACKER_DOMAINS = [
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

let sharedContext: BrowserContext | null = null;
let activeProxySignature: string | null = null;
let scrapesSinceLaunch = 0;
let launchPromise: Promise<BrowserContext> | null = null;

function getDirectorySizeBytes(targetDir: string): number {
  if (!fs.existsSync(targetDir)) return 0;
  let total = 0;
  const entries = fs.readdirSync(targetDir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(targetDir, entry.name);
    try {
      if (entry.isDirectory()) {
        total += getDirectorySizeBytes(fullPath);
      } else if (entry.isFile()) {
        total += fs.statSync(fullPath).size;
      }
    } catch {
      // Ignore transient Chromium lock files
    }
  }
  return total;
}

export function pruneChromeDiskCache(): void {
  const cacheDirs = [
    path.join(PROFILE_DIR, 'Default', 'Cache'),
    path.join(PROFILE_DIR, 'Default', 'Code Cache'),
    path.join(PROFILE_DIR, 'Default', 'GPUCache'),
    path.join(PROFILE_DIR, 'ShaderCache'),
  ];

  let combinedBytes = 0;
  for (const dir of cacheDirs) {
    combinedBytes += getDirectorySizeBytes(dir);
  }

  if (combinedBytes <= MAX_CACHE_BYTES) {
    return;
  }

  for (const dir of cacheDirs) {
    try {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    } catch {
      // Best-effort cache pruning while preserving Cookies & Local Storage
    }
  }
}

async function seedGoogleConsentCookies(context: BrowserContext): Promise<void> {
  const existing = await context.cookies('https://www.google.com');

  // Remove any legacy synthetic CONSENT=PENDING+987 cookie stored in older persistent profiles
  const hasPendingConsent = existing.some(
    (c) => c.name === 'CONSENT' && c.value.startsWith('PENDING')
  );
  if (hasPendingConsent) {
    await context.addCookies([
      {
        name: 'CONSENT',
        value: 'YES+cb.20240815-07-p0.en+FX+987',
        domain: '.google.com',
        path: '/',
        expires: Math.floor(Date.now() / 1000) + 180 * 24 * 60 * 60,
        httpOnly: false,
        secure: true,
        sameSite: 'Lax',
      },
    ]);
  }

  const hasSocs = existing.some((c) => c.name === 'SOCS' && c.value.length > 0);
  if (!hasSocs) {
    const expires = Math.floor(Date.now() / 1000) + 180 * 24 * 60 * 60;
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
}

async function applyCleanClientHints(
  context: BrowserContext,
  page: Page
): Promise<void> {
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
    // Fallback to context-level userAgent if CDP override is unavailable
  }
}

async function launchPersistentBrowser(
  proxyUrl: string | null
): Promise<BrowserContext> {
  if (!fs.existsSync(PROFILE_DIR)) {
    fs.mkdirSync(PROFILE_DIR, { recursive: true });
  }

  pruneChromeDiskCache();

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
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

  context.on('close', () => {
    if (sharedContext === context) {
      sharedContext = null;
      activeProxySignature = null;
      scrapesSinceLaunch = 0;
    }
  });

  sharedContext = context;
  activeProxySignature = proxyUrl ?? '';
  scrapesSinceLaunch = 0;
  return context;
}

export function recordBrowserScrape(): void {
  if (sharedContext) {
    scrapesSinceLaunch += 1;
  }
}

export function getBrowserSessionStats(): {
  active: boolean;
  scrapesSinceLaunch: number;
} {
  return {
    active: sharedContext !== null,
    scrapesSinceLaunch,
  };
}

export async function closeBrowserContext(): Promise<void> {
  if (launchPromise) {
    try {
      await launchPromise;
    } catch {
      // Ignore failed in-flight launch during shutdown
    }
  }

  const active = sharedContext;
  sharedContext = null;
  activeProxySignature = null;
  scrapesSinceLaunch = 0;

  if (active) {
    try {
      await active.close();
    } catch {
      // Ignore already-closed browser context
    }
  }
}

export async function forceRecycleBrowserContext(): Promise<void> {
  await closeBrowserContext();
}

export async function getBrowserContext(): Promise<BrowserContext> {
  const settings = getSettings();
  const desiredProxy = settings.proxyUrl ?? '';
  const maxScrapesBeforeRecycle = Math.max(
    1,
    settings.browserRecycleScrapes || 100
  );

  // Recycle the persistent context cleanly if proxy configuration changed or scrape ceiling was reached
  if (
    sharedContext &&
    (activeProxySignature !== desiredProxy ||
      scrapesSinceLaunch >= maxScrapesBeforeRecycle)
  ) {
    const oldContext = sharedContext;
    sharedContext = null;
    activeProxySignature = null;
    scrapesSinceLaunch = 0;
    try {
      await oldContext.close();
    } catch {
      // Ignore already-closed browser context
    }
  }

  if (sharedContext) {
    return sharedContext;
  }

  if (!launchPromise) {
    launchPromise = launchPersistentBrowser(settings.proxyUrl).finally(() => {
      launchPromise = null;
    });
  }

  return launchPromise;
}

export async function openIsolatedGooglePage(): Promise<Page> {
  const context = await getBrowserContext();
  const page = await context.newPage();
  await applyCleanClientHints(context, page);

  // Defense-in-depth: lock network requests strictly to Google Flights domains and strip heavy assets
  await page.route('**/*', async (route) => {
    const request = route.request();
    const urlStr = request.url();
    const resourceType = request.resourceType();

    if (
      urlStr.startsWith('data:') ||
      urlStr.startsWith('blob:') ||
      urlStr === 'about:blank'
    ) {
      await route.continue();
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(urlStr);
    } catch {
      await route.abort('blockedbyclient');
      return;
    }

    if (parsedUrl.protocol !== 'https:') {
      await route.abort('blockedbyclient');
      return;
    }

    const host = parsedUrl.hostname.toLowerCase();
    const isAllowedDomain =
      host === 'google.com' ||
      host.endsWith('.google.com') ||
      host.endsWith('.gstatic.com') ||
      host.endsWith('.googleapis.com');

    if (!isAllowedDomain) {
      await route.abort('blockedbyclient');
      return;
    }

    if (
      resourceType === 'image' ||
      resourceType === 'media' ||
      resourceType === 'font'
    ) {
      await route.abort('blockedbyclient');
      return;
    }

    await route.continue();
  });

  return page;
}

export async function openIsolatedKayakPage(): Promise<Page> {
  const context = await getBrowserContext();
  const page = await context.newPage();
  await applyCleanClientHints(context, page);

  // Allow KAYAK, R9CDN, and first-party/edge anti-bot sensor scripts while blocking ad trackers and heavy media
  await page.route('**/*', async (route) => {
    const request = route.request();
    const urlStr = request.url();
    const resourceType = request.resourceType();

    if (
      urlStr.startsWith('data:') ||
      urlStr.startsWith('blob:') ||
      urlStr === 'about:blank'
    ) {
      await route.continue();
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(urlStr);
    } catch {
      await route.abort('blockedbyclient');
      return;
    }

    if (parsedUrl.protocol !== 'https:') {
      await route.abort('blockedbyclient');
      return;
    }

    const host = parsedUrl.hostname.toLowerCase();
    const isAdTracker = BLOCKED_KAYAK_TRACKER_DOMAINS.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );

    if (
      isAdTracker ||
      resourceType === 'media' ||
      resourceType === 'font'
    ) {
      await route.abort('blockedbyclient');
      return;
    }

    const isKayakAssetHost =
      host === 'kayak.com' ||
      host.endsWith('.kayak.com') ||
      host === 'r9cdn.net' ||
      host.endsWith('.r9cdn.net');

    if (resourceType === 'image' && !isKayakAssetHost) {
      await route.abort('blockedbyclient');
      return;
    }

    await route.continue();
  });

  return page;
}