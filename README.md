# OpenFareScraper

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Version](https://img.shields.io/badge/version-v0.7.15-green.svg)
![Docker](https://img.shields.io/docker/pulls/thebronway/openfarescraper?logo=docker)

### A self-hosted headless Chromium dual-engine (Google Flights & KAYAK) scraper microservice with a REST API. Built for [FlightSentry](https://github.com/thebronway/FlightSentry), compatible flight trackers, and custom API integrations.
Built with Next.js, Playwright, SQLite, and Docker.

Originally built to power [FlightSentry](https://github.com/thebronway/FlightSentry), **OpenFareScraper** is a standalone dual-engine REST API (`/api/v1`) for any flight tracker, fare monitor, or custom integration. It combines native **Google Flights** protobuf (`tfs`) scraping with a full **KAYAK** `/flights/poll` engine, configurable routing modes, automatic capability and cooldown failback, one-way `±3d` flexible date windows, exact round-trip pairing, per-person baggage pricing, and 2-layer codeshare deduplication.

**Website:** [flightsentry.app/openfarescraper](https://flightsentry.app/openfarescraper/)  
**Documentation:** [Getting Started](https://flightsentry.app/docs/getting-started/openfarescraper/) | [Docs](https://flightsentry.app/docs/openfarescraper/) | [API Reference](https://flightsentry.app/docs/api/openfarescraper/)  
**GitHub:** [thebronway/OpenFareScraper](https://github.com/thebronway/OpenFareScraper) | [Report a Bug or Request a Feature](https://github.com/thebronway/OpenFareScraper/issues)  
**Docker Hub:** [thebronway/openfarescraper](https://hub.docker.com/r/thebronway/openfarescraper)  
**Roadmap:** [Project Roadmap](./ROADMAP.md)  
**Changelog:** [Changelog](./CHANGELOG.md)  
**Support:** [Buy me a coffee](https://buymeacoffee.com/brianconway)

## Features
- **Dual-Engine Routing & Unified Failback:** Supports `us_ca_google_else_kayak` *(default: Google Flights on US/US-territory/Canada routes, KAYAK internationally)*, `google_only`, `kayak_only`, and `both` (sequential execution + merged deduplicated results), plus automatic Google-to-KAYAK failback when Exclude-Basic, baggage filters, or Google's circuit breaker cannot satisfy a request.
- **Native Fare, Baggage & Multi-Passenger Support:** Encodes Google Flights' `Economy (exclude Basic)` protobuf parameter (`field 25 = 1` + `tfu=EgYIABAAGAA`), supports `1–9` adult passengers, `0–1` carry-on bags, and `0–2` checked bags per person (native `cfc`/`bfc` on KAYAK; protobuf + UI stepper on Google), normalizes `price` per person (`totalPrice` also exposed), and reports any unapplied filters in `meta.degradedFilters`.
- **One-Way Flexible Windows & Exact Round-Trips:** Compares `1–7` one-way departure dates within a `±3` day span (`departureDates[]` or `departureFlexDays`) in a single KAYAK navigation or sequential Google queries, and extracts paired round-trip `returnSlice` itineraries (`returnDate`, `returnFlightNumber`, `returnLegs[]`), including returns from or to a different airport (`returnOrigin`, `returnDestination`), with a `meta.warnings` notice when KAYAK may leave out airlines' own prices.
- **KAYAK Provider Tiers & 2-Layer Deduplication:** Locks **Airlines Direct** ON while making **Major OTAs** and **All Other OTAs / Hacker Fares** opt-in. Layer 1 selects the lowest fare among enabled tiers (breaking ties `airlines > major_otas > other_otas`); Layer 2 collapses identical physical flights across codeshares/OTAs while preserving `codeshares[]`.
- **Multi-Airport & Multi-Stop Extraction:** Queries 1–8 IATA airport codes per side across all cabin classes (`economy`, `premium_economy`, `business`, `first`), extracting 1-stop to 3-stop itineraries (up to 4 legs) with layover airports, max layover minutes, and per-segment `legs[]`.
- **Live Progress & Cancelling:** Optional `Accept: application/x-ndjson` streaming on `POST /api/v1/scrape` sends queue position, each search step, waits, each finished day's results, and a 15-second heartbeat. Searches can be cancelled with `POST /api/v1/scrape/{scrapeId}/cancel` or by disconnecting; cancelled searches are logged as `Cancelled`, never count as failures, and count toward limits only if they loaded a page.
- **Backup Connections:** Up to 10 HTTP, HTTPS or SOCKS5 proxies with logins, used always or only when the direct connection is blocked. A blocked or offline connection rests and the search is retried once on the next one; `GET /api/v1/health` reports which connection each engine uses.
- **Independent Dual-Engine Guardrails:** Shared serial FIFO queue (`concurrency = 1`) with separate Google Flights vs. KAYAK jitter ranges (0ms cross-engine wait), rolling hourly/daily quotas, independent circuit breakers with per-engine cooldown resets, global pause (`HTTP 503`), and automatic Chromium profile recycling.
- **Defense-in-Depth Security:** Mandatory `scrypt` admin credentials, SQLite-backed `HttpOnly` sessions (`ofs_admin_session`), WebAuthn passkeys, AES-256-GCM encrypted outbound proxy credentials, SSRF proxy validation, SHA-256 hashed `ofs_...` API keys, Zod validation, and non-root Docker execution.
- **Admin Console & Built-In Docs:** Web UI on port `4001` featuring `/dashboard` dual-engine telemetry and live test scrapes, `/settings` (`general`, `connections`, `scrapers`, `guardrails`, `security`, `data`), `/guide`, `/help`, and an interactive `/api-docs` OpenAPI 3.1 reference.

## Data Sources
OpenFareScraper queries **Google Flights** and **KAYAK** directly via headless Chromium and exposes `/api/v1/health`, `/api/v1/scrape`, and `/api/v1/openapi.json` for [FlightSentry](https://github.com/thebronway/FlightSentry) and any REST API client.

## Author
Check out my other projects at [brian.conway.im](https://brian.conway.im/).
Find this or any of my other projects useful or helpful? [Support my work (Buy me a coffee)](https://buymeacoffee.com/brianconway).

## Acknowledgments
This project was coded with AI assistance, but fully reviewed, tested, and approved by hand. See [AIACKNOWLEDGMENT.md](AIACKNOWLEDGMENT.md) for details.

*This software is provided "as is", without warranty of any kind, express or implied.*