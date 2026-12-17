# OpenFareScraper Roadmap

*Last updated: 2026-12-17*  
*Current Version: v0.6.9*

## Overview
Tracks planned features, improvements, and technical debt for OpenFareScraper.

### Release v0.7.0: Automated Zero-Downtime SQLite Shadow-Database Migration Engine & Pre-Migration Snapshots
*Eliminates manual JSON export/re-import cutovers on schema upgrades by introducing an atomic, self-verifying shadow-database migration engine with automatic pre-migration snapshots and fail-safe rollback.*

- **Automated SQLite Drift Detection & Shadow-Database Migration Engine**
  - *Problem:* OpenFareScraper relies on a greenfield schema initializer that only creates missing tables, requiring manual Portable JSON Backup export, database reset, and re-import whenever columns, `CHECK` constraints, or tables change across releases—creating upgrade friction and risking partial or broken schemas if a user upgrades the container directly.
  - *Proposed Solution:*
    1. Compare the target schema against the live SQLite database on startup using an ephemeral in-memory reference database to detect structural drift (missing or altered tables, columns, indexes, or constraints).
    2. Coordinate startup access with an exclusive migration lock guard so rapid container restarts or overlapping invocations cannot run concurrent migrations.
    3. Rebuild a shadow database against the target schema using column-intersection copying and row normalizers, preserving AES-256-GCM encrypted secrets verbatim without requiring decryption.

- **Automatic Pre-Migration Binary Snapshots & Admin Management UI**
  - *Problem:* Operators upgrading container images do not have an automatic point-in-time binary fallback captured immediately before a schema transition, nor a way to inspect, download, or prune pre-migration snapshots from the Admin Console.
  - *Proposed Solution:*
    1. Automatically capture a consistent binary snapshot (`VACUUM INTO`) with restricted permissions prior to every migration, pruning older snapshots to retain only the most recent 5.
    2. Expose authenticated admin endpoints to list, download, and delete retained pre-migration snapshots with strict filename and path-traversal validation.
    3. Add an **Automatic Pre-Migration Snapshots** management card under **Settings → Backup & Data**.

- **Atomic Verification, Fail-Safe Rollback & Recovery Banner**
  - *Problem:* A failed or partially written schema migration could corrupt the live database or allow incoming API scrapes to write against an inconsistent database state.
  - *Proposed Solution:*
    1. Run SQLite foreign-key and integrity checks against the rebuilt shadow database before atomically swapping it into place.
    2. On any validation or copy failure, abort without modifying the live database, pause scrape execution to prevent writes against a drifted schema, and display an authenticated recovery notice in the global system banners.

- **Migration & Snapshot Regression Test Suite**
  - *Problem:* Automated schema rebuilds, lock contention, snapshot retention, and rollback paths are high-risk infrastructure that must be verified before release.
  - *Proposed Solution:*
    1. Add automated unit and API regression tests covering drift detection, lock contention, snapshot pruning, shadow migration, rollback safety, and admin snapshot management endpoints.

### Release v0.7.1: Breaking Legacy Compatibility Removal & Codebase Cleanup
*Removes pre-v0.6.3 backward-compatibility shims across public API contracts, backup importers, and internal helpers once FlightSentry enforces `v0.7.1` as its minimum required OpenFareScraper version.*

- **Public REST API Legacy Alias & Shim Removal (`/api/v1/*`)**
  - *Problem:* To avoid breaking older FlightSentry builds during the `v0.6.x` dual-engine transition, `GET /api/v1/health` and `POST /api/v1/scrape` retain legacy single-engine top-level fields and compatibility fallbacks alongside the newer dual-engine telemetry and multi-date fields, duplicating contract surface area and complicating maintenance.
  - *Proposed Solution:*
    1. Remove deprecated single-engine compatibility aliases from the public health and scrape endpoints, shared scrape types, and the OpenAPI 3.1 specification.
    2. Standardize all `/api/v1/*` request and response payloads strictly onto the canonical dual-engine, multi-date, per-person pricing schema.

- **Legacy Backup Import Remapping & Dead-Code Cleanup**
  - *Problem:* The portable backup importer and supporting modules still carry legacy `v0.5.3`–`v0.6.2` key remappers (such as unprefixed jitter/quota/cooldown keys and renamed sync/session keys) and deprecated compatibility branches that accumulate complexity over time.
  - *Proposed Solution:*
    1. Remove pre-v0.6.3 JSON backup field remappers and legacy schema shims from the backup import service and types.
    2. Audit and delete remaining dead code, unused fallback branches, and compatibility wrappers, updating automated tests to target the clean `v0.7.1` contract.

- **Coordinated FlightSentry Minimum Version Enforcement**
  - *Problem:* Breaking contract cleanup must not silently fail against outdated companion clients.
  - *Proposed Solution:*
    1. Coordinate with FlightSentry to bump its minimum required OpenFareScraper version to `v0.7.1` so incompatible older instances fail fast with a clear upgrade prompt.

### Release v0.7.2: Dependency Security Upgrades, Node.js 22 LTS, Multi-Stage Container Hardening & Liveness Probe
*Patches upstream framework and WebAuthn advisories, upgrades the container runtime to Node.js 22 LTS with `--no-shell` Chromium, shrinks and hardens the production container image, adds an unauthenticated liveness probe, and completes operational documentation.*

- **Framework, WebAuthn & Playwright/Node.js 22 LTS Upgrades**
  - *Problem:* The project pins Next.js 14 and `@simplewebauthn` to older versions, leaving resolved Next.js 14 security advisories unpatched and diverging from FlightSentry's tested dependency baselines. Additionally, passkey registration and login option endpoints request `userVerification: 'preferred'` while verification enforces `requireUserVerification: true`, which can cause authenticators that skip user verification to fail login or enrollment. Finally, the container and Docker helper scripts pin `node:20-bookworm-slim`, capping Playwright at `1.64.1` because Playwright `1.65+` dropped Node.js 20 support, risking future Chromium version drift against upstream flight providers.
  - *Proposed Solution:*
    1. Upgrade Next.js and `@simplewebauthn` browser/server packages to current patched baselines and align passkey option generation to request `userVerification: 'required'` so option generation and verification match.
    2. Upgrade the container base image and Docker helper scripts (`scripts/test.sh`, `scripts/sync-lockfile.sh`) to `node:22-bookworm-slim`, bump Playwright to current stable, and resynchronize `package-lock.json` inside Docker.

- **Multi-Stage Production Container Build, `--no-shell` Chromium & Standardized Entrypoint**
  - *Problem:* The current single-stage container build ships native build compilers and development headers inside the final runtime image, retains the full source tree alongside the standalone output, installs the unused `chromium-headless-shell` binary alongside full Chromium, and uses a non-standard entrypoint naming convention compared to FlightSentry.
  - *Proposed Solution:*
    1. Refactor the container build into a 3-stage pipeline (dependency compilation → application build → minimal non-root runtime image with standalone artifacts only) and install Chromium with `npx playwright install --with-deps --no-shell chromium` so `chromium-headless-shell` is never bundled or accidentally invoked.
    2. Standardize the container entrypoint to prepare persistent data and browser profile ownership before dropping privileges to the non-root runtime user.

- **Unauthenticated Container Liveness Endpoint & Healthcheck**
  - *Problem:* `GET /api/v1/health` requires an authenticated `ofs_...` API key, leaving Docker healthchecks, orchestrators, and CI container smoke tests without an unauthenticated SQLite liveness probe.
  - *Proposed Solution:*
    1. Add an unauthenticated `GET /api/health` liveness endpoint that verifies SQLite responsiveness and returns minimal status and version metadata with `Cache-Control: no-store`.
    2. Wire a native container healthcheck to poll `GET /api/health`, while keeping full dual-engine quota, cooldown, and announcement telemetry authenticated on `GET /api/v1/health`.

- **Environment Variable Reference & Maintenance Runbook**
  - *Problem:* The environment configuration template is empty, leaving supported runtime variables (`TZ`, `PORT`, `DATABASE_PATH`, `CHROME_PROFILE_PATH`, `TRUST_PROXY`, `COOKIE_SECURE`, `ENCRYPTION_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`) undocumented, and the repository lacks a standardized developer maintenance runbook.
  - *Proposed Solution:*
    1. Populate the environment variable template with all supported options and defaults, and add a concise Docker-only maintenance runbook covering lockfile sync, testing, and builds.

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