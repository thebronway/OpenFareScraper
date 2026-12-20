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
    question: 'What do the 429, 502 and 503 errors mean?',
    answer:
      'They tell your app whether to wait, try another source, or report a problem.',
    details: [
      '429: You reached a search limit, or the site needs a break. The response says when to try again.',
      '502: The search failed, timed out, or returned a page that could not be read.',
      '503: Global Pause is on, or a database update failed. No search was run.',
      '499: The search was cancelled, by a cancel request or because your app disconnected. Its status is Cancelled.',
    ],
    keywords: ['429', '499', '502', '503', 'status', 'cancelled', 'rate limit', 'paused', 'error', 'failover'],
    action: { label: 'View Status Matrix in API Docs', href: '/api-docs' },
  },
  {
    id: 'flightsentry-base-url',
    category: 'flightsentry-integration',
    question: 'What address and timeout should I use?',
    answer:
      'If FlightSentry and OpenFareScraper run in the same Docker Compose file, use http://openfarescraper:4001. Otherwise, use the address you open in your browser.',
    details: [
      'Send your API key as Authorization: Bearer <key> or X-API-Key. Create keys in Settings → Security.',
      'Set the timeout to at least 90 seconds. Searches run one at a time and include pauses.',
      'If you ask for progress updates (Accept: application/x-ndjson), a line arrives at least every 15 seconds, so you can time out when updates stop instead.',
    ],
    keywords: ['flightsentry', 'base url', 'docker', 'timeout', 'api key', 'ofs_', 'bearer'],
    action: { label: 'Manage API Keys', href: '/settings/security' },
  },
  {
    id: 'health-endpoint-polling',
    category: 'flightsentry-integration',
    question: 'How can my app check that OpenFareScraper is ready?',
    answer:
      'Call GET /api/v1/health before you search. It shows whether OpenFareScraper is ready, how many searches are waiting, and the limits for each site.',
    details: [
      'Google Flights and KAYAK are listed separately under engines. One can be ready while the other is taking a break.',
      'It also shows the wait times between searches, and whether an update is available.',
    ],
    keywords: ['health', 'polling', 'queueDepth', 'failover', 'state', 'ready', 'pacing', 'engines', 'routingMode'],
    action: { label: 'Test /api/v1/health in API Docs', href: '/api-docs' },
  },
  {
    id: 'progress-and-cancel',
    category: 'flightsentry-integration',
    question: "Can my app follow a search's progress, or cancel it?",
    answer:
      'Yes. Send Accept: application/x-ndjson with POST /api/v1/scrape to get one JSON line per update instead of a single reply.',
    details: [
      'The first line is accepted, with the scrapeId. Then come queued, engine_started, step, waiting and step_result lines, a heartbeat every 15 seconds, and finally result or error.',
      "step_result carries that step's matching flights, so a later failure does not lose them. Google reports one step per day; KAYAK reports one per page load, which covers several days.",
      'To cancel, send POST /api/v1/scrape/{scrapeId}/cancel with the same API key, or disconnect. A waiting search is removed at once; a running one stops after the page it is loading.',
      'Searches refused before they start still get the plain 429 or 503 reply.',
    ],
    keywords: ['progress', 'stream', 'ndjson', 'heartbeat', 'cancel', 'scrapeId', 'timeout', 'step_result'],
    action: { label: 'View POST /api/v1/scrape in API Docs', href: '/api-docs' },
  },

  // Scraper & Fare Filtering
  {
    id: 'standard-vs-basic-protobuf',
    category: 'scraper-fare-filtering',
    question: 'Can it leave out Basic Economy fares?',
    answer:
      'Yes, on US and Canada routes, where Google Flights has a filter for this. KAYAK does not have one.',
    details: [
      'KAYAK can filter by carry-on and checked bags instead.',
      'If a filter could not be applied, the response lists it in meta.degradedFilters, so you know the price may include Basic Economy.',
    ],
    keywords: ['basic', 'standard', 'protobuf', 'tfs', 'tfu', 'exclude basic', 'carry-on', 'degradedFilters'],
    action: { label: 'Run Live Test Scrape', href: '/dashboard' },
  },
  {
    id: 'multi-airport-multi-stop',
    category: 'scraper-fare-filtering',
    question: 'Can I search several airports, or flights with stops?',
    answer:
      'Yes. Send up to 8 airport codes for the origin and for the destination. Results can include up to 3 stops.',
    details: [
      'One search with several airports counts as one toward your limit.',
      'To find an exact connection, send its flight numbers separated by commas, such as UA219,UA1283, or describe each leg in legs[].',
    ],
    keywords: ['multi-airport', 'multi-stop', 'layover', 'legs', 'codeshare', 'bookingAirline', 'view more flights'],
    action: { label: 'View Scrape Schema', href: '/api-docs' },
  },
  {
    id: 'dual-engine-routing-failback',
    category: 'scraper-fare-filtering',
    question: 'When does it use Google Flights, and when KAYAK?',
    answer:
      'By default, it uses Google Flights for US and Canada routes and KAYAK for all others.',
    details: [
      'You can choose one site only, or search both and combine the results, in Settings → Scrapers.',
      'If Google cannot apply your filters or needs a break, the search moves to KAYAK. You can turn this off.',
    ],
    keywords: ['routing', 'kayak', 'google', 'failback', 'both', 'us_ca_google_else_kayak', 'bags'],
    action: { label: 'Configure Routing & Failback', href: '/settings/scrapers' },
  },
  {
    id: 'kayak-tiers-deduplication',
    category: 'scraper-fare-filtering',
    question: 'Which KAYAK sellers are included?',
    answer:
      'Fares sold directly by airlines are always included. Major travel sites, and smaller sites and Hacker Fares, are off until you turn them on in Settings → Scrapers.',
    details: [
      'If several sellers offer the same flight, you get the lowest price. If prices are equal, the airline comes first.',
      'A flight sold under several flight numbers appears once. The other numbers are in codeshares[].',
    ],
    keywords: ['kayak', 'ota', 'airlines direct', 'hacker fare', 'deduplication', 'codeshares', 'tie-breaker'],
    action: { label: 'Configure KAYAK Providers', href: '/settings/scrapers' },
  },
  {
    id: 'multi-date-passengers-pricing',
    category: 'scraper-fare-filtering',
    question: 'How do dates, travelers and prices work?',
    answer:
      'The price field is always per person, and totalPrice covers everyone. For a round trip, both include the outbound and return flights.',
    details: [
      'One-way searches can cover up to 7 dates, as far as 3 days either side of your date.',
      'Round trips need an exact departure and return date.',
      'If the return flight uses different airports, set returnOrigin or returnDestination. Leave them out to fly the same route back.',
      'You can search for 1 to 9 adults, each with up to 1 carry-on and 2 checked bags.',
    ],
    keywords: ['round-trip', 'returnDate', 'returnOrigin', 'returnDestination', 'returnSlice', 'multi-date', 'departureDates', 'passengers', 'bags', 'carryOnBags', 'checkedBags', 'totalPrice', 'per person', 'jitter'],
    action: { label: 'Try Round-Trip in Live Test Scrape', href: '/dashboard' },
  },
  {
    id: 'missing-airline-prices',
    category: 'scraper-fare-filtering',
    question: "Why might an airline's own price be missing?",
    answer:
      "If the return flight uses different airports and you do not name one airline for both flights, KAYAK is searched as a multi-city trip. That can leave out prices sold by the airline itself.",
    details: [
      'When this may have happened, meta.warnings in the response contains airline_prices_may_be_missing, and Live Test Scrape shows a notice.',
      "To find one airline's own prices, name that airline for both flights, or send only that airline in includedAirlines. KAYAK is then searched as a round trip.",
      'A round-trip search covers up to 8 airports on each side, counting both flights. With more than that, KAYAK is searched as multi-city even if you name an airline.',
      'KAYAK returns only the first 50 results of a round-trip search, so some flights may not be listed.',
    ],
    keywords: ['warnings', 'airline_prices_may_be_missing', 'multi-city', 'returnOrigin', 'returnDestination', 'includedAirlines', 'airlines direct', 'missing price', 'kayak'],
    action: { label: 'View Scrape Schema', href: '/api-docs' },
  },
  {
    id: 'soldout-vs-error',
    category: 'scraper-fare-filtering',
    question: 'What is the difference between SoldOut and Error?',
    answer:
      'SoldOut means the search worked, but no flights matched. Error (502) means the search did not work, so there may still be flights.',
    details: [
      'If Google Flights shows no results but does not say there are none, OpenFareScraper reports an error instead of guessing.',
    ],
    keywords: ['soldout', 'error', '502', 'empty', '0 itineraries', 'diagnostic'],
  },

  // Guardrails & Quotas
  {
    id: 'sorry-index-cooldown',
    category: 'guardrails-quotas',
    question: 'Why did Google Flights or KAYAK stop working for a while?',
    answer:
      'The site asked for a CAPTCHA or refused a request. OpenFareScraper then stops using that site for a while, so the block does not get worse.',
    details: [
      'By default, the break is 60 minutes for Google Flights and 90 minutes for KAYAK. The other site keeps working.',
      'Three failed searches in a row also cause a 15-minute break.',
      'You can end a break early from the Dashboard, but the site may block you again.',
      'If this happens often, increase the wait times or lower the limits in Settings → Guardrails.',
    ],
    keywords: ['sorry', 'sitecaptcha', 'perimeterx', 'captcha', 'recaptcha', 'circuit breaker', 'cooldown', '429', '403', 'blocked'],
    action: { label: 'Adjust Guardrails', href: '/settings/guardrails' },
  },
  {
    id: 'chromium-recycling',
    category: 'guardrails-quotas',
    question: 'Why does the browser restart, and why do I need shm_size?',
    answer:
      'OpenFareScraper restarts its browser after every 100 searches by default, to keep memory and disk use low. Your cookies are kept.',
    details: [
      'The browser also needs shared memory. Keep shm_size: "1gb" in docker-compose.yml, or pages can crash or come back blank.',
    ],
    keywords: ['chromium', 'recycle', 'memory', 'cache', 'shm_size', 'docker', 'browser'],
    action: { label: 'Configure Browser Lifecycle', href: '/settings/guardrails' },
  },
  {
    id: 'rolling-quotas-and-pause',
    category: 'guardrails-quotas',
    question: 'How are the hourly and daily limits counted?',
    answer:
      'Each site has its own limits, counted over the last 60 minutes and the last 24 hours. They do not reset at a fixed time.',
    details: [
      'The defaults are 20 an hour and 150 a day for Google Flights, and 15 an hour and 100 a day for KAYAK.',
      'Test searches from the Dashboard count too. Requests refused with a 429 or 503 do not.',
      'Cancelled searches count only if they loaded a page, and never count as failures toward a break.',
    ],
    keywords: ['quota', 'hourly', 'daily', 'rolling', 'pause', 'limit', 'google', 'kayak'],
    action: { label: 'View Engine Telemetry', href: '/dashboard' },
  },

  // Security & Networking
  {
    id: 'webauthn-lan-ip',
    category: 'security-networking',
    question: 'Why do passkeys not work when I use an IP address?',
    answer:
      'Browsers only allow passkeys on a secure address with a name, such as https://fares.example.com. They do not work on an address like http://192.168.1.10.',
    details: [
      'Use a domain name with HTTPS, or http://localhost.',
      'Your username and password still work on an IP address.',
    ],
    keywords: ['passkey', 'webauthn', 'https', 'http', 'raw ip', 'lan', 'localhost', 'touch id'],
    action: { label: 'Manage Security & Passkeys', href: '/settings/security' },
  },
  {
    id: 'trust-proxy-env',
    category: 'security-networking',
    question: 'When should I set TRUST_PROXY=true?',
    answer:
      'Only when OpenFareScraper is behind a reverse proxy that you control, such as Nginx, Caddy, Traefik or Cloudflare Tunnel.',
    details: [
      'With a proxy, this setting lets OpenFareScraper see the real visitor and address. Sign-in limits, secure cookies and passkeys depend on it.',
      'Without a proxy, leave it off. Otherwise, visitors could fake their address and get around sign-in limits.',
    ],
    keywords: ['TRUST_PROXY', 'reverse proxy', 'nginx', 'caddy', 'traefik', 'x-forwarded-for', 'ip'],
  },
  {
    id: 'encryption-secret-backups',
    category: 'security-networking',
    question: 'What do I need to keep when I back up or move?',
    answer:
      'Keep the encryption key along with your backup. It unlocks your saved proxy details, and it is either your ENCRYPTION_SECRET or the file /app/data/.encryption_key.',
    details: [
      'Database copies (.db) keep the proxy details encrypted, so you need the same key to restore them.',
      'JSON backups contain the proxy details as plain text, so store them somewhere safe.',
    ],
    keywords: ['ENCRYPTION_SECRET', 'encryption', 'proxy', 'backup', 'sqlite', 'aes', '.encryption_key'],
    action: { label: 'Open Backup & Data', href: '/settings/data' },
  },
];