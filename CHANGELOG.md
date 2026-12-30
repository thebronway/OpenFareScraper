# OpenFareScraper Changelog

*Last updated: 2026-12-30*  
*Current Version: v0.7.17*

## Changelog

### Release v0.7.17
- Fixed KAYAK ignoring bags on trips with different return airports. When a carry-on or checked bag is requested, KAYAK is now searched as a round trip covering the airports of both flights, and only trips using the requested airports are kept. Before, these trips were searched as multi-city, which returned prices without the bag, unless one airline was named for both flights (`kayakReturnRoute.ts`).
- Added `matching_trips_may_be_missing` to `meta.warnings` for these round-trip searches, including those that name one airline without a bag. KAYAK returns a limited list that mixes every airport combination, so matching trips can be missing, and finding none does not mean the trip is sold out. Live Test Scrape shows it as **Some Matching Trips May Be Missing**.
- Trips with more than 8 airports on one side are still searched as multi-city, and now always report requested bags as not applied in `meta.degradedFilters` (`kayakScraper.ts`).
- Documented the new warning in the OpenAPI spec, API reference and Guide, and added a Help & FAQ answer on missing trips. Replaced "only the first 50 results" with "a limited list", because KAYAK can return more than 50.
- Extended unit tests in `tests/ReturnAirports.test.ts`, `tests/KayakPriceWarning.test.ts` and `tests/TestScrapeWarnings.test.ts`.

### Release v0.7.16
- Fixed Google Flights refusing to load its full list on about 1 in 3 page loads. Search pages now ask Google for the full list when they load (`tfu=EgYIABABGAA`), so **View more flights** does not need to be clicked. Google was refusing the request that click sends. The click is still used if the button appears (`googleUrlBuilder.ts`).
- Searches that allow Basic Economy now ask for the full list too. Before, `tfu` was sent only when excluding Basic Economy.
- The **Google Flights** link in Live Test Scrape opens the full list.
- The Search Trace shows **more flights: not needed (Google showed its full list)** when no button appeared.
- Updated the Help & FAQ answer on Google searches with few flights.
- Added unit tests in `tests/GoogleUrlAndBags.test.ts` and `tests/GoogleScrapeTrace.test.ts`, and updated `tests/BaselineParity.test.ts` and `tests/LiveTestScrapeHelpers.test.ts`.

### Release v0.7.15
- Fixed Google Flights searches that change airports during a connection being dropped, which left 279 to 299 of Google's 300 flights on large lists. A connection may now leave from a different airport than the one it landed at, as long as the next leg departs after the previous one lands (`itineraryValidator.ts`).
- Added `airportChanges` to flights and return flights, listing each connection that changes airports, such as `[{ "arrive": "LGA", "depart": "EWR" }]`. Only present when a connection changes airports. Live Test Scrape shows these as **Change airports: LGA → EWR** (`airportChanges.ts`).
- Google Flights searches are now retried when Google sends an error and clears the result list before **View more flights** can be clicked. Before, the search returned the first results as a normal success. When every page load fails this way, the search returns `google_results_incomplete`. Nonstop-only searches are not retried for this.
- Each wait for Google's responses during a page load now stops after 8 seconds, so one slow response can no longer use up a day's 45-second retry budget.
- Google pages now load images and fonts, as a normal browser does. Video and audio are still blocked.
- The Search Trace now shows, for each page load, how many flights were read from Google, how many were kept, and why the others were left out, with up to 3 examples of each reason, including price and legs. Each Google data request is listed with when it was sent and answered, its result, whether the page or the **View more flights** click sent it, whether it carried Google's browser-check header, and its size. Header values are never stored. It also shows how many result cards have no price. Traces stored by earlier versions still display (`googleParseStats.ts`, `googleShoppingRequests.ts`).
- Documented `airportChanges` in the OpenAPI spec, API reference and Help & FAQ.
- Added unit tests in `tests/AirportChanges.test.ts`, `tests/GoogleParseStats.test.ts` and `tests/GoogleShoppingRequests.test.ts`, and extended `tests/GoogleRetryPolicy.test.ts` and `tests/GoogleScrapeTrace.test.ts`.

### Release v0.7.14
- Fixed Google Flights searches sometimes returning only the first 10 to 30 flights. When Google rejects the **View more flights** request (an internal error from Google), the page is now loaded again in the same browser after a pause of about 3, then 8, then 15 seconds, instead of restarting the browser. Each day searched has a 45-second budget and up to 4 page loads (`googleRetryPolicy.ts`).
- The page load with the most flights is kept, instead of the last one. A **View more flights** click that sends no request and shows no new results now counts as a failure.
- When Google still will not load its full list, the search succeeds with `google_results_incomplete` in `meta.warnings`, and the log entry notes which dates have only the first results.
- Added a search trace to each Google scrape log entry: connection, browser state, timings, flight counts at each stage, the **View more flights** result, Google errors and retry reasons. Shown as **Search Trace** in the log detail window and read with `GET /api/admin/logs/{id}/diagnostics`. Log lists leave the trace out. Added a `diagnostics` column to `scrape_logs`, which the startup migration adds; it is not included in backups (`googleScrapeTrace.ts`).
- Added a `stage` progress update (`loading_results`, `loading_more_flights`, `loading_return_flights`) with the page load number, and `expectedMs`, `expectedStepMs` and `expectedWaitMs` to `engine_started`. A step's usual time is the median of the last 20 successful single-date searches on that engine, or a default until there have been 3 (`expectedDuration.ts`).
- Added `typicalSearchMs` to `GET /api/v1/health`: the usual one-way and round-trip single-date search time for each engine, or null until there have been 3.
- Live Test Scrape now shows a separate toast card for each pause and each search, each with its own bar. A pause bar fills over the exact pause; a search bar fills over the usual search time. Dates are shown on their own line, as in "Tue, Jan 19, 2027". The red ✕ cancels a running search and closes the toast after it ends.
- Documented the new warning, progress fields and `typicalSearchMs` in the OpenAPI spec, API reference, Guide, and Help & FAQ.
- Added unit tests in `tests/GoogleScrapeTrace.test.ts`, `tests/GoogleRetryPolicy.test.ts` and `tests/SearchProgressEstimate.test.ts`.

### Release v0.7.13
- Fixed proxy logins. Chromium now connects through a forwarder inside the container that signs in to HTTP, HTTPS and SOCKS5 proxies on its behalf (`proxyForwarder.ts`, using `proxy-chain`). Proxy errors are shown as fixed messages that never include the proxy's address (`proxyFailures.ts`).
- Added a **Test** button for each connection, which shows whether it works and the public IP address it uses (`POST /api/admin/connections/test`).
- Replaced the single proxy with a list of up to 10 proxies in a new **Settings → Connections** tab, with a fixed **Direct** row. Proxies can be added, renamed, reordered, turned off and deleted.
- Added two modes: **Use a proxy only when blocked** (Direct first, proxies as backups) and **Always use a proxy** (never falls back to Direct). Always use a proxy needs at least one proxy turned on.
- When a site blocks a connection, that connection rests for that site for the cooldown set in Guardrails, and the search is retried once on the next connection. A connection that is unreachable and fails a connection test rests for 5 minutes. Ordinary page errors do not cause a switch. Searches return to the first connection when its rest ends (`connectionFailover.ts`, `connectionRests.ts`).
- When every connection is resting for Google Flights, searches fall back to KAYAK as before. Blocked attempts still do not count toward the hourly and daily limits.
- Each connection uses its own browser profile. Deleting a proxy removes its profile and rests.
- Added `connections` to `GET /api/v1/health`: the connection each engine uses next, whether it is a backup and why, and each connection's rests. An engine with every connection resting reports `cooldown`; Always use a proxy with no usable proxy reports `paused`.
- Added `meta.connections` to scrape responses, the `connection` field on `engine_started` progress updates, and a `connection_switch` update.
- The dashboard shows the connection in use, and Recent Scrape Logs has a Connection column. Added a `connectionName` column to `scrape_logs` and a `connection_cooldowns` table. The startup migration moves a saved proxy into the list as **Proxy 1** with **Always use a proxy** on, and backups include the list. Older backups with a single proxy still import.
- Added a Connections step to the setup wizard, and a Connections section to the Guide and Help & FAQ.
- Fixed Settings and the dashboard sometimes showing old values after navigating back to them until the page was refreshed (`next.config.js`, `latestSettings.ts`).
- Added unit tests in `tests/ConnectionTest.test.ts`, `tests/Connections.test.ts`, `tests/ConnectionFailover.test.ts`, `tests/ConnectionStatus.test.ts` and `tests/StaleSettingsRefresh.test.ts`.

### Release v0.7.12
- Added optional progress updates to `POST /api/v1/scrape`. With `Accept: application/x-ndjson`, the reply is one JSON line per update: `accepted` (with `scrapeId`), `queued`, `engine_started`, `step`, `waiting`, `step_result`, `engine_switch`, a `heartbeat` every 15 seconds, and `result` or `error`. Requests without the header work as before, and searches refused before queueing still get the plain 429 or 503 reply (`respondToScrape.ts`).
- `step_result` carries each finished step's matching itineraries, so a later failure does not lose them. Google reports one step per day; KAYAK reports one per page load, which covers several days (`scrapeProgress.ts`).
- Added `POST /api/v1/scrape/{scrapeId}/cancel`. An API key can only cancel its own searches. A waiting search is removed from the queue straight away; a running one stops at the next safe point, never mid-page-load, and skips its remaining days and any KAYAK failback (`scrapeRegistry.ts`, `scrapeAbort.ts`, `queueManager.ts`).
- Searches are also cancelled when the app disconnects, for both streamed and plain replies.
- Added the `Cancelled` status (HTTP 499 in logs and results). Cancelled searches do not count as failures or toward the 3-error cooldown, and count toward rolling limits only if they loaded a page (`logCounting.ts`).
- Added a `pageLoads` column to `scrape_logs`, included in backups. The startup migration adds it and the `Cancelled` status; existing rows keep an empty page-load count.
- Streamed replies send `X-Accel-Buffering: no` and `Cache-Control: no-transform` so reverse proxies and compression do not hold updates back.
- Live Test Scrape now shows live progress with a progress bar, a **Cancel** button, and the itineraries from finished steps when a search stops early. The log detail window shows page loads.
- Documented progress updates, cancelling and the `Cancelled` status in the OpenAPI spec, API reference, Guide, and Help & FAQ.
- Added unit tests in `tests/ScrapeCancellation.test.ts`, `tests/ScrapeProgress.test.ts`, `tests/ScrapeStream.test.ts` and `tests/LiveScrapeProgress.test.ts`.

### Release v0.7.11
- Fixed the page behind the setup wizard flashing. `ModalShell.tsx` now uses a solid backdrop instead of a blurred one, locks scrolling before the window first appears, and shows the backdrop on the first page load when the wizard is opened by its address.
- The wizard now reads `?wizard=` on the first render (`useWizardUrlState.ts`), so the dashboard no longer appears before it opens.
- While the wizard is open, the dashboard and Settings keep the settings they had when it opened, and the Navbar and banner refreshes wait (`useHeldWhileOpen.ts`, `heldEvents.ts`). The page updates once when the wizard closes.
- Fixed the page shifting sideways when a window opens. `modalState.ts` no longer adds scrollbar padding when `scrollbar-gutter: stable` is set.
- Removed the blur from toasts and tooltips.
- All dates and times now use the instance's configured timezone and the 12/24-hour setting, so the server and browser show the same text (`formatDateTime.ts`, `DateTimeProvider.tsx`). The Security and Data cards now follow the 12/24-hour setting.
- Added unit tests in `tests/ModalFlashPrevention.test.ts`.

### Release v0.7.10
- Added `meta.warnings` to `POST /api/v1/scrape` responses. It contains `airline_prices_may_be_missing` when KAYAK searches a trip with different return airports as multi-city, which can leave out prices sold by the airline itself, and is otherwise empty. Searches and the number of KAYAK page loads are unchanged.
- The warning and the KAYAK address use the same check (`isKayakMultiCitySearch()` in `kayakReturnRoute.ts`). Failback results keep the warning. Merged Google and KAYAK results include it when KAYAK contributed flights or neither engine found any.
- Added a notice to Live Test Scrape results when the warning is returned (`TestScrapeResults.tsx`).
- Documented the warning, naming one airline for both flights, the 8-airport limit, and KAYAK's limit of 50 round-trip results in the Guide, Help & FAQ, and API reference.
- Added unit tests in `tests/KayakPriceWarning.test.ts` and `tests/TestScrapeWarnings.test.ts`, and set the JSX mode in `vitest.config.ts` so tests can render components.

### Release v0.7.9
- Added optional `returnOrigin` and `returnDestination` to `POST /api/v1/scrape` for round trips that return from or to a different airport (for example `LHR → FLR`, then `FLR → LCY`). Each accepts 1–8 airports and requires `returnDate`. Requests without them work as before.
- Google Flights searches these trips as multi-city (`googleUrlBuilder.ts`). KAYAK searches them as a combined round trip when the same single airline is named for both flights, and as multi-city otherwise (`kayakReturnRoute.ts`, `kayakUrlBuilder.ts`). Multi-city results can leave out prices sold by the airline itself.
- Added **Return From** and **Return To** to Live Test Scrape (`ReturnAirportFields.tsx`). **Load into Test Scrape** restores them from the log.
- Fixed daily limits above 500 never being reached. `src/db/logs.ts` now keeps every counted search from the last 24 hours, and limits only refused requests and older entries to 500 each.
- Added return airport, trip type, and KAYAK airline options to the live probes in `scripts/probes/`.
- Added unit tests in `tests/ReturnAirports.test.ts`, `tests/LogRetention.test.ts`, and `tests/LiveTestScrapeHelpers.test.ts`.

### Release v0.7.8
- Added a development instance that runs beside production with its own container, image, port (`4011`), database, API keys, and Chromium profile in `data-dev/` (`docker-compose.dev.yml`). `./scripts/build-dev.sh` tests, rebuilds, and health-checks it without touching production.
- Added development instance instructions to `MAINTENANCE.md`.

### Release v0.7.7
- Fixed `docs/openapi.json`, which was published in v0.7.6 with merge conflict markers. `.github/workflows/export-openapi.yml` now checks that the committed file is current instead of committing to `main`, and `.github/workflows/docker-publish.yml` runs the same check before publishing.
- Rewrote the Guide and Help & FAQ text in plain language (`guideData.ts`, `faqData.ts`), and documented the 15-minute break after three failed searches and the `503` returned after a failed database update.
- Added links to the OpenFareScraper pages on `flightsentry.app` in `README.md`, the footer, **Settings → General**, `/guide`, `/help`, and `/api-docs`, set in `src/utils/docsLinks.ts` (with unit tests in `tests/DocsLinks.test.ts`). The footer website link replaces the developer's website link.
- Added an **API Docs** link to the header on screens 1024px and wider.
- Updated `src/components/Navbar.tsx` to show `OFS` instead of a truncated name on narrow screens, match the status indicator to the size of the header buttons, and adjust when text labels appear.
- Removed a dead link to the v0.6.x API cheatsheet from `README.md`.

### Release v0.7.6
- Added `src/components/apiDocs/specToEndpoints.ts` and updated `src/app/api-docs/page.tsx`, `ApiReferenceViewer.tsx`, `EndpointTryConsole.tsx`, and `src/utils/openapi.ts` to derive `/api-docs` endpoints, fields, and dynamic example payloads directly from `buildOpenApiSpec()` on the server, removing the hardcoded duplicate catalog and `__FUTURE_DATE__` hack (with unit tests in `tests/ApiDocsSpec.test.ts`).
- Consolidated database access into standardized domain data-access objects (`authDb` in `src/db/auth.ts`, `settingsDb`, `apiKeysDb`, `logsDb`, `releaseSyncDb`), updated all API routes, pages, scrapers, services, utilities, and tests to consume them, and removed the split `authConfig.ts`, `sessions.ts`, `passkeys.ts`, and `loginAttempts.ts` files.

### Release v0.7.5
- Added `src/hooks/useWizardUrlState.ts` (`parseWizardStepFromSearch`, `buildWizardUrl`, `useWizardUrlState`) and wired `?wizard=<step>` client-side URL state across `DashboardClient.tsx` and `SettingsForm.tsx`, redirecting first-run `/dashboard` visits and legacy `/dashboard/onboarding` routes to `/dashboard?wizard=<step>` (with unit tests in `tests/WizardUrlState.test.ts`).
- Added `src/services/auth/serverSession.ts` (`getServerAdminSession`, `requireServerAuth`) across all protected server pages and layouts, consolidated `isSafeHttpUrl()` into `src/utils/url.ts`, removed the duplicate `sanitizeRedirectPath()` from `src/utils/auth.ts`, expanded `tailwind.config.js` content scanning to `./src/**/*.{js,ts,jsx,tsx,mdx}`, and added `tests/UrlAndRedirectHelpers.test.ts`.
- Exposed `encryptionKeyMismatch` in `UpdateBannerStatus` (`src/types/updates.ts`, `src/utils/updateChecker.ts`), cleared the mismatch flag on proxy recovery in `src/db/settings.ts` and `OutboundProxyCard.tsx`, and rendered an amber recovery warning banner in `src/components/SystemBanners.tsx` (with regression tests in `tests/ApiV1AndHealth.test.ts`).

### Release v0.7.4
- Added `.github/workflows/docker-publish.yml` with gated `test` (Node.js 22, `npm ci`, typecheck, Vitest, standalone build), `smoke-test` (`GET /api/health`, startup logs, and offline Playwright `channel: 'chromium'` launch), and `publish` (`linux/amd64` and `linux/arm64` push to `thebronway/openfarescraper` on `v*.*.*` tags and `workflow_dispatch`).
- Upgraded `.github/workflows/export-openapi.yml` to `actions/checkout@v6` and `actions/setup-node@v6` with `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`, and added `.github/dependabot.yml` for monthly `npm`, `docker`, and `github-actions` update tracking.
- Added Vitest regression suites in `tests/AuthAndLockout.test.ts` (timing-safe API key verification and SQLite exponential login lockout backoff) and `tests/ModalStateAndSnapshot.test.ts` (ref-counted modal scroll locking and live binary SQLite snapshot creation/download).

### Release v0.7.3
- Added `getMaxGoogleNavigationAttempts()` and `shouldShortCircuitRemainingGoogleDates()` in `src/scraper/google/googleNavigationAttempt.ts` and wired them into `src/scraper/google/googleFlightsScraper.ts` to cap retries at 2 attempts and short-circuit remaining multi-date navigations on confirmed `homepageBounce`.
- Added `getConsecutiveErrorCount()` (`src/db/logs.ts`), optional duration overrides on `tripGoogleCircuitBreaker()` and `tripKayakCircuitBreaker()` (`src/db/settings.ts`), and `evaluateEngineSoftCooldown()` (`src/scraper/rateLimiter.ts`) to trigger a 15-minute soft cooldown after 3 consecutive `Error` scrapes per engine, wired into `googleFlightsScraper.ts` and `kayakScraper.ts`.
- Added additive `consecutiveErrors` and `degraded` fields under `engines.{google,kayak}` on `GET /api/v1/health`, `EngineHealthTelemetry`, `src/utils/openapi.ts` (`docs/openapi.json`), and `SchemaReferenceSection.tsx`.
- Added `degradedEngines` telemetry to `UpdateBannerStatus` (`src/types/updates.ts`, `src/utils/updateChecker.ts`), rendered amber engine degradation banners in `src/components/SystemBanners.tsx` (auto-clearing on the next successful scrape), and synced banner updates from `DashboardClient.tsx`.
- Added Vitest coverage for fast-failover, soft cooldowns, `/api/v1/health` degradation fields, and admin banner clearing in `tests/BrowserIdentityAndGoogleDiagnostics.test.ts` and `tests/ApiV1AndHealth.test.ts`.

### Release v0.7.2
- Upgraded `next` (`^14.2.25`), `@simplewebauthn/browser` & `@simplewebauthn/server` (`^13.1.0`), `playwright` (`^1.65.0`), and `@types/node` (`^22.10.0`), and upgraded container scripts (`scripts/test.sh`, `scripts/sync-lockfile.sh`) and `.github/workflows/export-openapi.yml` to Node.js 22 LTS (`node:22-bookworm-slim`).
- Aligned WebAuthn passkey registration and login option endpoints to request `userVerification: 'required'` to match verification enforcement, with regression tests in `tests/PasskeyOptions.test.ts`.
- Refactored `Dockerfile` into a 3-stage build (`deps` → `builder` → `runner`) on `node:22-bookworm-slim` with `playwright install --with-deps --no-shell chromium`, replaced `entrypoint.sh` with `docker-entrypoint.sh`, and added a native `HEALTHCHECK` polling `GET /api/health`.
- Added `images: { unoptimized: true }` in `next.config.js` so standalone mode runs without `sharp`, and added stale Chromium `SingletonLock`/`SingletonCookie`/`SingletonSocket` cleanup in `docker-entrypoint.sh` and `src/scraper/browserManager.ts` (with tests in `tests/BrowserIdentityAndGoogleDiagnostics.test.ts`).
- Added `shouldRetryGoogleNavigationAttempt()` in `src/scraper/google/googleNavigationAttempt.ts` to retry general route scrapes when `"View more flights"` expansion fails (`moreXhrFailed`), with tests in `tests/BrowserIdentityAndGoogleDiagnostics.test.ts`.
- Populated `.env.example`, updated `docker-compose.yml` to load `.env`, and added `MAINTENANCE.md`.

### Release v0.7.1
- **Breaking:** Removed legacy single-engine top-level fields (`usage`, `circuitBreakerActive`, `rateLimited`) from `GET /api/v1/health`, `HealthResponse`, `docs/openapi.json`, and `/api-docs` in favor of `engines.{google,kayak}`.
- Standardized `RouteItinerary`, `ScrapeMeta`, `ScrapeResponse`, and `src/utils/openapi.ts` onto the canonical dual-engine, multi-date, per-person pricing contract across all orchestrator and scraper response paths.
- Removed pre-v0.6.3 JSON backup key remappers (`minJitterMs`, `maxJitterMs`, `settleDelayMs`, `maxRequestsPerHour`, `maxRequestsPerDay`, `cooldownMinutes`, `updateCheckEnabled`, `sessionTtlDays`) from `src/services/backup/importBackup.ts` and `src/services/backup/types.ts`.
- Removed unused legacy `usage` payloads from `/api/admin/auth` and `/api/admin/logs`, removed the unscoped `getRollingUsageCounts()` branch in `src/db/logs.ts`, tightened `ScraperSettings`, `PublicScraperSettings`, and `ScrapeLogEntry` types, and cleared obsolete UI compatibility fallbacks.
- Updated Vitest suites (`tests/ApiV1AndHealth.test.ts`, `tests/SchemaAndValidation.test.ts`, `tests/OrchestratorAndMerger.test.ts`, `tests/BaselineParity.test.ts`) to target the `v0.7.1` contract.

### Release v0.7.0
- Added an automated SQLite shadow-database migration engine under `src/db/migration/` (`driftDetector.ts`, `lock.ts`, `snapshots.ts`, `rowNormalizers.ts`, `shadowMigrator.ts`, `state.ts`, `index.ts`) wired into `src/db/index.ts` and `src/instrumentation.ts`.
- Added automatic pre-migration `VACUUM INTO` binary snapshots (`0600` permissions, 5-snapshot retention) under `/app/data/backups/`, authenticated admin endpoints (`GET /api/admin/backup/snapshots`, `GET`/`DELETE /api/admin/backup/snapshots/[filename]`), and the **Automatic Pre-Migration Snapshots** card in `Settings → Backup & Data` (`PreMigrationSnapshotsCard.tsx`, `DataTab.tsx`).
- Added fail-safe migration rollback that leaves the live database untouched on error, pauses scrape execution (`HTTP 503` / `paused` on `GET /api/v1/health`) without writing to a drifted schema, and displays an authenticated recovery banner in `SystemBanners.tsx`.
- Added unauthenticated SQLite liveness endpoint `GET /api/health` and wired post-build health polling into `scripts/build.sh`.
- Added Vitest regression suites in `tests/DatabaseMigration.test.ts`, `tests/PreMigrationSnapshotsApi.test.ts`, and `tests/ApiV1AndHealth.test.ts`.

### Release v0.6.9
- Upgraded `playwright` to `1.64.1` and switched persistent Chromium launches in `browserManager.ts` and `scripts/probes/browserHarness.mjs` to New Headless mode (`channel: 'chromium'`, `headless: true`) to prevent Google Flights homepage bounces from `chromium-headless-shell`.
- Added `src/scraper/browserIdentity.ts` to derive `User-Agent` and CDP `Sec-CH-UA` client hints dynamically from the running Chromium version instead of hardcoded Chrome 130 constants.
- Added `isGoogleHomepageFallback()` detection and `homepageBounce` diagnostic reporting in `googleNavigationAttempt.ts` and `googleFlightsScraper.ts`, with unit tests in `tests/BrowserIdentityAndGoogleDiagnostics.test.ts`.

### Release v0.6.8
- Fixed KAYAK 1-bag and multi-bag scraping by filtering non-flight `/i/api/*` responses (such as `compareToItems`), extracting cached `#jsonData_R9DataStorage` `apiResponse` payloads via `kayakSsrExtractor.ts`, and fixing DOM card parsing (`Compare` prefix stripping, non-layover duration, and `+1d` arrival offsets) in `kayakScraper.ts` and `kayakDomParser.ts`.
- Hardened KAYAK provider classification and option filtering in `kayakProviderClassifier.ts` and `kayakPollParser.ts` for `AIRLINE` badge metadata, requested cabin codes, and self-transfer fares.
- Fixed `Recent Scrape Logs` desktop column sizing and truncation in `ScrapeLogsCard.tsx`, and added **Load into Test Scrape** from `ScrapeLogDetailModal` into `LiveTestScrapeCard`.
- Added unit tests for KAYAK SSR extraction, cabin/self-transfer filtering, and log-to-test-scrape presets.

### Release v0.6.7
- Moved Google Flights scraper modules into `src/scraper/google/` with explicit `google*` / `Google*` naming (`googleUrlBuilder.ts`, `googleFareTierGuard.ts`, `googleShoppingTokenInspector.ts`, `googleBaggageGuard.ts`, `googleDs1Parser.ts`, `googleDomParser.ts`, `googleNavigationAttempt.ts`, `googleReturnResolver.ts`, `googleFlightsScraper.ts`).
- Extracted shared scraper utilities (`src/scraper/scrapeHelpers.ts`, `src/scraper/itineraryFilter.ts`, `ScrapeExecutionResult` in `src/types/scrape.ts`) and split KAYAK leg resolution into `src/scraper/kayak/kayakLegResolver.ts`.
- Renamed `inspectForUpstreamBlock` to `inspectForGoogleUpstreamBlock` and `supportsBasicEconomyExclusion` to `supportsGoogleBasicEconomyExclusion`, and required explicit `provider` arguments on `getUsageStats()`, `checkPreScrapeAllowance()`, and `enqueueScrape()`.
- Added `meta.degradedFilters` (`exclude_basic_economy`, `carry_on_bags`, `checked_bags`) across Google Flights, KAYAK, `scrapeOrchestrator.ts`, and `TestScrapeResults.tsx` so API consumers can detect unapplied filters programmatically.
- Updated UI copy, `/guide`, `/help`, `/api-docs`, `src/utils/openapi.ts` (`docs/openapi.json`), and `README.md` for dual-engine Google Flights and KAYAK coverage, and added `docs/FLIGHTSENTRY_V0.6_CHEATSHEET.md`.

### Release v0.6.6
- Added round-trip support (`returnDate`, `returnAirline`, `returnFlightNumber`, `returnLegs`, and paired `returnSlice` on `RouteItinerary`) across Google Flights (`tfs` round-trip slices + direct `field 4` `SelectedLeg` Step 2 resolution) and KAYAK (`legs[0]` + `legs[1]` single-navigation pairing).
- Added nullable `returnDate` to `scrape_logs` (`src/db/schema.ts`, `src/db/logs.ts`) and Portable JSON Backup export/import (`src/services/backup/`).
- Updated `src/scraper/queueManager.ts`, `src/scraper/scrapeOrchestrator.ts`, and CLI probes to track jitter strictly per upstream engine (Google → Google and KAYAK → KAYAK; `0ms` cross-engine wait).
- Enforced Option B date rules across `scrapeRequestSchema`, `buildKayakDatePlans()`, and `scripts/probes/cliArgs.mjs`: one-way queries support up to 7 dates within a `±3` day (7-calendar-day) span (plus `departureFlexDays: 0 | 1 | 2 | 3`), while round-trip queries require an exact `departureDate` and exact `returnDate`.
- Updated `LiveTestScrapeCard` (`TestScrapeForm.tsx`, `TestScrapeResults.tsx`, `useLiveTestScrape.ts`), `ScrapeLogsCard`, `ScrapeLogDetailModal`, `/api-docs`, `/guide`, `/help`, and `docs/openapi.json` with a One-Way / Round-Trip toggle, Date Flexibility dropdown (`Exact`, `±1–3`, `-1–3 Before`, `+1–3 After`), paired return display, and round-trip verification links.

### Release v0.6.5
- Exposed dual-engine rolling quota telemetry (`engineUsage: { google, kayak }`) on `GET /api/admin/auth` and `GET /api/admin/logs` with SSR preloading and `areDualEngineUsageEqual()` diffing.
- Added `/settings/scrapers` (`ScrapersTab.tsx`) for Routing Mode, Google-to-KAYAK Failback, and KAYAK Booking Providers (Airlines Direct locked ON, Major OTAs and Other OTAs / Hacker Fares opt-in).
- Updated `GuardrailsTab.tsx` (`PacingDelaysCard.tsx`, `RateLimitsCard.tsx`, `CircuitLifecycleCard.tsx`), Onboarding (`GuardrailsStep.tsx`, `CompletionStep.tsx`, `useOnboardingAutoSave.ts`), and `JsonImportCard.tsx` for independent Google Flights vs. KAYAK guardrails.
- Updated `Navbar.tsx`, `EngineStatusCard.tsx`, `DashboardClient.tsx`, `ScrapeLogsCard.tsx`, and `ScrapeLogDetailModal.tsx` for dual-engine readiness, independent quota bars, per-engine Reset Cooldown actions, provider badges, and passenger/bag/multi-date log metadata.
- Decomposed `LiveTestScrapeCard.tsx` into `useLiveTestScrape.ts`, `TestScrapeForm.tsx`, and `TestScrapeResults.tsx` with engine override, multi-date (`1–7`), passengers (`1–9`), carry-on (`0–1`), checked bags (`0–2`), **Verify on Google Flights** + **Verify on KAYAK** links, and provider/failback/codeshare badges.
- Updated `/api-docs` (`ApiReferenceViewer.tsx`, `SchemaReferenceSection.tsx`), `/guide` (`guideData.ts`), and `/help` (`faqData.ts`) for dual-engine endpoints, schemas, and operations, and added `tests/LiveTestScrapeHelpers.test.ts`.

### Release v0.6.4
- Added `openIsolatedKayakPage()` in `src/scraper/browserManager.ts` allowing KAYAK/R9CDN assets while blocking ad/tracker domains.
- Added the KAYAK production scraper under `src/scraper/kayak/` (`kayakUrlBuilder.ts`, `kayakProviderClassifier.ts`, `kayakPollParser.ts`, `kayakDomParser.ts`, `kayakScraper.ts`) with multi-date windowing, `cfc`/`bfc` bag filters, 3-tier provider classification, 2-layer deduplication preserving `codeshares[]`, and anti-bot block detection.
- Updated `src/scraper/rateLimiter.ts`, `src/scraper/queueManager.ts`, `src/scraper/flightParser.ts`, and `POST /api/admin/circuit-breaker` for independent Google vs. KAYAK quotas, jitter, codeshare matching, and per-engine cooldown resets.
- Added `src/scraper/itineraryMerger.ts` and `src/scraper/scrapeOrchestrator.ts` supporting all 4 routing modes, `googleFailbackToKayak`, and `both`-mode deduplication.
- Wired `POST /api/v1/scrape` and `POST /api/admin/test-scrape` to `executeOrchestratedScrape()`, expanded `GET /api/v1/health` with `pacing` and per-engine `engines` telemetry, and updated `src/utils/openapi.ts` (`docs/openapi.json`).
- Added Vitest suites (`tests/KayakUrlAndClassifier.test.ts`, `tests/KayakParserAndRateLimiter.test.ts`, `tests/OrchestratorAndMerger.test.ts`, `tests/ApiV1AndHealth.test.ts`).

### Release v0.6.3
- Split `src/types/` into domain modules (`scrape.ts`, `settings.ts`, `auth.ts`, `updates.ts`, `index.ts`) and added multi-passenger, baggage, multi-date, and dual-engine settings types.
- Updated the greenfield SQLite schema (`src/db/schema.ts`, `src/db/init.ts`, `src/db/settings.ts`, `src/db/logs.ts`) with symmetrical `google*` and `kayak*` pacing, quota, and circuit-breaker columns, routing/OTA toggles, and `provider`, `passengers`, `carryOnBags`, and `checkedBags` columns on `scrape_logs`.
- Updated Portable JSON Backup export/import (`src/services/backup/`) with legacy `v0.6.2` key remapping and expanded `src/utils/validation.ts` for `passengers` (`1–9`), `carryOnBags` (`0–1`), `checkedBags` (`0–2`), and `departureDates[]` (`1–7` dates).
- Updated `src/scraper/urlBuilder.ts` for multi-passenger (`repeated field 8 = 1`) and baggage (`field 13`) protobuf encoding, and added `src/scraper/googleBaggageGuard.ts` for hydrated `"Bags"` popover inspection and failback capability flags.
- Updated `src/scraper/flightParser.ts`, `src/scraper/itineraryValidator.ts`, and `src/scraper/googleFlightsScraper.ts` for per-person `price` normalization (`totalPrice` exposed), sequential multi-date execution with jitter, and `jitterMs` / `navigationsRun` metadata.
- Added Vitest suites (`tests/SchemaAndValidation.test.ts`, `tests/GoogleUrlAndBags.test.ts`, `tests/GoogleParserAndMultiDate.test.ts`).

### Release v0.6.2
- Extended CLI probes in `scripts/probes/` with comma-separated multi-date departure queries (`1–7` dates, `--kayak-date-mode`), `scripts/probes/kayakUrlHelper.mjs`, sequential Google Flights multi-date execution with jitter, overnight (`+1d`) arrival markers, and per-date fare comparison tables.
- Added Vitest test runner (`vitest.config.ts`, `tests/BaselineParity.test.ts`), `tsx`-driven OpenAPI export (`scripts/export-openapi.ts`, removing `scripts/export-openapi.mjs`), and Docker maintenance scripts (`scripts/sync-lockfile.sh`, `scripts/test.sh`, `scripts/build.sh`) enforcing `npm ci` against `package-lock.json`.
- Fixed IPv6 bracket stripping and embedded IPv4 address checks in `src/utils/ssrfValidation.ts`.

### Release v0.6.1
- Added a standalone Docker CLI diagnostic suite under `scripts/probe/` (`cli.mjs`, `cliArgs.mjs`, `browserHarness.mjs`, `googleUrlAndBags.mjs`, `googleProbe.mjs`, `kayakProbe.mjs`) for live Google Flights and KAYAK testing.
- Added multi-passenger (`1–9` adults) `tfs` protobuf encoding, domestic bag-filter UI inspection, per-person price normalization, and automatic Google-to-KAYAK capability failback checks in `googleProbe.mjs` and `googleUrlAndBags.mjs`.
- Added KAYAK `/flights/poll` JSON interception, carry-on (`cfc`) and checked bag (`bfc`) URL encoding, 3-tier booking provider classification (`airlines`, `major_otas`, `other_otas`), and physical-flight deduplication with airline-direct tie-breaking in `kayakProbe.mjs`.

### Release v0.6.0
- Added `DocsSectionTabs` and `src/utils/docsLinks.ts`, added `Guide & Help` to `Navbar`, aligned `Footer` to FlightSentry's two-row link layout (`Guide`, `Help & FAQ`, `API Docs`), and expanded `AppVersionSupportCard` with a 2×3 documentation and support grid.
- Added the authenticated Architecture & Setup Guide (`/guide`) with 5 structured workflow cards and jump-to anchors covering FlightSentry integration, protobuf fare filtering, multi-airport/multi-stop scraping, anti-bot guardrails, and outbound proxies / Docker `shm_size`.
- Added the authenticated Help & FAQ Center (`/help`) with keyword search, category filter pills, Expand/Collapse All, and deep-link hash support (`#flightsentry-integration`, `#scraper-fare-filtering`, `#guardrails-quotas`, `#security-networking`).

### Release v0.5.9
- Fixed JSON backup and SQLite snapshot download filenames to use the configured local timezone (`TZ`) date via `src/utils/localDate.ts` instead of UTC.
- Synced `src/utils/airline.ts` carrier mappings and aliases with FlightSentry, adding regional North American, Azores/SATA, and international carriers and removing defunct Silver Airways (`3M`).

### Release v0.5.8
- Added shallow telemetry comparators (`src/utils/telemetryDiff.ts`) and modal-aware `focus` / `visibilitychange` sync in `DashboardClient` and `Navbar`.
- Made `src/scraper/urlBuilder.ts` isomorphic (`Uint8Array` / `TextEncoder`) for client-side Google Flights deep linking.
- Expanded `LiveTestScrapeCard` with multi-airport IATA lists (1–8 codes), optional `Max Stops`, `Carrier`, and `Flight #` filters, an `Include Raw Payload (50 KB)` toggle, a **Verify on Google Flights** button, `ScrapeProgressToast`, and an inline `RawPayloadAccordion`.
- Truncated single-line `Result` previews in `ScrapeLogsCard` and added a clickable Tier-2 `ScrapeLogDetailModal` to inspect full route metadata and error messages.
- Added a persistent 12-hour / 24-hour `timeFormat` setting across SQLite, `/api/admin/settings`, JSON backup export/import, `SystemTimezoneCard`, Onboarding, and scrape log timestamps.
- Included the app version in JSON backup and SQLite snapshot download filenames, and restored the FlightSentry and `/api/v1` footer lines.

### Release v0.5.7
- Added `onboardingCompleted` persistence to `src/db/settings.ts`, `updateSettingsSchema`, and `PUT`/`PATCH /api/admin/settings`.
- Added the 6-step URL-routed Guided Onboarding Wizard (`/dashboard/onboarding/[step]`) with server-side preloading in `src/app/dashboard/layout.tsx`, first-run redirect from `/dashboard`, flicker-free debounced auto-save (`useOnboardingAutoSave.ts`), and a FlightSentry connection snippet.
- Added an optional **Restore from Backup** onboarding step with a **Jump to Summary** shortcut and a shared `RestoreOverwriteWarningModal` (`z-[60]`) in `JsonImportCard` that only prompts when non-default settings or an active outbound proxy will be overwritten.
- Added an **Instance Setup Wizard** card to `GeneralTab.tsx` to launch `OnboardingModal` in-place over Settings with `Back to Settings` dismissal.
- Detached `ModalShell`'s `backdrop-blur-sm` scrim into a sibling layer to prevent background scroll-flashing in Chromium.

### Release v0.5.6
- Removed `next-themes`, added `scrollbar-gutter: stable` and `overflow-x: clip` in `globals.css`, and fixed `public/favicon/site.webmanifest` names, theme colors, and icon paths.
- Preloaded auth, settings, usage, and update banner status server-side in `RootLayout` (`Navbar`, `SystemBanners`, `Footer`), made `GET /api/admin/updates` non-blocking, and added shallow equality + modal-aware polling in `SystemBanners` and `Navbar`.
- Moved `SettingsForm` into `src/app/settings/layout.tsx` with `window.history.pushState` tab switching, initialized `SystemTimezoneCard` synchronously with modal-aware ticking, and migrated `CreateApiKeyModal` to `ModalShell` (deleting `SettingsModalPortal.tsx`).
- Added `PATCH /api/admin/settings` and ported `FloatingToast`, `useToast`, `VersionPill`, `SettingsSelect`, and `MaskedSecretInput` for instant blur/Enter auto-save on `OutboundProxyCard` and `GuardrailsTab` with per-setting toast confirmations.
- Extracted `PasskeyLoginButton` with HTTP/raw-IP WebAuthn guidance, aligned `LoginForm`, `Footer`, `AppVersionSupportCard`, and `<select>` controls to `DESIGN_GUIDE.md` v1.5, normalized `placeholder-slate-500`, and enforced `44x44px` mobile touch targets.

### Release v0.5.5
- Aligned headless Chromium `User-Agent` and `Sec-CH-UA` Client Hints via CDP `Emulation.setUserAgentOverride` (`browserManager.ts`), replacing detectable `navigator.plugins` prototype overrides.
- Replaced synthetic `CONSENT=PENDING+987` cookie seeding with non-destructive `SOCS` seeding and allowed `*.google.com` subdomains in `page.route()`.
- Exported `HOME=/home/node` and `XDG_*` paths before `setpriv` privilege drop in `entrypoint.sh`.
- Fixed `sawShoppingError` / `moreXhrFailed` retry poisoning in `googleFlightsScraper.ts` to retain valid itineraries, isolate retries with fresh contexts and jittered backoff, and avoid forced double-clicks on `"View more flights"`.

### Release v0.5.4
- Replaced legacy `ALTER TABLE` startup migrations with a greenfield SQLite schema (`settings`, `auth_config`, `release_sync_state`, `auth_login_attempts`, `scrape_logs` `CHECK` constraints, and composite index `idx_scrape_logs_queried_id`) and mapped `v0.5.3` JSON backup fields on import.
- Added `src/utils/ssrfValidation.ts` to block loopback, unspecified, link-local, IPv4-mapped IPv6, and cloud metadata proxy targets.
- Gated `X-Forwarded-*` and `X-Real-IP` header reads behind `TRUST_PROXY=true` (`src/services/auth/proxyHeaders.ts`) and replaced in-memory login rate limits with SQLite-backed exponential lockouts (`src/db/loginAttempts.ts`).
- Added shared admin auth/CSRF guard (`src/services/auth/apiGuard.ts`), `Cache-Control: no-store` on `/api/admin/*` and `/api/v1/*`, `requireUserVerification: true` + 25-row challenge cap for WebAuthn, and `Content-Security-Policy` + `Referrer-Policy` headers in `next.config.js`.
- Wrapped `insertScrapeLog()` and indexed `OFFSET 500` log pruning in a SQLite transaction and added graceful `SIGTERM`/`SIGINT` Chromium + SQLite WAL checkpoint shutdown via `src/instrumentation.ts` and `setpriv` in `entrypoint.sh`.

### Release v0.5.3
- Added `src/utils/dataDir.ts` and AES-256-GCM secret encryption (`src/services/crypto.ts`) using `ENCRYPTION_SECRET` or `/app/data/.encryption_key` (`0600`) to encrypt `settings.proxyUrl` at rest.
- Added portable JSON backup export, schema-tolerant transactional import (preserving `api_keys` SHA-256 hashes), and live `VACUUM INTO` SQLite snapshots under `src/services/backup/`.
- Added admin endpoints `GET/POST /api/admin/backup` (10 MB cap) and `GET /api/admin/backup/sqlite`.
- Added `ModalShell` (`src/components/common/ModalShell.tsx`, `modalState.ts`) and the `Backup & Data` Settings tab (`/settings/data`) with `JsonExportCard`, `JsonImportCard`, `PlaintextSecretWarningModal`, and `SqliteSnapshotCard`.

### Release v0.5.2
- Added `SafeRichText` and `SystemBanners` for update and `info`/`warning` announcement banners with 24-hour/permanent dismissal and `.github/announcements.json` filtering (`active`, `expiresAt`, `maxVersion`).
- Added 24-hour GitHub update sync controls (`updateCheckEnabled` and `Check Now`) in `/settings/general` backed by `/api/admin/updates` and `/api/admin/updates/dismiss`.
- Exposed `latestVersion`, `updateAvailable`, and active `announcements[]` in `GET /api/v1/health`.

### Release v0.5.1
- Upgraded mandatory admin authentication to username + password with 10+ character complexity rules and `ADMIN_USERNAME`/`ADMIN_PASSWORD` startup recovery that invalidates existing sessions.
- Migrated admin sessions from stateless HMAC cookies to SQLite-backed sessions (`admin_sessions`) with configurable lifetime, device/IP inspection, single-session revoke, and sign-out-other-sessions (`ActiveSessionsCard`).
- Added WebAuthn passkey registration, inline rename, synced badge, and sign-in (`@simplewebauthn/server` & `@simplewebauthn/browser`) with secure-context and raw-IP notices.
- Updated `/login` and `/settings/security` (`InstanceProtectionCard`, `AdminCredentialsCard`, `PasskeysCard`, `ActiveSessionsCard`) to match FlightSentry.

### Release v0.5.0
- Extracted standalone OpenAPI 3.1.0 spec builder into `src/utils/openapi.ts` and updated `GET /api/v1/openapi.json` to use it.
- Added `scripts/export-openapi.mjs` and the `openapi:export` npm script to generate `docs/openapi.json`.
- Added `.github/workflows/export-openapi.yml` to automatically export and commit `docs/openapi.json` on pushes to `main` and manual `workflow_dispatch`.

### Release v0.4.9
- Aligned UI shell, navigation, buttons, and semantic status tokens with `DESIGN_GUIDE.md`.
- Split the admin UI into `/login`, `/dashboard`, and URL-routed `/settings` tabs (`/settings/general`, `/settings/guardrails`, `/settings/security`) with server-side session checks.
- Redesigned `/settings/guardrails` with dedicated pacing, rate-limit, and browser-lifecycle cards.
- Migrated API documentation to `/api-docs` with interactive request testing and `GET /api/v1/openapi.json`, and removed `docs/API_SPEC.MD`.

### Release v0.4.8
- Returned `Error` (`HTTP 502`) with diagnostic details instead of `SoldOut` (`HTTP 200`) when Google Flights returns 0 parseable itineraries without an empty-results notice.
- Expanded `isStandardEconomyActiveInDom` and cabin trigger selectors in `fareTierGuard.ts` to recognize `aria-selected`/`aria-checked` and `"seating"` labels.
- Updated `docs/API_SPEC.MD` and the OpenAPI 3.1.0 schema with multi-leg `legs[]` (`ScrapeLegInput`), `bookingAirline`, multi-segment `flightNumber` filtering, and `ScrapeResponse` fields.

### Release v0.4.7
- Added Multi-stop itinerary extraction and matching for 1-stop, 2-stop, and 3-stop flights (up to 4 legs) via `legs[]` or multi-segment `flightNumber` values (e.g., `"UA219/UA1283/UA669"`).
- Fixed scroll to the results footer and retry `"View more flights"` clicks when the initial click does not dispatch `GetShoppingResults`, expanding `"Other flights"` across Economy Standard, Economy Basic, and Business.
- Fixed xompare pre- and post-expansion `GetShoppingResults` payload counts to prevent false retries when initial flights load in `ds:1`.
- Fixed defer the plain-text DOM fallback until all structured retry attempts complete so partial renders do not mask retries.

### Release v0.4.5
- Renamed project, package, and Docker service/image/container to `OpenFareScraper` (`thebronway/openfarescraper`).
- Updated SQLite default path to `openfarescraper.db`, admin session cookie to `ofs_admin_session`, and API key prefix to `ofs_`.
- Renamed icon assets to `OpenFareScraper-icon.png` and `OpenFareScraper-icon-sm.png` and updated `site.webmanifest`.
- Updated Admin Console title, metadata, navbar, API key empty-state copy, and footer (linking to `thebronway/OpenFareScraper` and `thebronway/FlightSentry`).

### Release v0.4.2
- Tightened `shoppingTokenInspector.ts` and `googleFlightsScraper.ts` so `Standard` economy scrapes only accept `GetShoppingResults` responses with explicit Basic Economy exclusion while preserving SSR `ds:1` results.
- Restricted unfiltered `Economy` fallback in `googleFlightsScraper.ts` via `northAmericaAirports.ts` to routes outside the US, US territories (PR, VI, AS), and Canada.
- Added `fareTierGuard.ts` to verify rendered `exclude Basic` UI state and filter Basic Economy DOM cards when `fareTier` is `Standard`.
- Added configurable automatic Chromium browser-context recycling after `N` scrapes (`browserRecycleScrapes`, default `100`) in `browserManager.ts` and `settings`.
- Displayed the active Chromium session scrape counter (`X / Y scrapes`) in `EngineStatusCard.tsx` and arranged guardrail inputs into a two-row grid.

### Release v0.4.1
- Hardened `normalizeAirlineCode` to block prose fallbacks (e.g. `"Unknown"` to `"UN"`, `"IATA..."` to `"IA"`) that surfaced as low-priced phantom flights.
- Added `itineraryValidator.ts` to strictly enforce requested route/date matching, operating segment completeness, and valid IATA carrier codes prior to itinerary extraction.
- Scoped `parseItinerariesFromDom` to exclude UI banners, price-insight teasers, and skeleton cards.
- Excluded non-shopping RPCs (calendar graphs, price insights) from `otherDataPayloads` interception.

### Release v0.4.0
- Added protobuf query token inspection (`shoppingTokenInspector.ts`) to ignore pre-filter `GetShoppingResults` responses and wait for post-filter results when `cabinClass` is `economy` and `fareTier` is `Standard`.
- Isolated captured payloads per navigation attempt in `googleFlightsScraper.ts` so unfiltered SSR `ds:1` data is not mixed with post-filter XHR responses.

### Release v0.3.5
- Replaced the carry-on bag proxy filter (`field 13 -> field 2 = 1`) in `urlBuilder.ts` with Google Flights' native `Economy (exclude Basic)` protobuf parameter (`field 25 = 1` + `tfu=EgYIABAAGAA`), properly excluding Basic Economy fares across carriers that include a free carry-on bag (American, Delta, Alaska, JetBlue, Southwest).
- Added automatic fallback in `googleFlightsScraper.ts` to standard `Economy` when an intercontinental route outside North America returns 0 itineraries with `excludeBasicEconomy` enabled.

### Release v0.3.0
- Added Global Pause toggle in the Admin Console (`POST /api/admin/pause`) that halts scrapes with HTTP `503` without consuming quota.
- Styled paused state and quota progress bars with orange theming and color-coded Chromium Engine statuses (`Ready`, `Paused`, `Cooldown`, `Rate Limited`).
- Added `paused` status reporting to `GET /api/v1/health` and `"Paused"` outcome to `POST /api/v1/scrape` (read-only for API key users).

### Release v0.2.5
- Added `1h`, `24h`, and `Total` request counts per API key.
- Added the **Overall API Key Usage** card (`ApiUsageCard`).
- Added deletion for revoked API keys (`PATCH /api/admin/keys/[id]` to revoke; `DELETE` to remove).
- Fixed API key selection and clipboard copy fallback after creation.
- Updated `Tooltip` wrapping and moved guardrail defaults onto a second line.
- Split `GuardrailsSettingsCard` into modules under `src/components/guardrails/`.

### Release v0.2.0
- Aligned Admin Console header, footer, quota progress bar colors, and typography with the main FlightSentry application.
- Added tooltips, **Restore Defaults**, and the `Serial FIFO Queue (Concurrency = 1)` indicator to **Scraper Guardrails & Proxy**.
- Simplified Chromium engine status label to `Ready`.
- Updated `GET /api/v1/health` to report the live `package.json` version, `apiVersion` (`"v1"`), `state` (`"ready"`, `"rate_limited"`, or `"cooldown"`), `rateLimited`, and `statusReason`.
- Updated `docs/API_SPEC.MD` and the embedded OpenAPI 3.1.0 specification for `v0.2.0`.

### Release v0.1.5
- Updated `POST /api/v1/scrape` validation and protobuf `tfs` encoding to accept single 3-letter IATA strings or arrays of 1 to 8 unique airport codes in a single browser navigation (1 quota unit), removing server-side metro code expansion tables.
- Added `maxLayoverMinutes` and per-segment `legs` (`RouteSegment[]`) extraction to `RouteItinerary` during `ds:1` parsing.
- Updated `ScrapeRequest.flightNumber` filtering to match against any operating segment in `itinerary.legs` while preserving segment 1 on top-level `airline` and `flightNumber`.
- Fixed `cleanFlightNumber` to preserve full numeric flight designators without stripping leading digits.
- Updated `docs/API_SPEC.MD` and the embedded OpenAPI 3.1.0 specification for `v0.1.5`.

### Release v0.1.0
- Initial release of FlightSentry-Scraper as a standalone Dockerized Next.js 14 and Playwright Chromium microservice.
- Added SQLite persistence (`settings`, `api_keys`, `scrape_logs`) with WAL mode, lazy initialization, and automatic log pruning.
- Added mandatory first-run `scrypt` admin password setup, HMAC-SHA256 signed `HttpOnly` session cookies, per-IP login rate limiting, and SHA-256 hashed `fss_...` API key management.
- Added persistent stealth Chromium manager with `page.route()` Google-domain network isolation, non-essential asset blocking, consent cookie seeding, and HTTP disk cache pruning.
- Added serial FIFO scrape queue (`concurrency = 1`), configurable jitter delays, rolling hourly/daily query caps, and automatic CAPTCHA/429/403 circuit breaker with manual reset.
- Added protobuf `tfs` Google Flights URL builder with metropolitan area code expansion (`WAS`, `NYC`, `LON`, etc.), cabin class encoding, and `Basic` vs `Standard` carry-on filtering, paired with `ds:1` and DOM itinerary extraction.
- Added `GET /api/v1/health` and `POST /api/v1/scrape` REST endpoints with Zod validation and optional truncated `includeRaw` payload inspection.
- Added Admin Console UI with Engine Status & Circuit Breaker controls, API Keys manager, Guardrails & Proxy settings, Live Test Scrape runner, and Scrape Logs viewer.