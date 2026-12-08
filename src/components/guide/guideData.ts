export type GuideAccent = 'sky' | 'emerald' | 'amber' | 'purple';

export interface GuideHighlight {
  title: string;
  detail: string;
}

export interface GuideAction {
  label: string;
  href: string;
  external?: boolean;
}

export interface WorkflowSection {
  id: string;
  jumpLabel: string;
  badge: string;
  accent: GuideAccent;
  title: string;
  summary: string;
  highlights: GuideHighlight[];
  proTip: string;
  actions: GuideAction[];
}

export const GUIDE_SECTIONS: WorkflowSection[] = [
  {
    id: 'flightsentry-integration',
    jumpLabel: 'FlightSentry',
    badge: 'INTEGRATION',
    accent: 'sky',
    title: 'Connecting OpenFareScraper to FlightSentry',
    summary:
      'Pair OpenFareScraper with FlightSentry or any custom REST consumer using SHA-256 hashed ofs_... API keys and health-aware failover.',
    highlights: [
      {
        title: 'Mint a Scoped API Key',
        detail:
          'Generate an ofs_... key under Settings → Security. OpenFareScraper stores only a SHA-256 hash and tracks rolling 1h, 24h, and lifetime usage per key.',
      },
      {
        title: 'Docker Network Base URL',
        detail:
          'When both containers share a Docker Compose network, point FlightSentry to http://openfarescraper:4001 for zero-hop local traffic without exposing port 4001 publicly.',
      },
      {
        title: 'Health-Aware Failover',
        detail:
          'FlightSentry polls GET /api/v1/health before scraping. When OpenFareScraper reports paused, cooldown, or rate_limited, traffic fails over cleanly to your next provider.',
      },
    ],
    proTip:
      'Set HTTP client read timeouts to at least 90 seconds on custom consumers so queued serial FIFO scrapes have plenty of headroom to finish.',
    actions: [
      { label: 'Manage API Keys', href: '/settings/security' },
      { label: 'API Reference', href: '/api-docs' },
      { label: 'Integration FAQs', href: '/help#flightsentry-integration' },
    ],
  },
  {
    id: 'protobuf-fare-filtering',
    jumpLabel: 'Fare Filtering',
    badge: 'PROTOBUF ENGINE',
    accent: 'emerald',
    title: 'How Standard vs. Basic Economy Protobuf Filtering Works',
    summary:
      'Unlike basic scrapers that only read headline prices, OpenFareScraper encodes Google Flights native protobuf (tfs) parameters to accurately exclude Basic Economy fares.',
    highlights: [
      {
        title: 'Native Exclude-Basic Encoding',
        detail:
          'For Economy Standard requests, OpenFareScraper sets protobuf field 25 = 1 alongside tfu=EgYIABAAGAA so carriers with free carry-on bags (AA, DL, AS, B6, WN) still filter out Basic fares.',
      },
      {
        title: 'Shopping Token Inspection',
        detail:
          'Intercepted GetShoppingResults XHR payloads are decoded and inspected to reject pre-filter responses and wait for verified post-filter results.',
      },
      {
        title: 'Intercontinental Fallback',
        detail:
          'Google Flights enforces Basic Economy exclusion across the US, US territories, and Canada. On outside intercontinental routes that return 0 filtered results, the engine automatically retries unfiltered Economy.',
      },
    ],
    proTip:
      'Use the "Verify on Google Flights" button in the Dashboard Live Test Scrape card to open the exact generated tfs/tfu URL in your browser and visually compare fares.',
    actions: [
      { label: 'Run Live Test Scrape', href: '/dashboard' },
      { label: 'Scraper & Filtering FAQs', href: '/help#scraper-fare-filtering' },
    ],
  },
  {
    id: 'multi-airport-multi-stop',
    jumpLabel: 'Routes & Stops',
    badge: 'EXTRACTION',
    accent: 'sky',
    title: 'Multi-Airport & Multi-Stop Scraping',
    summary:
      'Query entire metro areas in a single browser navigation and extract complete multi-leg itineraries with layover metadata.',
    highlights: [
      {
        title: '1–8 Airport IATA Arrays',
        detail:
          'Pass single 3-letter IATA codes or arrays of up to 8 unique origin/destination airports (e.g., ["DCA", "IAD", "BWI"]) in one request—consuming only 1 quota unit.',
      },
      {
        title: 'Automatic "Other Flights" Expansion',
        detail:
          'Whenever maxStops !== 0, Chromium scrolls and expands "View more flights" across all cabins so 1-stop, 2-stop, and 3-stop (up to 4 legs) itineraries are captured.',
      },
      {
        title: 'Exact Leg & Codeshare Matching',
        detail:
          'Pass legs[] with operating airline and optional bookingAirline codeshares, or comma-separated flightNumber values, to match specific multi-segment itineraries.',
      },
    ],
    proTip:
      'Enable "Include Raw Payload (50 KB)" in Live Test Scrape when debugging unusual routes to inspect the truncated ds:1 / GetShoppingResults response inline.',
    actions: [
      { label: 'OpenAPI Schema Reference', href: '/api-docs' },
      { label: 'Scraper & Filtering FAQs', href: '/help#scraper-fare-filtering' },
    ],
  },
  {
    id: 'guardrails-pacing',
    jumpLabel: 'Guardrails',
    badge: 'ANTI-BOT',
    accent: 'amber',
    title: 'Tuning Anti-Bot Guardrails & Pacing',
    summary:
      'Protect your egress IP from Google throttling with serial FIFO execution, randomized jitter delays, rolling caps, and automatic circuit-breaker cooldowns.',
    highlights: [
      {
        title: 'Serial FIFO Queue & Jitter',
        detail:
          'Scrapes run strictly one at a time (concurrency = 1) with a randomized pause between Min Jitter and Max Jitter to avoid fixed-interval bot fingerprinting.',
      },
      {
        title: 'Rolling 1h & 24h Caps',
        detail:
          'Hard sliding-window limits return HTTP 429 immediately before launching Chromium. Global Pause halts all traffic with HTTP 503 without consuming quota.',
      },
      {
        title: 'Circuit Breaker & Browser Recycling',
        detail:
          'HTTP 429/403, /sorry/index, or reCAPTCHA responses trip an automatic cooldown. Chromium recycles its persistent profile every N scrapes while pruning disk caches over 250 MB.',
      },
    ],
    proTip:
      'If you see frequent cooldowns on a home IP, raise Min/Max Jitter (e.g., 6000–12000 ms) and lower the hourly cap before resetting the circuit breaker from the Dashboard.',
    actions: [
      { label: 'Configure Guardrails', href: '/settings/guardrails' },
      { label: 'Guardrails & Quotas FAQs', href: '/help#guardrails-quotas' },
    ],
  },
  {
    id: 'proxies-docker-shm',
    jumpLabel: 'Proxies & Docker',
    badge: 'INFRASTRUCTURE',
    accent: 'purple',
    title: 'Outbound Proxies & Docker shm_size Best Practices',
    summary:
      'Keep headless Chromium stable in long-running containers and route traffic through an encrypted outbound proxy when needed.',
    highlights: [
      {
        title: 'Encrypted Outbound Proxy',
        detail:
          'Configure an HTTP, HTTPS, or SOCKS5 proxy in Settings → General. Credentials are encrypted at rest with AES-256-GCM, and SSRF validation blocks loopback/metadata targets.',
      },
      {
        title: 'Docker shm_size: "1gb"',
        detail:
          'Chromium relies heavily on /dev/shm. Always keep shm_size: "1gb" in docker-compose.yml to prevent tab crashes and blank renders during multi-stop expansions.',
      },
      {
        title: 'Portable Backups & Keys',
        detail:
          'Use Settings → Backup & Data for schema-tolerant JSON exports (preserving API key hashes) or live VACUUM INTO SQLite snapshots before container migrations.',
      },
    ],
    proTip:
      'Set ENCRYPTION_SECRET in your container environment if you want deterministic AES-256-GCM decryption across container recreations without relying on /app/data/.encryption_key.',
    actions: [
      { label: 'General & Proxy Settings', href: '/settings/general' },
      { label: 'Backup & Data', href: '/settings/data' },
      { label: 'Security & Networking FAQs', href: '/help#security-networking' },
    ],
  },
];