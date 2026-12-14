export type FaqCategoryId =
  | 'flightsentry-integration'
  | 'scraper-fare-filtering'
  | 'guardrails-quotas'
  | 'security-networking';

export type FaqAccent = 'sky' | 'emerald' | 'amber' | 'purple';

export interface FaqCategory {
  id: FaqCategoryId;
  label: string;
  accent: FaqAccent;
}

export interface FaqItem {
  id: string;
  category: FaqCategoryId;
  question: string;
  answer: string;
  details?: string[];
  keywords: string[];
  action?: {
    label: string;
    href: string;
  };
}

export const FAQ_CATEGORIES: FaqCategory[] = [
  {
    id: 'flightsentry-integration',
    label: 'FlightSentry Integration',
    accent: 'sky',
  },
  {
    id: 'scraper-fare-filtering',
    label: 'Scraper & Fare Filtering',
    accent: 'emerald',
  },
  {
    id: 'guardrails-quotas',
    label: 'Guardrails & Quotas',
    accent: 'amber',
  },
  {
    id: 'security-networking',
    label: 'Security & Networking',
    accent: 'purple',
  },
];

export const FAQ_ITEMS: FaqItem[] = [
  // FlightSentry Integration
  {
    id: 'http-status-429-502-503',
    category: 'flightsentry-integration',
    question: 'What is the difference between HTTP 429, 502, and 503 responses?',
    answer:
      'OpenFareScraper uses distinct HTTP status codes so FlightSentry and custom clients know whether to wait, fail over immediately, or log an upstream error.',
    details: [
      'HTTP 429 (RateLimited): Rolling hourly/daily quota is exhausted or the active engine’s anti-bot circuit breaker is in cooldown. Includes a Retry-After timestamp so consumers can fail over cleanly.',
      'HTTP 502 (Error): Upstream Google Flights or KAYAK navigation failed, returned 0 parseable itineraries without an empty-results notice, or timed out.',
      'HTTP 503 (Paused): Global Pause is enabled by an administrator. Requests are rejected immediately without launching Chromium or consuming rolling quota.',
    ],
    keywords: ['429', '502', '503', 'status', 'rate limit', 'paused', 'error', 'failover'],
    action: { label: 'View Status Matrix in API Docs', href: '/api-docs' },
  },
  {
    id: 'flightsentry-base-url',
    category: 'flightsentry-integration',
    question: 'Which Base URL and timeout should I use when connecting FlightSentry?',
    answer:
      'If FlightSentry and OpenFareScraper share a Docker Compose network, use http://openfarescraper:4001. Otherwise use your LAN host or reverse-proxy URL.',
    details: [
      'Authenticate using an ofs_... API key minted in Settings → Security via Authorization: Bearer <key> or X-API-Key.',
      'Because scrapes execute sequentially (concurrency = 1) with human-like jitter delays, set consumer HTTP read timeouts to at least 90,000 ms.',
    ],
    keywords: ['flightsentry', 'base url', 'docker', 'timeout', 'api key', 'ofs_', 'bearer'],
    action: { label: 'Manage API Keys', href: '/settings/security' },
  },
  {
    id: 'health-endpoint-polling',
    category: 'flightsentry-integration',
    question: 'How does GET /api/v1/health prevent wasted scrape attempts?',
    answer:
      'GET /api/v1/health returns overall readiness, active routingMode, per-engine pacing (pacing.google / pacing.kayak), independent engine states/quotas (engines.google / engines.kayak), and FIFO queue depth.',
    details: [
      'Clients can inspect engines.google and engines.kayak individually—overall state stays ready if one engine is in cooldown while the other is healthy and failback is enabled.',
      'The pacing object lets companion apps like FlightSentry anticipate inter-navigation jitter delays on multi-date or failback searches.',
      'The health payload also exposes latestVersion, updateAvailable, and active announcements for monitoring.',
    ],
    keywords: ['health', 'polling', 'queueDepth', 'failover', 'state', 'ready', 'pacing', 'engines', 'routingMode'],
    action: { label: 'Test /api/v1/health in API Docs', href: '/api-docs' },
  },

  // Scraper & Fare Filtering
  {
    id: 'standard-vs-basic-protobuf',
    category: 'scraper-fare-filtering',
    question: 'How does Standard (exclude Basic) vs. Basic Economy filtering work?',
    answer:
      'On US, US-territory, and Canada routes, Google Flights encodes the native "Economy (exclude Basic)" protobuf flag (field 25 = 1 + tfu=EgYIABAAGAA) directly into the search URL.',
    details: [
      'This accurately excludes Basic Economy on Google Flights even on airlines that include a free carry-on bag (American, Delta, Alaska, JetBlue, Southwest), and intercepted GetShoppingResults XHR payloads are inspected to reject pre-filter responses.',
      'KAYAK natively enforces carry-on (cfc) and checked bag (bfc) filters in the URL, but does not have a native "Exclude Basic Economy" toggle.',
      'Whenever a requested fare-tier or bag filter cannot be natively enforced (such as KAYAK handling a Standard economy request or Google falling back to unfiltered Economy), OpenFareScraper reports the exact unapplied filter(s) in meta.degradedFilters (e.g. ["exclude_basic_economy"]).',
    ],
    keywords: ['basic', 'standard', 'protobuf', 'tfs', 'tfu', 'exclude basic', 'carry-on', 'degradedFilters'],
    action: { label: 'Run Live Test Scrape', href: '/dashboard' },
  },
  {
    id: 'multi-airport-multi-stop',
    category: 'scraper-fare-filtering',
    question: 'How do multi-airport arrays and multi-stop (2-stop / 3-stop) scrapes work?',
    answer:
      'You can pass 1 to 8 unique 3-letter IATA codes for origin and/or destination in a single request on both Google Flights and KAYAK, consuming only 1 quota unit.',
    details: [
      'When maxStops is not 0, Google Flights expands "View more flights" and KAYAK parses full leg/segment graphs so 1-stop, 2-stop, and 3-stop (up to 4 legs) itineraries are extracted.',
      'For exact connecting flights, pass legs[] (and returnLegs[] on round-trips) with operating airline and optional bookingAirline codeshares, or comma-separated flight numbers (e.g. UA219,UA1283).',
    ],
    keywords: ['multi-airport', 'multi-stop', 'layover', 'legs', 'codeshare', 'bookingAirline', 'view more flights'],
    action: { label: 'View Scrape Schema', href: '/api-docs' },
  },
  {
    id: 'dual-engine-routing-failback',
    category: 'scraper-fare-filtering',
    question: 'How do Dual-Engine Routing Modes and Google-to-KAYAK Failback work?',
    answer:
      'By default (us_ca_google_else_kayak), OpenFareScraper uses Google Flights on US, US-territory, and Canada routes where Exclude-Basic is natively supported, and routes all other routes to KAYAK.',
    details: [
      'You can switch between us_ca_google_else_kayak, google_only, kayak_only, and both (sequential execution + merged deduplicated results) in Settings → Scrapers.',
      'With Unified Capability Failback enabled (default ON), requests automatically fail over from Google Flights to KAYAK if Google cannot enforce Exclude-Basic, cannot apply requested carry-on/checked bags, or is in circuit-breaker cooldown while KAYAK is healthy.',
    ],
    keywords: ['routing', 'kayak', 'google', 'failback', 'both', 'us_ca_google_else_kayak', 'bags'],
    action: { label: 'Configure Routing & Failback', href: '/settings/scrapers' },
  },
  {
    id: 'kayak-tiers-deduplication',
    category: 'scraper-fare-filtering',
    question: 'How do KAYAK Booking Provider Tiers and 2-Layer Deduplication work?',
    answer:
      'Airlines Direct is always enabled (locked ON), while Major OTAs and All Other OTAs / Hacker Fares are optional toggles (default OFF) in Settings → Scrapers.',
    details: [
      'Layer 1 (within a flight): Picks the lowest price among enabled tiers; price ties break Airlines Direct > Major OTAs > Other OTAs.',
      'Layer 2 (across codeshares/OTAs): Collapses identical physical flights (same route, timestamps, stops, layovers) into one entry while preserving alternate flight numbers in codeshares[] so specific flight tracking still matches.',
    ],
    keywords: ['kayak', 'ota', 'airlines direct', 'hacker fare', 'deduplication', 'codeshares', 'tie-breaker'],
    action: { label: 'Configure KAYAK Providers', href: '/settings/scrapers' },
  },
  {
    id: 'multi-date-passengers-pricing',
    category: 'scraper-fare-filtering',
    question: 'How do round-trip queries, ±3 day flexible windows, passengers, and baggage pricing work?',
    answer:
      'One-way queries support flexible departure windows up to ±3 days (1–7 dates within a 7-calendar-day span via departureFlexDays or departureDates[]), while round-trip queries pair an exact departureDate with an exact returnDate (plus optional returnFlightNumber / returnLegs[]) for 1–9 adults, 0–1 carry-on bags, and 0–2 checked bags.',
    details: [
      'price on ScrapeResponse and RouteItinerary is always normalized per person (covering the full round-trip when returnDate is set), with totalPrice (perPerson × passengers) also exposed.',
      'KAYAK returns paired outbound + returnSlice itineraries in a single navigation, while Google Flights encodes native round-trip tfs slices and resolves Returning flights directly via tfs field 4 SelectedLeg without brittle DOM clicking.',
      'Randomized jitter applies strictly per upstream engine (Google → Google and KAYAK → KAYAK); switching between Google Flights and KAYAK incurs 0ms cross-engine wait.',
    ],
    keywords: ['round-trip', 'returnDate', 'returnSlice', 'multi-date', 'departureDates', 'passengers', 'bags', 'carryOnBags', 'checkedBags', 'totalPrice', 'per person', 'jitter'],
    action: { label: 'Try Round-Trip in Live Test Scrape', href: '/dashboard' },
  },
  {
    id: 'soldout-vs-error',
    category: 'scraper-fare-filtering',
    question: 'When does a scrape return SoldOut (200) vs. Error (502)?',
    answer:
      'SoldOut is returned only when the active engine loads cleanly and confirms no flights exist or returns itineraries that do not match your request filters.',
    details: [
      'If Google Flights returns 0 parseable itineraries without an explicit empty-results banner, OpenFareScraper returns HTTP 502 (Error) with diagnostic details instead of a false SoldOut.',
    ],
    keywords: ['soldout', 'error', '502', 'empty', '0 itineraries', 'diagnostic'],
  },

  // Guardrails & Quotas
  {
    id: 'sorry-index-cooldown',
    category: 'guardrails-quotas',
    question: 'Why did a Circuit Breaker trip (/sorry/index, sitecaptcha, 429, or reCAPTCHA)?',
    answer:
      'Google Flights and KAYAK maintain independent circuit breakers. If Google returns HTTP 429/403, /sorry/index, consent.google.com, or reCAPTCHA, or if KAYAK returns HTTP 429/403, sitecaptcha, or PerimeterX/Akamai verification, only that engine’s circuit breaker trips.',
    details: [
      'Google Flights defaults to a 60-minute cooldown and KAYAK defaults to a 90-minute cooldown. When Google is in cooldown and failback is enabled, KAYAK continues serving traffic normally.',
      'You can manually clear each engine’s cooldown independently from the Dashboard ("Reset Google Cooldown" / "Reset KAYAK Cooldown") and tune per-engine jitter or caps in Settings → Guardrails.',
    ],
    keywords: ['sorry', 'sitecaptcha', 'perimeterx', 'captcha', 'recaptcha', 'circuit breaker', 'cooldown', '429', '403', 'blocked'],
    action: { label: 'Adjust Guardrails', href: '/settings/guardrails' },
  },
  {
    id: 'chromium-recycling',
    category: 'guardrails-quotas',
    question: 'What does Chromium Browser Recycling do, and why is shm_size: "1gb" recommended?',
    answer:
      'OpenFareScraper reuses a persistent headless Chromium context across both Google Flights and KAYAK for speed, then automatically closes and relaunches it after N scrapes (default 100) to keep memory and disk cache lean.',
    details: [
      'During relaunch, HTTP disk caches over 250 MB are pruned while preserving browser profile cookies and consent state.',
      'Setting shm_size: "1gb" in docker-compose.yml prevents Chromium /dev/shm exhaustion and blank tab crashes during heavy multi-stop expansions.',
    ],
    keywords: ['chromium', 'recycle', 'memory', 'cache', 'shm_size', 'docker', 'browser'],
    action: { label: 'Configure Browser Lifecycle', href: '/settings/guardrails' },
  },
  {
    id: 'rolling-quotas-and-pause',
    category: 'guardrails-quotas',
    question: 'How are rolling hourly and daily quotas counted?',
    answer:
      'Google Flights and KAYAK each track independent sliding 60-minute and 24-hour quotas from scrape_logs, excluding RateLimited (429) and Paused (503) rejections.',
    details: [
      'Both API key scrapes and Dashboard Live Test Scrapes count toward the active engine’s rolling caps (default 20/hr & 150/day for Google; 15/hr & 100/day for KAYAK).',
      'Enabling Global Pause halts both engines immediately without consuming any quota.',
    ],
    keywords: ['quota', 'hourly', 'daily', 'rolling', 'pause', 'limit', 'google', 'kayak'],
    action: { label: 'View Engine Telemetry', href: '/dashboard' },
  },

  // Security & Networking
  {
    id: 'webauthn-lan-ip',
    category: 'security-networking',
    question: 'Why are WebAuthn passkeys disabled on raw IP addresses or plain HTTP?',
    answer:
      'Browsers enforce strict WebAuthn security rules: passkeys require a secure context (HTTPS or localhost) and a valid domain hostname—raw IPv4/IPv6 addresses are rejected by the browser.',
    details: [
      'When accessing OpenFareScraper over a plain HTTP LAN IP, sign in with your admin username and password.',
      'To enroll and use Touch ID, Face ID, or hardware security keys, serve OpenFareScraper behind HTTPS with a hostname (or access via localhost).',
    ],
    keywords: ['passkey', 'webauthn', 'https', 'http', 'raw ip', 'lan', 'localhost', 'touch id'],
    action: { label: 'Manage Security & Passkeys', href: '/settings/security' },
  },
  {
    id: 'trust-proxy-env',
    category: 'security-networking',
    question: 'When should I set TRUST_PROXY=true?',
    answer:
      'Set TRUST_PROXY=true only when OpenFareScraper runs behind a trusted reverse proxy (such as Nginx, Caddy, Traefik, or Cloudflare Tunnel) that sets X-Forwarded-For, X-Forwarded-Host, and X-Forwarded-Proto.',
    details: [
      'By default, TRUST_PROXY is disabled so direct clients cannot spoof forwarded headers to bypass per-IP login rate limits or alter WebAuthn origin checks.',
      'When behind an HTTPS reverse proxy, enabling TRUST_PROXY=true ensures Secure cookies, WebAuthn origins, and client IP logging work accurately.',
    ],
    keywords: ['TRUST_PROXY', 'reverse proxy', 'nginx', 'caddy', 'traefik', 'x-forwarded-for', 'ip'],
  },
  {
    id: 'encryption-secret-backups',
    category: 'security-networking',
    question: 'How does ENCRYPTION_SECRET work with outbound proxies and backups?',
    answer:
      'Saved outbound proxy URLs are encrypted at rest in SQLite using AES-256-GCM. The key is derived from ENCRYPTION_SECRET (16+ chars) or auto-generated at /app/data/.encryption_key (0600).',
    details: [
      'Portable JSON backups export proxy URLs in plaintext (after a warning prompt) and re-encrypt them on import using the target container’s active key.',
      'Binary SQLite snapshots (.db) keep proxy values encrypted—keep your matching ENCRYPTION_SECRET or .encryption_key file to decrypt them after restoring.',
    ],
    keywords: ['ENCRYPTION_SECRET', 'encryption', 'proxy', 'backup', 'sqlite', 'aes', '.encryption_key'],
    action: { label: 'Open Backup & Data', href: '/settings/data' },
  },
];