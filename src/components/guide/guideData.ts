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
    title: 'Connect to FlightSentry',
    summary:
      'Let FlightSentry, or your own app, search for flights through OpenFareScraper.',
    highlights: [
      {
        title: 'Create an API Key',
        detail:
          'Go to Settings → Security and create a key. Copy it right away, because it is only shown once. You can see how often each key is used.',
      },
      {
        title: 'Enter the Address',
        detail:
          'If both apps run in the same Docker Compose file, use http://openfarescraper:4001 in FlightSentry. You do not need to open port 4001 to the internet.',
      },
      {
        title: 'Let FlightSentry Handle Limits',
        detail:
          'FlightSentry checks that OpenFareScraper is ready before each search. If it is paused or has reached a limit, FlightSentry uses your next data source.',
      },
      {
        title: 'Follow Progress and Cancel',
        detail:
          'Send Accept: application/x-ndjson to get a line for each step, wait and finished day, plus a heartbeat every 15 seconds. A stage line with an attempt above 1 means Google is being loaded again. engine_started gives the usual time for each step and each pause, for progress bars. Cancel with POST /api/v1/scrape/{scrapeId}/cancel, or by disconnecting.',
      },
    ],
    proTip:
      'In your own app, ask for progress updates and time out when no line arrives for 30 seconds. Without them, wait at least 90 seconds for a response, because searches run one at a time.',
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
    title: 'Choose Where to Search',
    summary:
      'OpenFareScraper can search Google Flights, KAYAK or both.',
    highlights: [
      {
        title: 'Start With the Default',
        detail:
          'Google Flights is used for US and Canada routes, where it can leave out Basic Economy. KAYAK is used for all other routes. If Google cannot apply a filter or needs a break, OpenFareScraper switches to KAYAK.',
      },
      {
        title: 'Choose KAYAK Sellers',
        detail:
          'Fares sold directly by airlines are always included. You can also include major travel sites, and smaller sites and Hacker Fares, in Settings → Scrapers.',
      },
      {
        title: 'Get Each Flight Once',
        detail:
          'The same flight can have several sellers and flight numbers. OpenFareScraper returns it once with the lowest price, and lists the other flight numbers in codeshares[].',
      },
    ],
    proTip:
      'To check a result yourself, run a Live Test Scrape on the Dashboard, then select "Verify on Google Flights" or "Verify on KAYAK".',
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
    title: 'Search Dates, Airports and Bags',
    summary:
      'One request can cover a round trip, several dates, several airports, and bags.',
    highlights: [
      {
        title: 'Choose Your Dates',
        detail:
          'For a round trip, send departureDate and returnDate. If you return from or to a different airport, add returnOrigin or returnDestination. For a one-way trip, you can compare up to 7 dates, as far as 3 days either side of your date.',
      },
      {
        title: 'Return from a Different Airport',
        detail:
          "KAYAK can leave out airlines' own prices on these trips. When that may have happened, meta.warnings contains airline_prices_may_be_missing. To find one airline's own prices, name that airline for both flights. With a bag or one named airline, some matching trips can be missing instead, and meta.warnings contains matching_trips_may_be_missing.",
      },
      {
        title: 'Add Travelers and Bags',
        detail:
          'Search for 1 to 9 adults, each with up to 1 carry-on and 2 checked bags. The price field is always per person, and totalPrice covers the group.',
      },
      {
        title: 'Include Connections',
        detail:
          'Results can have up to 3 stops, with details for each leg. You can also search for an exact connection by its flight numbers.',
      },
    ],
    proTip:
      'If a route returns something odd, turn on "Include Raw Payload" in Live Test Scrape to see what the site sent back.',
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
    title: 'Avoid Getting Blocked',
    summary:
      'OpenFareScraper searches slowly and within limits, so Google and KAYAK are less likely to block you.',
    highlights: [
      {
        title: 'Separate Limits for Each Site',
        detail:
          'Google Flights and KAYAK have their own hourly and daily limits. If one blocks you, OpenFareScraper stops using it for a while and the other keeps working.',
      },
      {
        title: 'Pauses Between Searches',
        detail:
          'OpenFareScraper waits a random time between searches on the same site. Switching from one site to the other needs no wait.',
      },
      {
        title: 'One Search at a Time',
        detail:
          'Searches share one browser and run in order. The browser restarts regularly to keep memory and disk use low.',
      },
      {
        title: 'Cancelled Searches',
        detail:
          'A cancelled search stops after the page it is loading, never counts as a failure, and counts toward the limits only if it loaded a page.',
      },
    ],
    proTip:
      'If one site blocks you often, increase its wait times and lower its hourly limit in Settings → Guardrails.',
    actions: [
      { label: 'Configure Guardrails', href: '/settings/guardrails' },
      { label: 'Guardrails & Quotas FAQs', href: '/help#guardrails-quotas' },
    ],
  },
  {
    id: 'connections',
    jumpLabel: 'Connections',
    badge: 'NETWORK',
    accent: 'emerald',
    title: 'Use Backup Connections',
    summary:
      'Search through this server\'s own connection, through proxies, or both, and switch to the next one when a site blocks you.',
    highlights: [
      {
        title: 'Choose a Mode',
        detail:
          'Use a proxy only when blocked: searches use Direct, this server\'s own connection, and proxies are backups. Always use a proxy: searches never use Direct, so if no proxy is turned on, searches stop.',
      },
      {
        title: 'What Counts as Blocked',
        detail:
          'Checked separately for each site. Google Flights: HTTP 429 or 403, its "unusual traffic" (/sorry/) page, being stuck on the cookie consent page, or an "unusual traffic" message or reCAPTCHA with no flights. KAYAK: HTTP 429 or 403, a captcha or security check page, or a human-verification challenge with no flights.',
      },
      {
        title: 'What Counts as Offline',
        detail:
          'For both sites at once: the proxy refuses the connection, does not answer in time, rejects the username or password, or its hostname cannot be found. For Direct, this server has no internet connection.',
      },
      {
        title: 'How Switching Works',
        detail:
          'A blocked connection rests for that site only, for the cooldown set in Guardrails (60 minutes for Google Flights and 90 for KAYAK by default). An offline connection rests for every site for 5 minutes. The search is retried once on the next connection in the list, so a search tries at most two. When the rest ends, searches go back to the earlier connection.',
      },
      {
        title: 'When Every Connection Is Resting',
        detail:
          'That site is in cooldown. For Google Flights, the fallback to KAYAK in Settings → Scrapers still applies. Otherwise the search is refused with the time it can be tried again.',
      },
      {
        title: 'What Does Not Cause a Switch',
        detail:
          'Your own hourly and daily limits, because they count searches on all connections together. Sold-out routes or no flights. Page errors that are not blocks, such as a page that fails to load; three in a row still pause that site for 15 minutes.',
      },
    ],
    proTip:
      'The retry on the next connection counts toward the hourly and daily limits like any other search. A blocked attempt does not count. Use Test on each proxy to check it works and to see the public IP address the sites will see.',
    actions: [
      { label: 'Open Connections', href: '/settings/connections' },
      { label: 'Connections FAQs', href: '/help#connections' },
    ],
  },
  {
    id: 'proxies-docker-shm',
    jumpLabel: 'Proxies & Docker',
    badge: 'INFRASTRUCTURE',
    accent: 'purple',
    title: 'Run It Reliably in Docker',
    summary:
      'Give the browser enough memory, keep backups, and use a proxy if you need one.',
    highlights: [
      {
        title: 'Keep shm_size at 1gb',
        detail:
          'The browser needs shared memory. Without shm_size: "1gb" in docker-compose.yml, pages can crash or come back blank.',
      },
      {
        title: 'Use a Proxy If Needed',
        detail:
          'You can send searches through HTTP, HTTPS or SOCKS5 proxies in Settings → Connections. Proxy logins are encrypted.',
      },
      {
        title: 'Back Up Before You Move',
        detail:
          'In Settings → Backup & Data, export your settings as JSON or save a full copy of the database.',
      },
    ],
    proTip:
      'Saved proxy details are locked with a key in your data folder, so move the whole folder. If you set ENCRYPTION_SECRET, keep it the same, or you will have to enter the proxy again.',
    actions: [
      { label: 'Connections', href: '/settings/connections' },
      { label: 'Backup & Data', href: '/settings/data' },
      { label: 'Security & Networking FAQs', href: '/help#security-networking' },
    ],
  },
];