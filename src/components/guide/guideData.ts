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
    jumpLabel: 'Dual-Engine & Tiers',
    badge: 'DUAL ENGINE',
    accent: 'emerald',
    title: 'Dual-Engine Routing, Failback & KAYAK Booking Providers',
    summary:
      'OpenFareScraper pairs Google Flights native protobuf (tfs) scraping with a full KAYAK engine, automatic capability/cooldown failback, and 2-layer deduplication.',
    highlights: [
      {
        title: 'Smart Routing & Capability Failback',
        detail:
          'Default mode (us_ca_google_else_kayak) uses Google Flights on US/US-territory/Canada routes with native Exclude-Basic support and routes international searches to KAYAK. Unified failback automatically switches to KAYAK if Google cannot apply bags/Exclude-Basic or enters cooldown.',
      },
      {
        title: 'KAYAK Provider Tiers',
        detail:
          'Airlines Direct is always ON (locked true), while Major OTAs and Other OTAs / Hacker Fares are opt-in toggles under Settings → Scrapers.',
      },
      {
        title: '2-Layer Deduplication',
        detail:
          'Layer 1 picks the lowest price among enabled tiers (breaking ties airlines > major_otas > other_otas). Layer 2 collapses identical physical flights across codeshares/OTAs while preserving codeshares[].',
      },
    ],
    proTip:
      'Use both "Verify on Google Flights" and "Verify on KAYAK" in the Dashboard Live Test Scrape card to open the exact generated search URLs in your browser.',
    actions: [
      { label: 'Configure Scrapers', href: '/settings/scrapers' },
      { label: 'Run Live Test Scrape', href: '/dashboard' },
      { label: 'Scraper & Filtering FAQs', href: '/help#scraper-fare-filtering' },
    ],
  },
  {
    id: 'multi-airport-multi-stop',
    jumpLabel: 'Routes, Dates & Bags',
    badge: 'EXTRACTION',
    accent: 'sky',
    title: 'One-Way & Round-Trip, Multi-Airport, Multi-Date & Baggage',
    summary:
      'Run one-way or round-trip searches, compare multiple departure dates, query 1–8 airports per side, apply per-person bag filters, and extract paired multi-leg itineraries.',
    highlights: [
      {
        title: 'Exact Round-Trips & One-Way ±3d Windows',
        detail:
          'Pass exact departureDate + returnDate for paired round-trip extraction, or compare up to ±3 days (7-calendar-day window via departureFlexDays or departureDates[]) on one-way searches in a single KAYAK navigation.',
      },
      {
        title: 'Passengers, Bags & Per-Person Pricing',
        detail:
          'Supports 1–9 adults, 0–1 carry-on bags, and 0–2 checked bags per person. Returned price is always normalized per person, with totalPrice (perPerson × passengers) also exposed.',
      },
      {
        title: 'Multi-Stop & Codeshare Matching',
        detail:
          'Expands "View more flights" on Google and parses full KAYAK leg/segment graphs for 1-stop to 3-stop itineraries, matching legs[], bookingAirline, and collapsed codeshares[].',
      },
    ],
    proTip:
      'Enable "Include Raw Payload (50 KB)" in Live Test Scrape when debugging unusual routes to inspect the truncated Google or KAYAK upstream payload inline.',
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
    title: 'Independent Dual-Engine Guardrails & Pacing Telemetry',
    summary:
      'Google Flights and KAYAK enforce separate jitter ranges, rolling 1h/24h caps, and independent circuit breakers inside the shared serial FIFO queue.',
    highlights: [
      {
        title: 'Independent Quotas & Cooldowns',
        detail:
          'A Google 429 or /sorry/index cooldown never blocks KAYAK, and a KAYAK anti-bot challenge never blocks Google. Each engine can be reset individually from the Dashboard.',
      },
      {
        title: 'Per-Engine Jitter & Pacing Telemetry',
        detail:
          'Jitter applies strictly per upstream host (Google → Google and KAYAK → KAYAK); cross-engine transitions (Google ↔ KAYAK) wait 0ms. GET /api/v1/health and POST /api/v1/scrape expose pacing and meta.jitterMs.',
      },
      {
        title: 'Shared Chromium Lifecycle',
        detail:
          'Both engines share the serial FIFO worker (concurrency = 1) and recycle the persistent Chromium profile every N scrapes while pruning disk caches over 250 MB.',
      },
    ],
    proTip:
      'If one engine hits frequent cooldowns on a home IP, raise its Min/Max Jitter and lower its hourly cap under Settings → Guardrails while leaving the other engine untouched.',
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