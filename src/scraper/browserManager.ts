import fs from 'fs';
import path from 'path';
import { chromium, type BrowserContext, type Page } from 'playwright';
import { connectionsDb } from '@/db/connections';
import { settingsDb } from '@/db/settings';
import { currentConnection } from '@/services/connections/connectionContext';
import { selectConnection, type ActiveConnection } from '@/services/connections/connectionSelection';
import { startProxyForwarder } from '@/services/connections/proxyForwarder';
import { resolveChromiumIdentity } from './browserIdentity';

const PROFILE_DIR = process.env.CHROME_PROFILE_PATH || '/app/data/chrome-profile';
// Each proxy gets its own profile, so cookies from one IP address are never sent from another
const PROXY_PROFILES_DIR = path.join(path.dirname(PROFILE_DIR), 'chrome-profiles');

/** Direct keeps the original profile, so its cookies survive the upgrade to v0.7.13. */
export function profileDirForConnection(connection: ActiveConnection): string {
  return connection.kind === 'direct'
    ? PROFILE_DIR
    : path.join(PROXY_PROFILES_DIR, `proxy-${connection.id}`);
}

/** Deletes a removed proxy's browser profile. Best effort. */
export function removeConnectionProfile(connectionId: number): void {
  try {
    fs.rmSync(path.join(PROXY_PROFILES_DIR, `proxy-${connectionId}`), { recursive: true, force: true });
  } catch {
    // Ignore a profile that is missing or still locked
  }
}
const MAX_CACHE_BYTES = 250 * 1024 * 1024; // 250 MB HTTP disk cache ceiling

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
/** Browsers launched since the server started, so a search can tell whether it got a fresh one. */
let browserLaunchCount = 0;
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

export function pruneChromeDiskCache(profileDir: string = PROFILE_DIR): void {
  const cacheDirs = [
    path.join(profileDir, 'Default', 'Cache'),
    path.join(profileDir, 'Default', 'Code Cache'),
    path.join(profileDir, 'Default', 'GPUCache'),
    path.join(profileDir, 'ShaderCache'),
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
    const identity = resolveChromiumIdentity(context.browser()?.version());
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setUserAgentOverride', {
      userAgent: identity.userAgent,
      acceptLanguage: identity.acceptLanguage,
      platform: identity.platform,
      userAgentMetadata: identity.userAgentMetadata,
    });
    await cdp.detach().catch(() => null);
  } catch {
    // Fallback to context-level userAgent if CDP override is unavailable
  }
}

const CHROMIUM_SINGLETON_LOCK_FILES = [
  'SingletonLock',
  'SingletonCookie',
  'SingletonSocket',
] as const;

export function clearStaleChromiumProfileLocks(
  profileDir: string = PROFILE_DIR
): void {
  for (const filename of CHROMIUM_SINGLETON_LOCK_FILES) {
    try {
      fs.rmSync(path.join(profileDir, filename), { force: true });
    } catch {
      // Best-effort cleanup of stale Chromium singleton lock files/symlinks
    }
  }
}

async function launchPersistentBrowser(
  connection: ActiveConnection,
  signature: string
): Promise<BrowserContext> {
  const profileDir = profileDirForConnection(connection);
  const proxyUrl = connection.proxyUrl;
  if (!fs.existsSync(profileDir)) {
    fs.mkdirSync(profileDir, { recursive: true });
  }

  clearStaleChromiumProfileLocks(profileDir);
  pruneChromeDiskCache(profileDir);

  const fallbackIdentity = resolveChromiumIdentity();
  // Chromium connects to a local forwarder that signs in to the upstream proxy for it
  const forwarder = proxyUrl ? await startProxyForwarder(proxyUrl) : null;
  let context: BrowserContext;
  try {
    context = await chromium.launchPersistentContext(profileDir, {
      channel: 'chromium',
      headless: true,
      viewport: { width: 1366, height: 768 },
      locale: 'en-US',
      timezoneId: process.env.TZ || 'America/New_York',
      userAgent: fallbackIdentity.userAgent,
      proxy: forwarder ? { server: forwarder.url } : undefined,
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
  } catch (err) {
    await forwarder?.close();
    throw err;
  }

  context.on('close', () => {
    void forwarder?.close();
    if (sharedContext === context) {
      sharedContext = null;
      activeProxySignature = null;
      scrapesSinceLaunch = 0;
    }
  });

  await seedGoogleConsentCookies(context);

  sharedContext = context;
  activeProxySignature = signature;
  scrapesSinceLaunch = 0;
  browserLaunchCount += 1;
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

export function getBrowserLaunchCount(): number {
  return browserLaunchCount;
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

/** Identifies a launched browser: which connection, with which address. */
function connectionSignature(connection: ActiveConnection): string {
  return connection.kind === 'direct' ? 'direct' : `proxy:${connection.id}:${connection.proxyUrl}`;
}

/** The connection set for the current search attempt, or the first one the mode allows. */
function resolveBrowserConnection(): ActiveConnection {
  const fromAttempt = currentConnection();
  if (fromAttempt) return fromAttempt;
  const settings = settingsDb.get();
  const selection = selectConnection(settings.connectionMode, connectionsDb.list());
  if (!selection.ok) {
    // Always use a proxy never falls back to the direct connection
    throw new Error(selection.reason);
  }
  return selection.connection;
}

export async function getBrowserContext(): Promise<BrowserContext> {
  const settings = settingsDb.get();
  const connection = resolveBrowserConnection();
  const desiredSignature = connectionSignature(connection);
  const maxScrapesBeforeRecycle = Math.max(
    1,
    settings.browserRecycleScrapes || 100
  );

  // Let a launch that is already running finish before deciding whether to reuse it
  if (launchPromise) {
    try {
      await launchPromise;
    } catch {
      // A failed launch is retried below
    }
  }

  // Recycle the persistent context cleanly if the connection changed or the scrape ceiling was reached
  if (
    sharedContext &&
    (activeProxySignature !== desiredSignature ||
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
    launchPromise = launchPersistentBrowser(connection, desiredSignature).finally(() => {
      launchPromise = null;
    });
  }

  return launchPromise;
}

export async function openIsolatedGooglePage(): Promise<Page> {
  const context = await getBrowserContext();
  const page = await context.newPage();
  await applyCleanClientHints(context, page);

  // Defense-in-depth: lock network requests strictly to Google Flights domains and strip video and audio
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

    // Images and fonts load as in a normal browser: blocking them is a sign of automation to Google
    if (resourceType === 'media') {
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