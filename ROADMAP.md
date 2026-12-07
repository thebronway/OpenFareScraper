# OpenFareScraper Roadmap

*Last updated: 2026-12-07*  
*Current Version: v0.5.6*

## Overview
This roadmap brings **OpenFareScraper** to architectural, security, database, and UI/UX parity with **FlightSentry** and `DESIGN_GUIDE.md` v1.5. Releases are sequenced so portable Backup & Restore lands *before* the greenfield SQLite schema cutover, followed by security hardening, zero-flash SSR/UI alignment, the Guided Onboarding Wizard, live diagnostics, modular breakups, in-app documentation, and multi-arch CI/CD.

### Release v0.5.7: Guided Onboarding Wizard (`/dashboard/onboarding`)
*Delivers the sister-app Guided Setup Wizard for first-run instances and on-demand launches from Settings.*

- **5-Step URL-Routed Onboarding Modal & Flicker-Free Auto-Save**
  - *Problem:* After setting an initial admin password on `/login`, new users land on `/dashboard` with zero API keys minted, default guardrails unreviewed, no outbound proxy guidance, and no instructions on how to connect OpenFareScraper (`http://openfarescraper:4001` + `ofs_...` key) to FlightSentry.
  - *Proposed Solution:*
    1. Create `src/app/dashboard/layout.tsx` (preloading `settings`, `browserStats`, `overallUsage`, `logs`, `usage`, `keys`, and `passkeys` on the server), `src/app/dashboard/onboarding/page.tsx`, and `src/app/dashboard/onboarding/[step]/page.tsx`. Redirect `/dashboard` server-side to `/dashboard/onboarding` when `settings.onboardingCompleted === 0`.
    2. Build `OnboardingModal.tsx` (`tier="tier3"` `ModalShell`), `OnboardingStepperHeader.tsx` (progress bar + 5 clickable step pills), and `useOnboardingAutoSave.ts` (using a `useRef` for debounced 500ms background `PATCH` saves and `isNavigating` state strictly for step transitions so footer buttons and parent views never flicker):
       - **Step 1 (`welcome` — Welcome to OpenFareScraper):** 4-card overview of how OpenFareScraper works (1. Protobuf `tfs` Query Encoding, 2. Serial FIFO Stealth Chromium, 3. Native Basic vs. Standard Fare Guard, 4. FlightSentry `/api/v1` Bridge).
       - **Step 2 (`general` — Environment, Updates & Outbound Proxy):** Reuses `SystemTimezoneCard` (`pauseWhenModalOpen={false}`), 24h GitHub update check toggle, and `OutboundProxyCard`.
       - **Step 3 (`guardrails` — Anti-Bot Pacing, Quotas & Lifecycle):** Reuses `PacingDelaysCard`, `RateLimitsCard`, and `CircuitLifecycleCard`.
       - **Step 4 (`security` — Passkeys & FlightSentry API Key):** Reuses `PasskeysCard` and `ApiKeysCard` so admins can mint their `ofs_...` API key right inside the wizard, plus a copyable **FlightSentry Connection Snippet** showing the exact Scraper Base URL (`http://openfarescraper:4001` for Docker networks or `window.location.origin`) to paste into FlightSentry's Data Sources tab.
       - **Step 5 (`summary` — Setup Summary & Ready to Scrape):** Live readiness checklist (`Admin Credentials`, `API Keys Minted`, `Anti-Bot Guardrails`, `Outbound Proxy`, `WebAuthn Passkeys`) with `Edit` links to `/settings/[tab]` and **Finish & Open Dashboard** (`onboardingCompleted = 1`).
    3. Add an **Instance Setup Wizard (`Launch Setup Wizard`)** card at the bottom of `GeneralTab.tsx` that opens `OnboardingModal` in-place over Settings with context-aware `Back to Settings` dismissal.

- **Strictly Necessary FlightSentry Reference Files (2):**
  - `src/components/onboarding/OnboardingModal.tsx` & `src/components/onboarding/OnboardingStepperHeader.tsx` (for exact stepper header progress bar math, mobile pill scrolling, and sticky footer layout)
  - `src/components/onboarding/useOnboardingAutoSave.ts` (for the flicker-free `isAutoSavingRef` vs. `isNavigating` auto-save pattern)

### Release v0.5.8: Smart Polling Discipline & Live Raw Scrape Diagnostics
*Eliminates unnecessary background poll re-renders and upgrades Live Test Scrape into a full diagnostic workspace.*

- **Modal-Aware Focus/Visibility Sync & Shallow Telemetry Diffing**
  - *Problem:* `DashboardClient.tsx` polls every 15s using unconditional `setSettings`, `setLogs`, and `setOverallUsage` calls (causing React re-renders even when idle), lacks immediate `focus` and `visibilitychange` sync when returning to an open tab, and keeps polling in the background while modals or the Onboarding Wizard are open.
  - *Proposed Solution:* Add shallow comparators for `PublicScraperSettings`, `OverallApiKeyUsage`, and `ScrapeLogEntry[]` (checking length, latest `id`, and `queriedAt`), register `window` `focus` and `document` `visibilitychange` listeners for immediate sync when visible, and skip all background/focus polls in `DashboardClient`, `Navbar`, and `SystemBanners` whenever `isAnyModalOpen()` is true.

- **Enhanced Live Test Scrape Controls, Google Flights Deep Link & Raw Payload Viewer**
  - *Problem:* `LiveTestScrapeCard.tsx` only accepts single 3-letter airports and basic cabin/tier fields—it cannot test multi-airport comma lists (`DCA, IAD, BWI`), `maxStops`, `airline`/`flightNumber`, or `includeRaw: true` (`meta.rawPayload`), nor inspect full error details on historical `ScrapeLogsCard` rows.
  - *Proposed Solution:*
    1. Expand `LiveTestScrapeCard` to support comma-separated multi-airport Origin/Destination inputs (1–8 IATA codes), optional `Max Stops` (`SettingsSelect`), optional `Carrier` / `Flight #` inputs, an `Include Raw Payload (50 KB)` toggle, and a **Verify on Google Flights** button (`urlBuilder.ts` + Google brand hover `hover:text-[#4285F4] hover:bg-[#4285F4]/15`).
    2. Show a floating bottom-right progress/completion toast (`SearchProgressPopup` / `FloatingToast` per `DESIGN_GUIDE.md`) while a Live Test Scrape is queued and executing, while keeping the full itinerary breakdown and collapsible `RawPayloadViewer` accordion (with byte size and 1-click Clipboard copy) inline inside `LiveTestScrapeCard`.
    3. Truncate single-line `Result` / `errorMessage` previews in `ScrapeLogsCard` so verbose errors do not stretch table rows, and make rows clickable to open a Tier-2 `ModalShell` log detail dialog displaying full route/segment parameters, HTTP status, duration, timestamp, and complete `errorMessage`.

- **Strictly Necessary FlightSentry Reference Files (1):**
  - `src/components/apiTest/RawPayloadViewer.tsx` (for the collapsible raw payload accordion & copy button styling)

### Release v0.5.9: Monolithic Breakups, Folder Structure & Spec-Driven `/api-docs`
*Cleans up monolithic scraper/type/validation files, standardizes folder organization, and unifies OpenAPI generation.*

- **Component, Service, Type & Validator Folder Reorganization**
  - *Problem:* Root `src/components/` holds 7 loose layout and dashboard files (`Navbar`, `Footer`, `SystemBanners`, `EngineStatusCard`, `ApiUsageCard`, `LiveTestScrapeCard`, `ScrapeLogsCard`); `src/types/index.ts` (235 lines) and `src/utils/validation.ts` (324 lines) are monolithic; `sanitizeRedirectPath` is duplicated in `auth.ts` and `redirect.ts`; and multi-line imports appear across backend files.
  - *Proposed Solution:* Move layout chrome into `src/components/layout/` and dashboard cards into `src/components/dashboard/`; split `src/types/` into `{scrape,settings,auth,updates,index}.ts`; split `src/utils/validation/` into `{common,scrape,settings,auth,index}.ts`; remove the duplicate `sanitizeRedirectPath` in `src/utils/auth.ts`; and enforce single-line imports repo-wide.

- **Scraper Engine Decomposition & Global Carrier Catalog Sync**
  - *Problem:* `src/scraper/googleFlightsScraper.ts` (585 lines), `src/scraper/flightParser.ts` (559 lines), and `src/scraper/shoppingTokenInspector.ts` (373 lines) bundle navigation retries, XHR interception, protobuf decoding, tuple extraction, DOM fallback parsing, and itinerary filtering into three oversized files. Additionally, `src/utils/airline.ts` still includes defunct Silver Airways (`3M`) and lacks 60+ regional and international carriers supported by FlightSentry.
  - *Proposed Solution:*
    1. Refactor `src/scraper/` into focused modules under 200 lines each:
       - `protoDecoder.ts` (low-level varint/bytes wire reader) + `shoppingTokenInspector.ts` (`f.req` & query token exclusion checks)
       - `structuredParser.ts` (`extractDs1JsonFromHtml` & `GetShoppingResults` tuple parser)
       - `domParser.ts` (`parseItinerariesFromDom` card fallback)
       - `itineraryFilter.ts` (`deduplicateItineraries` & `applyScrapeFilters` leg/carrier/stop matching)
       - `navigationRunner.ts` (Playwright page response listener, consent dismissal, `"View more flights"` expansion, and retry loop)
       - `googleFlightsScraper.ts` (thin queue entry, pre-scrape allowance check, North America fallback orchestration, and log recording)
    2. Update `src/utils/airline.ts` to prune defunct regional codes (`3M`, `CP`, `ZW`, `ZK`) and add full IATA ↔ airline name mappings for Azores Airlines (`S4`), SATA (`SP`), regional North American carriers (`OO`, `YX`, `MQ`, `9E`, `OH`, `YV`, `QX`, `G7`, `PT`, `C5`), and European/APAC/Middle East carriers matching FlightSentry's catalog.

- **Spec-Driven `/api-docs` & Clean `tsx` OpenAPI Export**
  - *Problem:* `scripts/export-openapi.mjs` uses `ts.transpileModule` + `vm.runInThisContext` to load `src/utils/openapi.ts`, and `src/components/apiDocs/ApiReferenceViewer.tsx` hardcodes a duplicate `ENDPOINTS` array with a `__FUTURE_DATE__` string-replacement hack instead of reading from the OpenAPI spec.
  - *Proposed Solution:* Add `tsx` to `devDependencies`, replace `scripts/export-openapi.mjs` with `scripts/export-openapi.ts` wired to `prebuild` and `pretest`, enrich `src/utils/openapi.ts` with complete `requestBody` examples and schema descriptions, and derive `ApiReferenceViewer` endpoints directly from `buildOpenApiSpec()`.

- **Strictly Necessary FlightSentry Reference Files (0 — Self-Contained Refactor):**
  - *(Optional cross-check: `src/utils/airlineThemes.ts` carrier list to ensure 100% carrier code parity between both apps.)*

### Release v0.6.0: In-App Architecture Guide (`/guide`) & Help/FAQ Center (`/help`)
*Brings OpenFareScraper's navigation bar, footer, and built-in documentation up to 1:1 sister-app parity.*

- **Unified `Guide & Help` Navigation, Setup Guide & Searchable FAQ**
  - *Problem:* OpenFareScraper lacks in-app documentation (`/guide` and `/help`) and its `Navbar` and `Footer` omit the `Guide & Help` navigation flow present in FlightSentry.
  - *Proposed Solution:*
    1. Port `DocsSectionTabs.tsx` (`Architecture & Setup Guide` | `Help & FAQ`), add the `Guide & Help` button to `Navbar.tsx` (highlighted on both `/guide` and `/help`), and add `Guide`, `Help & FAQ`, and `API Docs` links to `Footer.tsx`.
    2. Create `/guide` (`GuideView.tsx` + `WorkflowStepCard.tsx`) with 5 structured cards: Connecting OpenFareScraper to FlightSentry, How Standard vs. Basic Economy Protobuf Filtering Works, Multi-Airport & Multi-Stop Scraping, Tuning Anti-Bot Guardrails & Pacing, and Outbound Proxies & Docker `shm_size` Best Practices.
    3. Create `/help` (`HelpCenterView.tsx` + `FaqAccordionItem.tsx`) with instant keyword search, category filter pills (`FlightSentry Integration`, `Scraper & Fare Filtering`, `Guardrails & Quotas`, `Security & Networking`), Expand/Collapse All, and deep-link hash support (`#guardrails-quotas`, `#security-networking`) answering common operational questions (`429` vs `502` vs `503`, `/sorry/index` cooldowns, Chromium recycling, WebAuthn over LAN/IP, `TRUST_PROXY`, and `ENCRYPTION_SECRET`).

- **Strictly Necessary FlightSentry Reference Files (2):**
  - `src/components/common/DocsSectionTabs.tsx`
  - `src/components/guide/WorkflowStepCard.tsx` & `src/components/help/HelpCenterView.tsx` (for exact card accent borders, search bar, and accordion styling)

### Release v0.6.1: Multi-Stage Docker Build, Vitest Suite & Multi-Arch CI/CD
*Hardens container image size/liveness and establishes automated regression testing + multi-arch Docker publishing.*

- **Multi-Stage Production `Dockerfile`, Unauthenticated `/api/health` & `.env.example`**
  - *Problem:* The current single-stage `Dockerfile` ships `python3`, `make`, `g++`, and `libsqlite3-dev` in the final image, lacks a `HEALTHCHECK`, has an empty `.env.example`, and lacks an unauthenticated health probe (`GET /api/v1/health` requires a Bearer key).
  - *Proposed Solution:*
    1. Add unauthenticated `GET /api/health` executing `SELECT 1 AS ok` against SQLite and returning `{ status: 'ok', version }` (`200` or `503`) with `Cache-Control: no-store`.
    2. Refactor `Dockerfile` into a multi-stage `node:20-bookworm-slim` build (`deps` compiling `better-sqlite3` → `builder` running `npm run build` → minimal `runner` with Playwright Chromium, `tzdata`, `gosu`, non-root `node` user, and `HEALTHCHECK` polling `http://127.0.0.1:4001/api/health`), and document all env vars in `.env.example`.

- **Vitest Unit/Regression Test Suite & Multi-Arch Docker Hub Workflow**
  - *Problem:* OpenFareScraper has no automated tests and no GitHub Actions workflow to smoke-test containers or publish `linux/amd64` + `linux/arm64` images.
  - *Proposed Solution:*
    1. Configure `vitest` (`vitest.config.ts`, `npm test`, `pretest: npm run openapi:export`, and `.dockerignore` exclusions for `tests` and `vitest.config.ts`) with unit tests covering:
       - `urlBuilder` (`tfs` + `tfu=EgYIABAAGAA` encoding) and `shoppingTokenInspector` (explicit Basic Economy exclusion vs. baseline unfiltered payloads)
       - `structuredParser`, `itineraryValidator`, `itineraryFilter` (multi-leg `legs[]` continuity, `bookingAirline`, `maxStops`, carrier allow/deny lists), and `airline` normalization
       - `crypto` AES-256-GCM encryption, `ssrfValidation` proxy host blocking, `backup` export/import round-trips (preserving `api_keys` hashes), `apiKeyAuth`, `modalState`, and `docs/openapi.json` version/spec parity
    2. Add `.github/workflows/docker-publish.yml` (using Node 24-compatible GitHub Actions) to run `npm test`, build `openfarescraper:smoke`, boot the container, verify `GET /api/health` returns `200`, and publish `linux/amd64` and `linux/arm64` images to `thebronway/openfarescraper` on `v*.*.*` tags.

- **Strictly Necessary FlightSentry Reference Files (1):**
  - `.github/workflows/docker-publish.yml` (for exact multi-arch QEMU/Buildx job structure and container health smoke-test loop)

### Release v0.6.2: Paired Sister-App Field Testing & Final Polish
- **End-to-End FlightSentry + OpenFareScraper Homelab Dogfooding**
  - *Problem:* Live multi-day testing of the refactored scraper alongside FlightSentry across multi-stop scrapes, proxy rotation, remote pause/cooldown failover (`429`/`503`), reverse-proxy passkeys, and mobile viewports can surface subtle edge cases.
  - *Proposed Solution:* Buffer release for field-test remediations, updating `OPENFARESCRAPER_MIN_VERSION` / `OPENFARESCRAPER_RECOMMENDED_VERSION` in FlightSentry, and finalizing `README.md` screenshots and documentation.

### Notes and Future Plans

### Notes
- 

### Future Plans
- NPM CI
- Monolithic breakups
- Max Memory Docker env
- API example reponose?
