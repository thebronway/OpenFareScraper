# OpenFareScraper Roadmap

*Last updated: 2026-12-17*  
*Current Version: v0.7.2*

## Overview
Tracks planned features, improvements, and technical debt for OpenFareScraper.

### Release v0.7.3: Scraper Resilience, Fast-Failover & Engine Degradation Visibility
*Reduces failover latency during upstream homepage bounces and surfaces silent primary-engine degradation to both the Admin Console and companion API consumers.*

- **Fast-Failover & Short Soft-Cooldown on Confirmed `homepageBounce`**
  - *Problem:* When Google Flights silently bounces navigations to its homepage, `googleFlightsScraper.ts` runs up to 3 retry attempts per requested date (up to 9 attempts / ~60 seconds on a 3-day flexible window) before returning `Error` and failing back to KAYAK, and repeated bounces never trigger a brief cooldown—causing every subsequent request to absorb the same delay.
  - *Proposed Solution:*
    1. Short-circuit Google retries after a single recycled-context retry when `homepageBounce=true` so multi-date failback to KAYAK completes in ~10 seconds instead of ~60 seconds.
    2. Trip a brief automatic soft cooldown (e.g., 10–15 minutes) after consecutive `homepageBounce` or 0-itinerary `Error` responses so failback routes directly to KAYAK until recovery, with unit tests covering fast-failover and cooldown thresholds.

- **Silent Primary-Engine Degradation Telemetry & Admin Warning Banner**
  - *Problem:* Automatic Google-to-KAYAK failback preserves fare availability during a Google outage, but masks sustained primary-engine failures until an operator manually inspects `Recent Scrape Logs`.
  - *Proposed Solution:*
    1. Track consecutive `Error` / `homepageBounce` streaks per engine and expose additive `consecutiveErrors` and `degraded` fields under `engines.{google,kayak}` on `GET /api/v1/health` (and `docs/openapi.json`) so FlightSentry can alert on primary-engine drift.
    2. Render an amber primary-engine degradation notice in `SystemBanners` whenever an engine crosses the consecutive-error threshold, clearing automatically upon the next successful scrape.

### Release v0.7.4: Multi-Arch CI/CD Publishing, Dependency Tracking & Expanded Regression Coverage
*Automates multi-architecture container validation, Chromium launch smoke checks, dependency update tracking, and Docker Hub publishing while closing remaining unit test gaps ahead of structural refactoring.*

- **Automated Multi-Arch (`linux/amd64` & `linux/arm64`) Smoke-Test, Chromium Launch Check & Publish Pipeline**
  - *Problem:* There is no automated CI/CD workflow to run the test suite, verify that the production container boots cleanly and launches Playwright Chromium (`channel: 'chromium'`), or publish multi-architecture images (`linux/amd64` and `linux/arm64`) to Docker Hub; existing CI workflows reference older GitHub Actions versions; and Playwright/runtime dependencies lack automated monthly update reminders.
  - *Proposed Solution:*
    1. Add a gated multi-stage CI/CD pipeline that runs lockfile-verified tests and production builds, boots the built image for an automated `/api/health`, startup-log, and offline `channel: 'chromium'` launch smoke test (without hitting live Google/KAYAK endpoints from datacenter IPs), and publishes multi-architecture images on version tags and manual dispatch.
    2. Upgrade existing CI workflow actions to current major versions and add `.github/dependabot.yml` for monthly Playwright, npm, and Docker base-image update tracking.

- **Remaining Auth, Snapshot & UI-State Regression Tests**
  - *Problem:* While core scraper, schema, crypto, SSRF, backup JSON, and OpenAPI parity tests exist, timing-safe API key verification, SQLite-backed login lockout backoff, ref-counted modal scroll locking, and live binary SQLite snapshot creation lack dedicated automated regression tests.
  - *Proposed Solution:*
    1. Expand the Vitest suite to cover API key authentication edge cases, exponential login lockout behavior, modal scroll-lock reference counting, and live binary SQLite snapshot generation.

### Release v0.7.5: Shared Setup Wizard URL State, Centralized Server Auth & Encryption Mismatch Banner
*Eliminates duplicated server-auth and URL-validation logic, standardizes onboarding navigation onto `?wizard=<step>`, and surfaces encryption key mismatches to administrators.*

- **Shared `?wizard=<step>` Setup Wizard URL State**
  - *Problem:* OpenFareScraper drives onboarding through nested dashboard routes on the Dashboard and a local React boolean in Settings, causing inconsistent URL behavior and divergence from FlightSentry's `?wizard=<step>` pattern.
  - *Proposed Solution:*
    1. Adopt a shared client-side `?wizard=<step>` URL-state hook across both `/dashboard` and `/settings/[tab]` so the setup wizard persists across refreshes and supports browser Back/Forward without triggering server layout re-fetches.
    2. Redirect first-run dashboard visits and legacy onboarding paths to `/dashboard?wizard=<step>`, backed by unit tests for the URL-state helper.

- **Centralized Server Auth Guard, Deduplicated Helpers & Tailwind Scan Alignment**
  - *Problem:* Protected server pages duplicate raw session-cookie reads and login redirects; redirect-path sanitization and safe HTTP URL checks are duplicated across multiple modules; and Tailwind content globs scan a narrower subset of the source tree than FlightSentry.
  - *Proposed Solution:*
    1. Introduce a shared server-side session guard for all protected pages, consolidate redirect and HTTP URL validation into single-source utilities, and expand Tailwind scanning to cover the full source tree.

- **Encryption Key Mismatch Recovery Banner**
  - *Problem:* When stored outbound proxy credentials fail to decrypt (for example after a container migration with a different encryption key), the backend detects the mismatch, but the Admin Console does not surface a visible warning banner to operators.
  - *Proposed Solution:*
    1. Expose encryption key mismatch status in the admin banner telemetry payload and render an amber recovery warning banner in the Admin Console whenever a decryption mismatch is detected.

### Release v0.7.6: Spec-Driven `/api-docs` & Consolidated Domain Data-Access Layer
*Removes the hardcoded API documentation duplication and aligns database access modules with FlightSentry's standardized domain-object pattern.*

- **Spec-Driven `/api-docs` Reference**
  - *Problem:* The interactive `/api-docs` page hardcodes a duplicate endpoint catalog and uses a string-replacement hack for future example dates instead of reading from the OpenAPI 3.1 specification, causing drift whenever endpoints or fields evolve.
  - *Proposed Solution:*
    1. Derive `/api-docs` endpoint definitions, parameters, and example payloads directly from the live OpenAPI 3.1 specification builder on the server and pass them into the interactive viewer, removing the hardcoded duplicate catalog.

- **Standardized Domain Data-Access Objects**
  - *Problem:* OpenFareScraper exports loose database query functions across 10 separate files (splitting auth config, sessions, passkeys, and login attempts), whereas FlightSentry encapsulates related table queries into cohesive domain data-access objects.
  - *Proposed Solution:*
    1. Consolidate database access behind standardized domain data-access objects (settings, unified auth/sessions/passkeys/lockouts, API keys, scrape logs, and release sync) and update all API routes, services, and tests to consume them consistently.

### Release v0.7.7: Maintenance File?

### Release v0.8.X: Monolithic Breakups & Canonical Folder Reorganization
*Decomposes oversized scraper, component, type, and validation monoliths into `DESIGN_GUIDE.md` v1.9 domain folders, guarded by the Vitest suite.*

### Release v0.9.X: Paired Sister-App Field Testing & Final Pre-Launch Polish
- **End-to-End FlightSentry + OpenFareScraper Homelab Dogfooding**
  - *Problem:* Live multi-day testing of the refactored scraper alongside FlightSentry across multi-stop scrapes, proxy rotation, remote pause/cooldown failover (`429`/`503`), reverse-proxy passkeys, multi-arch (`amd64`/`arm64`) containers, and mobile viewports can surface subtle edge cases ahead of public launch.
  - *Proposed Solution:*
    1. Buffer release for paired homelab field-test remediations across `OpenFareScraper` and `FlightSentry`.
    2. Bump `OPENFARESCRAPER_MIN_VERSION` and `OPENFARESCRAPER_RECOMMENDED_VERSION` in FlightSentry's `src/utils/openFareScraperVersion.ts`, and finalize `README.md` badges, quickstart guide, and updated product screenshots.