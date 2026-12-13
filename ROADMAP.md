# OpenFareScraper Roadmap

*Last updated: 2026-12-13*  
*Current Version: v0.6.1*

## Overview
Tracks planned features, improvements, and technical debt for OpenFareScraper.

### Release v0.6.2-v0.6.9

Work was stopped midway through. Let's plan out how to do this correctly. Over multiple releases. I also wanna account for multi-day itineraries, so we need to create tests for those two and see how they work. Kayak natively supports multi-day itineraries, but Google Flights individual queries will need to be made.

I want it broken up into multiple releases. It doesn't need to use all the available releases in v0.6.X, but I want at least two releases, maybe more. I want this to be bite size and chunkable. Plus we still needed to do research on multi-day.

# OpenFareScraper — KAYAK Integration, Multi-Passenger & Baggage Implementation Plan

**Completed:** Phase 1 & 1B (`scripts/probes/` CLI harness for Google Flights & KAYAK verified live).  More are needed for multiday.

## Locked-In Architectural Rules

- **Routing Modes (`scraperRoutingMode`):**
  - `us_ca_google_else_kayak` *(Default)*: Uses Google Flights on US, US-territory, and Canada routes where Google natively supports `"Exclude Basic Economy"` (`supportsBasicEconomyExclusion`); routes all other origins/destinations to KAYAK.
  - `google_only`, `kayak_only`, `both` (sequential FIFO execution with jitter + merged deduplicated itineraries).
- **Unified Capability Failback (`googleFailbackToKayak`, default `true`):** Automatically fails back to KAYAK whenever Google Flights cannot enforce requested `"Exclude Basic Economy"`, cannot apply requested carry-on/checked bags, or is in circuit-breaker cooldown while KAYAK is healthy.
- **Pricing & Passengers:** `passengers` (`1–9` adults, default `1`). `price` on `ScrapeResponse` and `RouteItinerary` is always normalized **per person**, with `totalPrice` (`perPerson × passengers`) also exposed.
- **Baggage (Per Person):** `carryOnBags` (`0–1`, default `0`) and `checkedBags` (`0–2`, default `0`).
- **KAYAK Booking Providers:**
  - **Airlines Direct:** Always ON (locked `true`).
  - **Major OTAs:** Optional toggle (default `false`).
  - **All Other OTAs / Hacker Fares:** Optional toggle (default `false`).
- **2-Layer Deduplication & Tie-Breaker:**
  - Layer 1 (within a result): Lowest price among enabled tiers; price ties break `airlines > major_otas > other_otas`.
  - Layer 2 (across codeshares/OTAs): Collapse identical physical flights (same route, timestamps, stops, layovers) while preserving `codeshares[]` so specific flight-number tracking still matches.
- **Independent Guardrails:** Separate rate caps, jitter, and circuit breakers for Google Flights vs. KAYAK.

---

## Phase 2: Vitest Test Infrastructure, Docker Maintenance Scripts & `tsx` OpenAPI Export

- Add `vitest` and `tsx` to `devDependencies` in `package.json`; add `prebuild`, `pretest`, `test`, and `tsx`-driven `openapi:export` scripts.
- Replace `scripts/export-openapi.mjs` with `scripts/export-openapi.ts` and add `vitest.config.ts`.
- Add Docker-only scripts using `node:20-bookworm-slim` (matching `Dockerfile`'s Debian `glibc` runtime for `better-sqlite3`):
  - `scripts/sync-lockfile.sh` (`npm install --package-lock-only`)
  - `scripts/test.sh` (`npm ci --dry-run`, lockfile-hash-checked cached `node_modules` volume, `tsc --noEmit --incremental false`, `npm test`)
  - `scripts/build.sh` (`./scripts/test.sh` then `docker compose up -d --build`)
- Update `Dockerfile` to copy `package-lock.json` and enforce `npm ci`; update `.dockerignore` to exclude `tests`, `vitest.config.ts`, `data/research`, and `*.tsbuildinfo`.
- Add baseline unit test suite (`tests/BaselineParity.test.ts`).
- **Validation:** `./scripts/sync-lockfile.sh`, `./scripts/test.sh`, `./scripts/build.sh`.

---

## Phase 3: Database Schema, Settings, Backup/Restore & Zod Validation

- Split/expand `src/types/` cleanly to add routing mode, failback flag, KAYAK provider toggles, KAYAK guardrails/circuit breaker fields, `passengers`, `carryOnBags`, `checkedBags`, and provider attribution fields.
- Update `src/db/schema.ts`, `src/db/init.ts`, `src/db/settings.ts`, and `src/db/logs.ts`:
  - Add `scraperRoutingMode`, `googleFailbackToKayak`, `kayakAllowMajorOtas`, `kayakAllowOtherOtas` (Airlines always ON), KAYAK pacing/hourly/daily caps, and `kayakCircuitBreakerUntil` / `kayakCircuitBreakerReason`.
  - Add `provider`, `passengers`, `carryOnBags`, `checkedBags` columns to `scrape_logs` for per-engine rolling quota tracking.
- Update `src/services/backup/{exportBackup,importBackup,types}.ts` and `src/utils/validation.ts` (`updateSettingsSchema`, `scrapeRequestSchema`).
- **DB Migration Step:** Export Portable JSON Backup from Settings → Backup & Data, reset SQLite `.db` for greenfield schema, and re-import JSON backup.
- **Validation:** Vitest unit tests for SQLite `CHECK` constraints, settings updates, JSON backup round-trip, and Zod schemas via `./scripts/test.sh`.

---

## Phase 4: Google Flights Multi-Passenger, Domestic Bag Stepper & Capability Inspector

- Update `src/scraper/urlBuilder.ts` (isomorphic) to encode `1–9` adult passengers (`repeated field 8 = 1`) and `field 13` bag hints.
- Create `src/scraper/googleBaggageGuard.ts` to inspect Google's hydrated `"Bags"` popover, click Carry-On / Checked Bag steppers when available on US/Canada routes, capture post-bag `GetShoppingResults` XHR, and emit deterministic capability flags (`basicExclusionActive`, `carryOnApplied`, `checkedBagApplied`, `requiresFailback`, `failbackReasons`).
- Update `src/scraper/flightParser.ts` to normalize `price` to **per person** (`rawGroupPrice / passengers`) and populate `totalPrice`.
- **Validation:** Unit tests for `buildGoogleFlightsUrl` (1–9 passengers, bags, exclude-basic) and per-person parser math via `./scripts/test.sh`.

---

## Phase 5: KAYAK Production Scraper Modules (`src/scraper/kayak/`)

- Add `openIsolatedKayakPage()` in `src/scraper/browserManager.ts` with KAYAK/R9CDN domain allowlisting and ad/tracker blocking.
- Create modular single-responsibility files under `src/scraper/kayak/`:
  - `kayakUrlBuilder.ts` (isomorphic URL builder for Playwright + UI `"Verify on KAYAK"` links)
  - `kayakProviderClassifier.ts` (Airlines always ON + optional Major OTAs / Other OTAs + Layer 1 tie-breaker)
  - `kayakPollParser.ts` (`/flights/poll` JSON parser, `{ id }` segment resolution, `RouteSegment[]` legs, `maxLayoverMinutes`, Layer 2 physical-metal deduplication, `codeshares[]` preservation)
  - `kayakDomParser.ts` (scoped DOM fallback)
  - `kayakScraper.ts` (Playwright runner, poll-completion waiter past `'first-phase'`, Akamai/`/sitecaptcha` detector tripping `kayakCircuitBreaker`)
- **Validation:** Unit tests against real KAYAK poll JSON fixtures (`inlineAd` rejection, `{ id }` segments, codeshares, bag fees, 3-tier filtering) via `./scripts/test.sh`.

---

## Phase 6: Multi-Provider Router, Failback Orchestrator & Public REST API (`/api/v1/*`)

- Create `src/scraper/scrapeOrchestrator.ts` and `src/scraper/itineraryMerger.ts` to handle all 4 routing modes, automatic capability/cooldown failback from Google to KAYAK, and dual-engine itinerary merging.
- Update `src/scraper/rateLimiter.ts` and `/api/admin/circuit-breaker` for independent Google vs. KAYAK quotas and cooldown resets.
- Update `POST /api/v1/scrape`, `GET /api/v1/health` (per-engine readiness/quotas/cooldowns), and `src/utils/openapi.ts` (`docs/openapi.json`).
- **Validation:** Orchestrator routing/failback unit tests via `./scripts/test.sh` + live Docker API verification.

---

## Phase 7: Admin UI Updates (`DESIGN_GUIDE.md` v1.9 & `44px` Mobile Targets)

- Add dedicated **Scrapers** settings tab (`/settings/scrapers`) for Routing Mode, Google-to-KAYAK Failback toggle, and KAYAK Booking Source toggles (Airlines Direct locked ON, Major OTAs & Other OTAs optional).
- Update **Settings → Guardrails** with independent Google Flights and KAYAK pacing/rate-limit controls.
- Update **Dashboard → `EngineStatusCard`** with dual-engine status/quota bars and independent Reset Cooldown buttons.
- Decompose and update **Dashboard → `LiveTestScrapeCard`** with `Provider`, `Passengers (1–9)`, `Carry-On (0–1)`, `Checked Bags (0–2)`, **Verify on Google Flights** + **Verify on KAYAK** buttons, and source/provider/failback badges.
- Update **`ScrapeLogsCard`**, **`ScrapeLogDetailModal`**, **`/api-docs`**, and **Onboarding Summary** to display engine, passenger, bag, and failback metadata.
- **Validation:** `./scripts/build.sh`, desktop + `<640px` mobile UI checks, and live Dashboard test scrapes.

---

## Phase 8: Documentation Updates (Final Phase — Only After Phases 2–7 Are Confirmed Working)

- Update `CHANGELOG.md`, `README.md`, `ROADMAP.md`, `/guide` (`guideData.ts`), `/help` (`faqData.ts`), and verify `docs/openapi.json` export.

### Release v0.7.X: Automated Zero-Downtime SQLite Shadow-Database Migration Engine & Pre-Migration Snapshots
*Eliminates manual JSON export/re-import cutovers on schema upgrades by introducing an atomic, self-verifying shadow-database migration engine with automatic pre-migration snapshots and fail-safe rollback.*

- **Automated SQLite Drift Detection & Shadow-Database Migration Engine (`src/db/migration/`)**
  - *Problem:* OpenFareScraper relies on a greenfield `CREATE TABLE IF NOT EXISTS` schema (`src/db/schema.ts`), requiring manual Portable JSON Backup export, database reset, and re-import whenever columns, `CHECK` constraints, or tables change across releases—creating upgrade friction and risk of partial or broken schemas if a user upgrades the container directly.
  - *Proposed Solution:*
    1. Add `src/db/migration/` to compare `src/db/schema.ts` against the live `/app/data/openfarescraper.db` on startup using an ephemeral `:memory:` reference database to detect structural drift (missing/altered tables, columns, indexes, or `CHECK` constraints).
    2. Coordinate startup access with an exclusive `/app/data/.db_migration.lock` file guard to prevent concurrent migrations during rapid container restarts or overlapping CLI/process invocations.
    3. Rebuild `/app/data/openfarescraper.migrating.db` against the target schema via column-intersection copying and declarative row normalizers, copying AES-256-GCM encrypted secrets (`settings.proxyUrl`) verbatim without requiring decryption.

- **Automatic Pre-Migration Binary Snapshots & Admin Management UI**
  - *Problem:* Operators upgrading container images do not have an automatic point-in-time binary fallback captured immediately before a schema transition, nor a way to inspect, download, or prune pre-migration snapshots from the Admin Console.
  - *Proposed Solution:*
    1. Automatically capture a consistent `VACUUM INTO` binary snapshot at `/app/data/backups/openfarescraper-pre-v<version>-<timestamp>.db` (`0600` file permissions) prior to every migration, automatically pruning older files to retain the 5 most recent snapshots.
    2. Add authenticated admin endpoints (`GET /api/admin/backup/snapshots` to list snapshots; `GET` and `DELETE /api/admin/backup/snapshots/[filename]` with strict filename/path-traversal validation) guarded by `requireAdminAuth()`.
    3. Add an **Automatic Pre-Migration Snapshots** card under **Settings → Backup & Data** (`/settings/data`) to view, download, or delete retained snapshots.

- **Atomic Verification, Fail-Safe Rollback & Recovery Banner**
  - *Problem:* A failed or partially written schema migration could corrupt `openfarescraper.db` or allow incoming API scrapes to write against an inconsistent database state.
  - *Proposed Solution:*
    1. Execute `PRAGMA foreign_key_check` and `PRAGMA integrity_check` against `openfarescraper.migrating.db` before performing an atomic `fs.renameSync` swap over `openfarescraper.db`.
    2. On any validation or copy failure, abort safely—leaving the original `openfarescraper.db` untouched, pausing scrape execution so no writes occur against a drifted schema, and surfacing an authenticated recovery notice in `SystemBanners.tsx`.

- **Migration & Snapshot Regression Test Suite**
  - *Problem:* Automated schema rebuilds, lock contention, snapshot retention, and rollback paths are high-risk infrastructure that must be verified before release.
  - *Proposed Solution:*
    1. Add Vitest unit and API regression suites covering drift detection, lock guards, snapshot pruning, shadow migration, rollback safety, and admin snapshot routes in `tests/db/driftAndLock.test.ts`, `tests/db/snapshots.test.ts`, `tests/db/shadowMigration.test.ts`, and `tests/backup/autoSnapshotsApi.test.ts`.

- **Strictly Necessary FlightSentry Reference Files (6):**
  - `src/db/migration/` (drift detector, lock guard, shadow builder, and snapshot manager)
  - `src/db/index.ts`
  - `src/app/api/settings/backup/snapshots/route.ts`
  - `src/app/api/settings/backup/snapshots/[filename]/route.ts`
  - `src/components/settings/data/` (Automatic Pre-Migration Snapshots card)
  - `src/components/layout/SystemBanners.tsx`

### Release v0.7.X: Dependency Security Updates, Lockfile Enforcement (`npm ci`) & Clean OpenAPI Export
*Patches upstream framework advisories, enforces deterministic lockfile builds, and replaces custom VM OpenAPI script transpilation with `tsx`.*

- **Framework & WebAuthn Dependency Security Upgrades**
  - *Problem:* `package.json` pins `next` at `14.2.15` and `@simplewebauthn/{browser,server}` at `^11.0.0`, leaving resolved Next.js 14 security advisories unpatched and diverging from FlightSentry's tested dependency baselines (`next@14.2.35`, `@simplewebauthn/browser@^14.2.0`, `@simplewebauthn/server@^14.0.3`). Additionally, passkey registration and login option routes request `userVerification: 'preferred'` while verification enforces `requireUserVerification: true`, which can cause authenticators that skip UV on `'preferred'` to fail verification.
  - *Proposed Solution:*
    1. Update `next` (`14.2.15` → `14.2.35`), `@simplewebauthn/browser` (`^14.2.0`), and `@simplewebauthn/server` (`^14.0.3`) in `package.json`.
    2. Align `src/app/api/admin/passkeys/{register,login}/options/route.ts` to set `userVerification: 'required'` so option generation and `requireUserVerification: true` verification match.

- **Lockfile-Enforced `npm ci` & Standardized Docker Maintenance Scripts**
  - *Problem:* `Dockerfile` and `.github/workflows/export-openapi.yml` execute `npm install` without enforcing a committed `package-lock.json`, and the repository lacks FlightSentry's Docker-based maintenance scripts (`scripts/sync-lockfile.sh`, `scripts/test.sh`, `scripts/build.sh`) and `MAINTENANCE.md` runbook.
  - *Proposed Solution:*
    1. Generate and commit `package-lock.json` using the container Node 20 runtime via `scripts/sync-lockfile.sh`.
    2. Switch `.github/workflows/export-openapi.yml` (upgraded to `actions/checkout@v6` and `actions/setup-node@v6` with npm cache) and `Dockerfile` from `npm install` to `npm ci`.
    3. Add `scripts/test.sh` (verifying `npm ci --dry-run`, `npx tsc --noEmit --incremental false`, and tests), `scripts/build.sh`, and `MAINTENANCE.md`.

- **`tsx`-Driven OpenAPI Export & Prebuild/Version Hooks**
  - *Problem:* `scripts/export-openapi.mjs` manually transpiles `src/utils/openapi.ts` via `ts.transpileModule` and `vm.runInThisContext`, which breaks when the OpenAPI spec imports modular path or schema files, and `docs/openapi.json` is not automatically synchronized on `npm run build` or `npm version`.
  - *Proposed Solution:*
    1. Add `tsx` to `devDependencies`, replace `scripts/export-openapi.mjs` with `scripts/export-openapi.ts`, and wire `"openapi:export": "tsx scripts/export-openapi.ts"` into `"prebuild"`, `"pretest"`, and `"version": "npm run openapi:export && git add docs/openapi.json"` in `package.json`.

- **Strictly Necessary FlightSentry Reference Files (5):**
  - `package.json`
  - `scripts/sync-lockfile.sh`
  - `scripts/test.sh`
  - `scripts/build.sh`
  - `MAINTENANCE.md`

### Release v0.7.X: Multi-Stage Production `Dockerfile`, Unauthenticated `/api/health` & `.env.example`
*Hardens container image size, non-root entrypoint supervision, container liveness probes, and environment documentation.*

- **Multi-Stage `Dockerfile` & Standardized `docker-entrypoint.sh`**
  - *Problem:* The current single-stage `Dockerfile` ships `python3`, `make`, `g++`, and `libsqlite3-dev` inside the final runtime image, copies the full source tree alongside `.next/standalone`, and names the entrypoint `entrypoint.sh` instead of FlightSentry's `docker-entrypoint.sh`.
  - *Proposed Solution:*
    1. Refactor `Dockerfile` into a 3-stage `node:20-bookworm-slim` build (`deps` compiling `better-sqlite3` with `npm ci` → `builder` running `npm run build` → minimal `runner` with `tzdata`, `ca-certificates`, Playwright Chromium in `/ms-playwright`, `.next/standalone`, `.next/static`, `public`, `NODE_ENV=production`, `PORT=4001`, and `HOSTNAME=0.0.0.0`).
    2. Rename `entrypoint.sh` to `docker-entrypoint.sh`, ensuring `/app/data` and `/app/data/chrome-profile` ownership as root before dropping privileges to `node:node` via `setpriv`.

- **Unauthenticated `GET /api/health` Liveness Endpoint & Docker `HEALTHCHECK`**
  - *Problem:* `GET /api/v1/health` requires an `ofs_...` Bearer token, leaving Docker `HEALTHCHECK`, orchestrators, and CI container smoke tests without an unauthenticated SQLite liveness probe.
  - *Proposed Solution:*
    1. Add unauthenticated `GET /api/health` (`src/app/api/health/route.ts`) running `SELECT 1 AS ok` against SQLite and returning `{ status: 'ok', version }` (`200`, or `503` on error) with `Cache-Control: no-store`.
    2. Add a `HEALTHCHECK` instruction in `Dockerfile` polling `http://127.0.0.1:4001/api/health`, while keeping full quota/cooldown/announcement telemetry authenticated on `GET /api/v1/health`.

- **Complete `.env.example` & `docker-compose.yml` Environment Parity**
  - *Problem:* `.env.example` is empty, leaving `TZ`, `PORT`, `DATABASE_PATH`, `CHROME_PROFILE_PATH`, `TRUST_PROXY`, `COOKIE_SECURE`, `ENCRYPTION_SECRET`, `ADMIN_USERNAME`, and `ADMIN_PASSWORD` undocumented.
  - *Proposed Solution:*
    1. Document all supported environment variables and defaults in `.env.example` matching FlightSentry's format, and update `.dockerignore` to exclude `tests`, `vitest.config.ts`, and `*.tsbuildinfo`.

- **Strictly Necessary FlightSentry Reference Files (4):**
  - `Dockerfile`
  - `.dockerignore`
  - `.env.example`
  - `src/app/api/health/route.ts`

### Release v0.7.X: Vitest Unit/Regression Test Suite & Automated Multi-Arch CI/CD
*Establishes automated regression coverage and multi-architecture (`linux/amd64` & `linux/arm64`) Docker Hub publishing ahead of structural refactoring.*

- **Vitest Unit & Regression Test Suite**
  - *Problem:* OpenFareScraper has zero automated tests, leaving protobuf encoding/inspection, `ds:1` and `GetShoppingResults` parsing, multi-leg filtering, SSRF proxy validation, AES-256-GCM encryption, and JSON backup migrations unverified prior to code reorganization.
  - *Proposed Solution:*
    1. Add `vitest` to `devDependencies`, create `vitest.config.ts` with `@` path resolution, and update `initializeDatabase(targetDb?)` in `src/db/init.ts` so tests can initialize isolated `:memory:` SQLite databases.
    2. Create unit and regression suites under `tests/`:
       - `tests/scraper/urlBuilderAndTokenInspector.test.ts` — `buildGoogleFlightsUrl` (`tfs` field `25 = 1` + `tfu=EgYIABAAGAA`, multi-airport arrays) and `inspectShoppingResponse` (`f.req` `queryTuple[28] === 1`, explicit Basic exclusion vs. unfiltered baseline).
       - `tests/scraper/flightParserAndValidator.test.ts` — `extractDs1JsonFromHtml`, `parseStructuredPayload` multi-leg `RouteSegment` extraction, overnight date rollover, `maxLayoverMinutes`, `isValidItinerary`, `applyScrapeFilters` (`legs[]`, `bookingAirline`, `maxStops`, carrier filters), and `airline.ts` normalization.
       - `tests/security/cryptoAndSsrf.test.ts` — AES-256-GCM `encryptSecret`/`decryptSecret`, tamper detection, `hasEncryptionKeyMismatch()`, and `validateProxyUrl` blocking loopback, unspecified, link-local, IPv4-mapped IPv6, and cloud metadata targets.
       - `tests/backup/backupService.test.ts` — Scoped JSON export, legacy `v0.5.3` key remapping, unknown field stripping, `api_keys` SHA-256 hash upsert preservation, and `createSqliteSnapshotFile()` (`VACUUM INTO`).
       - `tests/db/schemaAndAuth.test.ts` — Greenfield SQLite `CHECK` constraints, `authenticateApiKey` timing-safe bearer verification, login lockout backoff, and `modalState` ref-counted scroll locking.
       - `tests/publicApi/openapi.test.ts` — Validates `docs/openapi.json` parses cleanly without conflict markers and matches `package.json` version and `buildOpenApiSpec()`.

- **Multi-Arch (`linux/amd64` & `linux/arm64`) Docker Smoke Test & Publish Workflow**
  - *Problem:* There is no GitHub Actions workflow to run Vitest, verify that the production container boots cleanly with Playwright Chromium, or publish multi-architecture images (`linux/amd64` and `linux/arm64`) to `thebronway/openfarescraper`.
  - *Proposed Solution:*
    1. Add `.github/workflows/docker-publish.yml` with three gated jobs (`test` → `smoke-test` → `publish`):
       - `test`: Runs `npm ci`, `npm test`, and `npm run build`.
       - `smoke-test`: Builds `openfarescraper:smoke`, boots the container with `--shm-size=1gb` and a mounted `/app/data` volume, polls `GET /api/health` until HTTP `200` `{"status":"ok"}`, and checks container logs for startup errors.
       - `publish`: Uses QEMU + Docker Buildx to build and push `linux/amd64,linux/arm64` images to `thebronway/openfarescraper` (`{{version}}` and `latest`) on `v*.*.*` tags and `workflow_dispatch`.

- **Strictly Necessary FlightSentry Reference Files (4):**
  - `vitest.config.ts`
  - `.github/workflows/docker-publish.yml`
  - `tests/publicApi/openapi.test.ts`
  - `tests/backup/backupService.test.ts`

### Release v0.7.X: FlightSentry Code-Pattern, URL-State, `*Db` & Spec-Driven `/api-docs` Alignment
*Aligns internal routing, server auth helpers, database module conventions, and OpenAPI documentation rendering so OpenFareScraper's code structure matches FlightSentry.*

- **Shared `?wizard=<step>` Setup Wizard URL State (`useWizardUrlState`)**
  - *Problem:* OpenFareScraper drives onboarding via `/dashboard/onboarding/[step]` routes on Dashboard and a local `showSetupWizard` boolean in `SettingsForm.tsx`, whereas FlightSentry standardized onto `?wizard=<step>` across both `/dashboard` and `/settings/[tab]`.
  - *Proposed Solution:*
    1. Port `src/hooks/useWizardUrlState.ts` (and `tests/utils/wizardUrlState.test.ts`) so `OnboardingModal` opens, navigates steps, persists across refreshes, and handles browser Back/Forward via `?wizard=<step>` on both `/dashboard` and `/settings/[tab]`.
    2. Update `src/app/dashboard/page.tsx` first-run redirect and legacy `/dashboard/onboarding` routes to redirect to `/dashboard?wizard=<step>`.

- **Centralized `requireServerAuth()`, Deduplicated Helpers & Encryption Mismatch Banner**
  - *Problem:* Protected pages (`dashboard/layout.tsx`, `settings/layout.tsx`, `guide/page.tsx`, `help/page.tsx`, `api-docs/page.tsx`) duplicate raw cookie reads and redirects; `sanitizeRedirectPath` is defined in both `src/utils/auth.ts` and `src/utils/redirect.ts`; `isSafeHttpUrl` is duplicated inline in `SystemBanners.tsx` and `SafeRichText.tsx`; `tailwind.config.js` uses narrower content globs than FlightSentry; and `SystemBanners.tsx` does not surface `hasEncryptionKeyMismatch()` when `proxyUrl` decryption fails.
  - *Proposed Solution:*
    1. Add `src/services/auth/serverSession.ts` (`requireServerAuth(nextPath?)`) and `src/utils/url.ts` (`isSafeHttpUrl`), remove `src/utils/redirect.ts` duplication, and update `tailwind.config.js` `content` to `["./src/**/*.{js,ts,jsx,tsx,mdx}"]`.
    2. Expose `encryptionKeyMismatch: hasEncryptionKeyMismatch()` in `UpdateBannerStatus` and render the `amber` Encryption Key Mismatch warning banner in `SystemBanners.tsx` matching FlightSentry.

- **Spec-Driven `/api-docs` (`specToEndpoints.ts`)**
  - *Problem:* `src/components/apiDocs/ApiReferenceViewer.tsx` hardcodes a duplicate `ENDPOINTS` constant with a `__FUTURE_DATE__` string-replacement hack instead of reading from the OpenAPI 3.1 specification.
  - *Proposed Solution:*
    1. Enrich the OpenAPI 3.1 spec with complete request/response schemas (`ScrapeRequest`, `ScrapeLegInput`, `ScrapeResponse`, `RouteItinerary`, `HealthResponse`) and examples.
    2. Add `src/components/apiDocs/specToEndpoints.ts` and pass derived `endpoints` from `src/app/api-docs/page.tsx` (`buildOpenApiSpec()`) into `ApiReferenceViewer.tsx`.

- **Standardized `*Db` Data-Access Objects (`src/db/`)**
  - *Problem:* FlightSentry encapsulates table queries inside `*Db` objects (`settingsDb`, `authDb`, `apiKeysDb`, `logsDb`, `releaseSyncDb`), whereas OpenFareScraper exports loose functions across 10 separate `src/db/` files (`authConfig.ts`, `sessions.ts`, `passkeys.ts`, `loginAttempts.ts`, etc.).
  - *Proposed Solution:*
    1. Refactor `src/db/` exports onto FlightSentry's `*Db` object convention (`settingsDb`, `authDb` consolidating `authConfig`/`sessions`/`passkeys`/`loginAttempts`, `apiKeysDb`, `logsDb`, `releaseSyncDb`) and update callers across routes, services, and tests.

- **Strictly Necessary FlightSentry Reference Files (5):**
  - `src/hooks/useWizardUrlState.ts`
  - `src/services/auth/serverSession.ts`
  - `src/components/apiDocs/specToEndpoints.ts`
  - `src/components/layout/SystemBanners.tsx`
  - `src/db/auth.ts`

### Release v0.8.X: Monolithic Breakups & Canonical Folder Reorganization
*Decomposes oversized scraper, component, type, and validation monoliths into `DESIGN_GUIDE.md` v1.7 domain folders, guarded by the Vitest suite.*

- **Component, Type, Validation & Auth Service Folder Reorganization**
  - *Problem:* Root `src/components/` contains 7 loose files (`Navbar.tsx`, `Footer.tsx`, `SystemBanners.tsx`, `EngineStatusCard.tsx`, `ApiUsageCard.tsx`, `LiveTestScrapeCard.tsx` [425 lines], `ScrapeLogsCard.tsx`); `src/types/index.ts` (267 lines) and `src/utils/validation.ts` (340 lines) are monolithic; auth helpers are split across `src/utils/{auth,apiKeyAuth,webauthn}.ts` and `src/services/auth/`; OpenAPI lives in `src/utils/openapi.ts`; `updateChecker.ts` lives in `src/utils/`; and multi-line imports appear across backend files.
  - *Proposed Solution:*
    1. Move `Navbar.tsx`, `Footer.tsx`, and `SystemBanners.tsx` into `src/components/layout/`, and move `EngineStatusCard.tsx`, `ApiUsageCard.tsx`, `LiveTestScrapeCard.tsx`, and `ScrapeLogsCard.tsx` into `src/components/dashboard/` (splitting `LiveTestScrapeCard.tsx` into `LiveTestScrapeCard.tsx`, `TestScrapeForm.tsx`, and `useLiveTestScrape.ts`).
    2. Consolidate auth logic under `src/services/auth/` (`apiGuard.ts`, `apiKeys.ts`, `password.ts`, `proxyHeaders.ts`, `rateLimit.ts`, `serverSession.ts`, `session.ts`, `webauthn.ts`), move `src/utils/updateChecker.ts` to `src/services/githubSync.ts`, and modularize `src/utils/openapi.ts` into `src/services/publicApi/spec/{index,types,paths,schemas}.ts`.
    3. Split `src/types/` into `{scrape,settings,auth,updates,index}.ts`, split `src/utils/validation/` into `{common,scrape,settings,auth,index}.ts`, and collapse all multi-line named imports to single-line imports repo-wide.

- **Scraper Engine Decomposition (`src/scraper/` → `src/services/scraper/`)**
  - *Problem:* `src/scraper/` sits outside `src/services/` and bundles navigation retry loops, XHR response interception, low-level protobuf wire decoding, `ds:1`/`GetShoppingResults` tuple extraction, DOM card fallback scraping, and leg/carrier filtering into three large monoliths: `googleFlightsScraper.ts` (585 lines), `flightParser.ts` (559 lines), and `shoppingTokenInspector.ts` (373 lines).
  - *Proposed Solution:*
    1. Relocate `src/scraper/` to `src/services/scraper/` and decompose into focused single-responsibility modules under ~200 lines each:
       - `browserManager.ts` (persistent Chromium context, CDP Client Hints, cookie seeding, disk cache pruning)
       - `queueManager.ts` (serial FIFO queue & randomized jitter)
       - `rateLimiter.ts` (pre-scrape allowance & upstream block/CAPTCHA inspection)
       - `urlBuilder.ts` (isomorphic `tfs` + `tfu` protobuf URL encoder)
       - `protoDecoder.ts` (low-level varint and length-delimited protobuf wire reader)
       - `shoppingTokenInspector.ts` (`f.req` and query-state token Basic Economy exclusion checks)
       - `fareTierGuard.ts` (rendered UI `exclude Basic` verification & DOM card filter)
       - `structuredParser.ts` (`extractDs1JsonFromHtml` & `GetShoppingResults` tuple parser)
       - `domParser.ts` (`parseItinerariesFromDom` fallback)
       - `itineraryValidator.ts` & `itineraryFilter.ts` (`deduplicateItineraries` & `applyScrapeFilters` stop/carrier/leg matching)
       - `navigationRunner.ts` (Playwright response listener, consent dismissal, `"View more flights"` expansion, and retry loop)
       - `index.ts` (`executeQueuedScrape` entry orchestrator, North America fallback, and `logsDb` recording)

- **Strictly Necessary FlightSentry Reference Files (3):**
  - `src/services/publicApi/spec/index.ts`
  - `src/utils/validation/index.ts`
  - `src/types/index.ts`

### Release v0.9.X: Paired Sister-App Field Testing & Final Pre-Launch Polish
- **End-to-End FlightSentry + OpenFareScraper Homelab Dogfooding**
  - *Problem:* Live multi-day testing of the refactored scraper alongside FlightSentry across multi-stop scrapes, proxy rotation, remote pause/cooldown failover (`429`/`503`), reverse-proxy passkeys, multi-arch (`amd64`/`arm64`) containers, and mobile viewports can surface subtle edge cases ahead of public launch.
  - *Proposed Solution:*
    1. Buffer release for paired homelab field-test remediations across `OpenFareScraper` and `FlightSentry`.
    2. Bump `OPENFARESCRAPER_MIN_VERSION` and `OPENFARESCRAPER_RECOMMENDED_VERSION` in FlightSentry's `src/utils/openFareScraperVersion.ts`, and finalize `README.md` badges, quickstart guide, and updated product screenshots.

- **Strictly Necessary FlightSentry Reference Files (1):**
  - `src/utils/openFareScraperVersion.ts`