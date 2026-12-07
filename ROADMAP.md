# OpenFareScraper Roadmap

*Last updated: 2026-12-06*  
*Current Version: v0.5.2*

## Overview
This roadmap brings **OpenFareScraper** to architectural, security, database, and UI/UX parity with **FlightSentry** and `DESIGN_GUIDE.md` v1.5. Releases are sequenced so portable Backup & Restore lands *before* the greenfield SQLite schema cutover, followed by security hardening, zero-flash SSR/UI alignment, the Guided Onboarding Wizard, live diagnostics, modular breakups, in-app documentation, and multi-arch CI/CD.

### Release v0.5.3: Portable Backup, Restore & SQLite Snapshots (Pre-Migration Safety Net)
*Sequenced first so existing guardrail settings, outbound proxy URLs, and SHA-256 API key hashes (`ofs_...`) can be exported before the v0.5.4 greenfield schema reset, then imported cleanly without breaking connected FlightSentry instances.*

- **AES-256-GCM Secret Encryption Utility & Proxy Encryption Support**
  - *Problem:* `src/db/settings.ts` stores `settings.proxyUrl` (which frequently contains `http://username:password@host:port` credentials) in plaintext in SQLite, and OpenFareScraper has no encryption utility or key-mismatch detection.
  - *Proposed Solution:* Create `src/services/crypto.ts` implementing AES-256-GCM (`v1:<24-hex-iv>:<32-hex-authTag>:<hex-ciphertext>`) keyed via `crypto.scryptSync` from `process.env.ENCRYPTION_SECRET` (>= 16 chars) or an auto-generated `0600` `/app/data/.encryption_key` file, plus `encryptIfPlaintext()`, `decryptIfEncrypted()`, and `hasEncryptionKeyMismatch()`. Centralize `/app/data` and `DATABASE_PATH` resolution in `src/utils/dataDir.ts`.

- **Portable JSON Backup Export, Schema-Tolerant Import & Binary `.db` Snapshots**
  - *Problem:* OpenFareScraper has no backup/restore endpoints or UI (`Settings` only has `general`, `guardrails`, and `security` in `src/components/settings/settingsTabs.ts`), making it impossible to migrate settings and active `api_keys` across schema resets or container hosts without manually copying raw WAL files or re-minting FlightSentry API keys.
  - *Proposed Solution:*
    1. Create `src/services/backup/` (`types.ts`, `exportBackup.ts`, `importBackup.ts`) supporting `format: 'openfarescraper-backup'` (`schemaVersion: 1`) with selectable scopes:
       - `settings`: Guardrail numbers (`minJitterMs`, `maxJitterMs`, `settleDelayMs`, `maxRequestsPerHour`, `maxRequestsPerDay`, `cooldownMinutes`, `browserRecycleScrapes`), `sessionTtlDays`, and `updateCheckEnabled`.
       - `secrets`: Decrypted `proxyUrl` (with a plaintext credential warning modal before download).
       - `apiKeys` & `logs`: Active/revoked `api_keys` rows (`name`, `keyPrefix`, `keyHash`, `createdAt`, `lastUsedAt`, `revokedAt`, `totalRequests`—preserving SHA-256 hashes so FlightSentry stays connected!) and optional `scrape_logs`.
    2. Build `importBackupJson()` inside a single `db.transaction()` that inspects `PRAGMA table_info(...)` dynamically, strips retired/unknown legacy columns, applies schema defaults for missing columns, re-encrypts `proxyUrl` with the active key, and upserts `api_keys` by `keyHash` without touching admin passwords or passkeys.
    3. Add `createSqliteSnapshotFile()` using `VACUUM INTO` to a temp file for consistent live WAL binary backups.
    4. Expose `GET /api/admin/backup`, `POST /api/admin/backup` (10 MB cap), and `GET /api/admin/backup/sqlite`, and add a 4th Settings tab (`Backup & Data` at `/settings/data`) with `JsonExportCard`, `JsonImportCard`, `PlaintextSecretWarningModal`, and `SqliteSnapshotCard`.

- **Strictly Necessary FlightSentry Reference Files (3):**
  - `src/services/crypto.ts` (for identical `v1:` AES-256-GCM payload format and `.encryption_key` handling)
  - `src/components/common/ModalShell.tsx` & `src/components/common/modalState.ts` (needed to render `PlaintextSecretWarningModal` cleanly without `SettingsModalPortal`)
  - `src/components/settings/data/JsonExportCard.tsx` & `src/components/settings/data/JsonImportCard.tsx` (for exact card layout, scope checkboxes, and import preview badges)

### Release v0.5.4: Greenfield SQLite Schema Reset & Security Boundary Hardening
*With v0.5.3 backups available, remove all legacy `ALTER TABLE` technical debt, split the overloaded `settings` table, and close SSRF, CSRF, proxy-spoofing, and WebAuthn gaps.*

- **Greenfield SQLite Schema & Removal of All `ALTER TABLE` Migrations**
  - *Problem:* `src/db/init.ts` runs 12 sequential `PRAGMA table_info` + `ALTER TABLE ... ADD COLUMN` blocks and backfills on startup. Meanwhile, `src/db/schema.ts` crams scraper guardrails, admin authentication (`adminUsername`, `adminPasswordHash`, `sessionSecret`, `sessionTtlDays`), and GitHub sync state (`updateCheckEnabled`, `lastUpdateCheckAt`, `latestVersion`, `cachedAnnouncements`, `dismissed*`) into one 25-column `settings` table with almost zero SQLite `CHECK` constraints.
  - *Proposed Solution:* Delete all `ALTER TABLE` blocks in `src/db/init.ts` and replace `src/db/schema.ts` with a clean greenfield schema seeded via `INSERT OR IGNORE`:
    - `settings` (`id = 1`): `minJitterMs`, `maxJitterMs`, `settleDelayMs`, `maxRequestsPerHour`, `maxRequestsPerDay`, `cooldownMinutes`, `browserRecycleScrapes`, `circuitBreakerUntil`, `circuitBreakerReason`, `globalPaused IN (0,1)`, `globalPausedAt`, encrypted `proxyUrl`, `githubSyncEnabled IN (0,1)`, `onboardingCompleted IN (0,1)`, `updatedAt`, with `CHECK (maxJitterMs >= minJitterMs)` and `CHECK (maxRequestsPerDay >= maxRequestsPerHour)`.
    - `auth_config` (`id = 1`): `username`, `passwordHash`, `passwordSalt`, `sessionDurationDays BETWEEN 1 AND 365`, `updatedAt` (retiring unused `sessionSecret` column since sessions use SHA-256 `tokenHash` rows in `admin_sessions`).
    - `release_sync_state` (`id = 1`): `latestVersion`, `announcementsJson CHECK (json_valid(announcementsJson))`, `lastCheckedAt`, `lastSyncStatus IN ('never','ok','offline','error')`, `dismissedUpdateVersion`, `dismissedUpdateUntil`, `dismissedAnnouncementIds CHECK (json_valid(dismissedAnnouncementIds))`.
    - `auth_login_attempts`: `ipAddress PRIMARY KEY`, `failedCount >= 0`, `lockedUntil`, `lastAttemptAt`.
    - `scrape_logs`: Add `CHECK (status IN ('Success','SoldOut','RateLimited','Paused','Error'))`, `CHECK (durationMs >= 0)`, and composite index `idx_scrape_logs_queried_id ON scrape_logs(queriedAt DESC, id DESC)`. Update `importBackupJson()` from `v0.5.3` so legacy `v0.5.3` JSON backups map `sessionTtlDays` → `auth_config.sessionDurationDays` and `updateCheckEnabled` → `settings.githubSyncEnabled`.

- **Proxy SSRF Validation, `TRUST_PROXY` Gate, SQLite Login Rate Limits, CSRF & WebAuthn Fixes**
  - *Problem:*
    1. `isValidProxyUrl()` in `src/utils/validation.ts` allows `http://127.0.0.1:...`, `localhost`, `[::1]`, and cloud metadata IPs (`169.254.169.254`, `100.100.100.200`, `fd00:ec2::254`).
    2. `getClientIp()` (`src/utils/auth.ts`) and `resolveWebAuthnContext()` (`src/utils/webauthn.ts`) unconditionally trust `X-Forwarded-For`, `X-Real-IP`, `X-Forwarded-Host`, and `X-Forwarded-Proto`, letting direct clients spoof IPs to bypass login rate limits or spoof WebAuthn RP IDs.
    3. `loginAttempts` in `src/utils/auth.ts` is an in-memory `Map` wiped on restart and not enforced on password-change attempts in `/api/admin/settings`.
    4. `/api/admin/*` state-changing routes (`POST`/`PUT`/`PATCH`/`DELETE`) lack `Origin`/`Referer`/`Sec-Fetch-Site` and `Content-Type: application/json` validation, and lack `Cache-Control: no-store` headers.
    5. `passkeys/register/verify` and `passkeys/login/verify` pass `requireUserVerification: false` instead of `true`, and `webauthn_challenges` has no row cap.
    6. `.github/announcements.json` has `"active": true` on 5 example banners (displaying fake security warnings on live instances!), and `next.config.js` is missing `Content-Security-Policy` and uses `Referrer-Policy: same-origin` + deprecated `swcMinify: true`.
  - *Proposed Solution:*
    1. Create `src/utils/ssrfValidation.ts` blocking loopback, unspecified (`0.0.0.0`/`::`), link-local (`169.254.0.0/16`, `fe80::/10`), IPv4-mapped IPv6 (`::ffff:...`), and cloud metadata hosts in `proxyUrl` validation while permitting private LAN and Docker container proxy hostnames.
    2. Gate all `X-Forwarded-*` / `X-Real-IP` header reads behind `TRUST_PROXY=true` (`src/services/auth/proxyHeaders.ts`).
    3. Replace the in-memory `loginAttempts` `Map` with SQLite `auth_login_attempts` (4 free attempts, exponential lockout from 30s to 15m, 7-day auto-pruning) across login, passkey verify, and credential updates. Return `403` or `400` JSON on wrong `currentPassword` in `/api/admin/settings` so `AdminCredentialsCard.tsx` can delete its `content-type` header inspection hack.
    4. Add a shared `requireAdminAuth(req)` guard enforcing `Origin`/`Referer`/`Sec-Fetch-Site` same-origin checks + `Content-Type: application/json` on mutations, and attach `Cache-Control: no-store` to all `/api/admin/*` and `/api/v1/*` responses.
    5. Set `requireUserVerification: true` in WebAuthn registration/login verification and cap `webauthn_challenges` to the 25 newest rows.
    6. Set `"active": false` on all example entries in `.github/announcements.json`, remove `swcMinify` in `next.config.js`, add `Content-Security-Policy: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'"`, and set `Referrer-Policy: 'strict-origin-when-cross-origin'`.

- **Atomic Log Pruning & Graceful Playwright/SQLite Shutdown**
  - *Problem:* `insertScrapeLog()` runs 3 separate SQL statements outside a transaction and prunes via `WHERE id NOT IN (SELECT id ...)` subquery; `SIGTERM`/`SIGINT` kills Chromium and SQLite abruptly without checkpointing WAL.
  - *Proposed Solution:* Wrap `insertScrapeLog()` + `api_keys.totalRequests` increment + `OFFSET 500` indexed `(queriedAt, id)` threshold delete inside `db.transaction()`. Add `closeBrowserContext()` in `browserManager.ts`, `closeDb()` (`PRAGMA wal_checkpoint(TRUNCATE)`) in `src/db/index.ts`, and `src/instrumentation.ts` (`experimental.instrumentationHook = true`) to close Chromium and SQLite cleanly on `SIGTERM`/`SIGINT`.

- **Strictly Necessary FlightSentry Reference Files (2):**
  - `src/utils/ssrfValidation.ts` (for exact IPv4/IPv6/mapped-IPv6 loopback & cloud metadata block rules)
  - `src/services/auth/apiGuard.ts` (specifically `validateInternalMutationRequest` for exact `Origin`/`Referer`/`Sec-Fetch-Site` CSRF behavior)

### Release v0.5.5: Zero-Flash SSR Hydration & 1:1 Sister-App UI/UX Alignment
*Eliminates every React mount/tab/clock/modal flash and aligns all visual chrome, typography, inputs, and touch targets to `DESIGN_GUIDE.md` v1.5.*

- **Eliminate React Mount Flashes in RootLayout, Navbar, SystemBanners, Clock & Settings Tabs**
  - *Problem:*
    1. `src/app/layout.tsx` wraps children in `next-themes` `<ThemeProvider>` and renders `<Navbar />` and `<SystemBanners />` with zero server-preloaded props. On every page load or refresh, `Navbar` mounts blank (`authenticated = false`, `settings = null`) and pops in links/status badges after `/api/admin/auth` resolves; `SystemBanners` pops in after `/api/admin/updates` (which also awaits `syncUpdatesFromGitHub(false)` synchronously on `GET`, stalling up to 5s!).
    2. `SystemTimezoneCard.tsx` initializes `currentTime` to `''` and renders `"Resolving clock..."` on SSR before `useEffect` runs, flashing text on mount and ticking every 1s even behind open modals.
    3. `/settings/[tab]/page.tsx` has no `settings/layout.tsx`, and `SettingsForm.tsx` calls `router.push('/settings/' + nextTab)` on tab clicks—triggering a full server RSC fetch and card flash on every tab switch.
    4. `CreateApiKeyModal.tsx` uses `SettingsModalPortal.tsx`'s two-pass `mounted` state (`useState(false)` → `useEffect`), lacks `scrollbar-gutter: stable` + `paddingRight` compensation (causing horizontal layout jump when scrollbars hide), and uses a deprecated `document.execCommand('copy')` textarea hack.
  - *Proposed Solution:*
    1. Uninstall `next-themes`, remove `<ThemeProvider>` from `src/app/layout.tsx`, and add `html { scrollbar-gutter: stable; }` and `html, body { overflow-x: clip; }` to `src/app/globals.css`.
    2. Preload `initialAuth` (`authenticated`, `settings`, `usage`) and `initialUpdateStatus` (`buildUpdateBannerStatus()`) directly in `RootLayout` (`src/app/layout.tsx`) and pass them into `<Navbar />`, `<SystemBanners />`, and `<Footer />` so initial HTML renders complete with zero client pop-in. Change `GET /api/admin/updates` to fire `void syncUpdatesFromGitHub(false)` non-blockingly and replace `JSON.stringify` comparison in `SystemBanners.tsx` with a shallow equality helper.
    3. Move `SettingsForm` into `src/app/settings/layout.tsx` backed by server-side `preloadSettingsData()`, make `src/app/settings/[tab]/page.tsx` validate the tab param and return `null`, and switch `SettingsForm` tab clicks to `window.history.pushState(null, '', '/settings/' + nextTab)` with a `popstate` listener for zero-latency tab switching.
    4. Initialize `SystemTimezoneCard` state synchronously (`useState(() => formatConfiguredClock(timezone))`) with `suppressHydrationWarning`, and subscribe to `subscribeModalState()` to pause the 1s timer while any modal is open.
    5. Migrate `CreateApiKeyModal.tsx` onto `ModalShell` (`tier="tier2"`), delete `SettingsModalPortal.tsx`, and use `navigator.clipboard.writeText` cleanly.

- **Sister-App Component & Auto-Save Parity (`DESIGN_GUIDE.md` v1.5)**
  - *Problem:*
    1. `GuardrailsTab` and `OutboundProxyCard` require manual form submission buttons (and a "Remove configured proxy on save" checkbox) instead of FlightSentry's instant blur/toggle `PATCH` auto-save + `FloatingToast`.
    2. `ActiveSessionsCard`, `ApiAuthBar`, and `LiveTestScrapeCard` use raw `<select>` tags instead of `SettingsSelect`; `Footer`, `AppVersionSupportCard`, and `SystemBanners` use ad-hoc version spans instead of `VersionPill`; `Navbar` inactive links lack border hover transitions; and `LoginForm` uses `text-xl` instead of `text-2xl`, raw `<img>` tags instead of `next/image`, and lacks HTTP/raw-IP WebAuthn passkey guidance (`PasskeyLoginButton`).
    3. `DESIGN_GUIDE.md` is stuck on v1.1 (with `{BT}` artifacts and `placeholder-zinc-500`), `public/favicon/site.webmanifest` has blank `""` names, `#ffffff` colors, and broken icon paths, and `< sm` icon buttons in `LoginForm`, `AdminCredentialsCard`, and `PasskeysCard` are smaller than `44x44px`.
  - *Proposed Solution:*
    1. Update `DESIGN_GUIDE.md` to v1.5 and fix `public/favicon/site.webmanifest` (`"name": "OpenFareScraper"`, `"short_name": "OpenFareScraper"`, `"theme_color": "#0f0f11"`, `"background_color": "#1c1c1e"`, `/favicon/android-chrome-...` paths).
    2. Port `FloatingToast.tsx` + `useToast.ts`, `SettingsSelect.tsx`, `MaskedSecretInput.tsx`, and `VersionPill.tsx`.
    3. Add `PATCH /api/admin/settings` for partial updates (`diffSettingsPatch`), converting `OutboundProxyCard` (using `MaskedSecretInput` with 1-click `X` clear) and `GuardrailsTab` inputs to commit on blur/Enter (plus 1-click **Restore Defaults**) with `FloatingToast` confirmation.
    4. Align `Navbar.tsx`, `Footer.tsx` (`VersionPill` linking to `/settings/general` + right-aligned links), and `LoginForm.tsx` (`next/image`, `text-2xl` `h1`, extracted `PasskeyLoginButton.tsx` with HTTP/IP notices), replace all `placeholder-zinc-500` with `placeholder-slate-500`, and enforce `min-h-[44px] min-w-[44px]` on all `< sm` buttons.

- **Strictly Necessary FlightSentry Reference Files (6):**
  - `DESIGN_GUIDE.md` (v1.5)
  - `src/components/common/FloatingToast.tsx` & `src/hooks/useToast.ts`
  - `src/components/common/VersionPill.tsx`
  - `src/components/settings/shared/MaskedSecretInput.tsx` & `src/components/settings/shared/SettingsSelect.tsx`
  - `src/components/layout/Navbar.tsx` & `src/components/layout/Footer.tsx`
  - `src/components/auth/PasskeyLoginButton.tsx`

### Release v0.5.6: Guided Onboarding Wizard (`/dashboard/onboarding`)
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

### Release v0.5.7: Smart Polling Discipline & Live Raw Scrape Diagnostics
*Eliminates unnecessary background poll re-renders and upgrades Live Test Scrape into a full diagnostic workspace.*

- **Modal-Aware Focus/Visibility Sync & Shallow Telemetry Diffing**
  - *Problem:* `DashboardClient.tsx` polls every 15s using unconditional `setSettings`, `setLogs`, and `setOverallUsage` calls (causing React re-renders even when idle), lacks immediate `focus` and `visibilitychange` sync when returning to an open tab, and keeps polling in the background while modals or the Onboarding Wizard are open.
  - *Proposed Solution:* Add shallow comparators for `PublicScraperSettings`, `OverallApiKeyUsage`, and `ScrapeLogEntry[]` (checking length, latest `id`, and `queriedAt`), register `window` `focus` and `document` `visibilitychange` listeners for immediate sync when visible, and skip all background/focus polls in `DashboardClient`, `Navbar`, and `SystemBanners` whenever `isAnyModalOpen()` is true.

- **Enhanced Live Test Scrape Controls, Google Flights Deep Link & Raw Payload Viewer**
  - *Problem:* `LiveTestScrapeCard.tsx` only accepts single 3-letter airports and basic cabin/tier fields—it cannot test multi-airport comma lists (`DCA, IAD, BWI`), `maxStops`, `airline`/`flightNumber`, or `includeRaw: true` (`meta.rawPayload`), nor inspect full error details on historical `ScrapeLogsCard` rows.
  - *Proposed Solution:*
    1. Expand `LiveTestScrapeCard` to support comma-separated multi-airport Origin/Destination inputs (1–8 IATA codes), optional `Max Stops` (`SettingsSelect`), optional `Carrier` / `Flight #` inputs, an `Include Raw Payload (50 KB)` toggle, and a **Verify on Google Flights** button (`urlBuilder.ts` + Google brand hover `hover:text-[#4285F4] hover:bg-[#4285F4]/15`).
    2. Add a collapsible `RawPayloadViewer` accordion below test results displaying `meta.rawPayload` byte size and formatted content with 1-click Clipboard copy.
    3. Make rows in `ScrapeLogsCard` clickable to open a Tier-2 `ModalShell` log detail dialog displaying full route/segment parameters, HTTP status, duration, timestamp, and complete `errorMessage`.

- **Strictly Necessary FlightSentry Reference Files (1):**
  - `src/components/apiTest/RawPayloadViewer.tsx` (for the collapsible raw payload accordion & copy button styling)

### Release v0.5.8: Monolithic Breakups, Folder Structure & Spec-Driven `/api-docs`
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

### Release v0.5.9: In-App Architecture Guide (`/guide`) & Help/FAQ Center (`/help`)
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

### Release v0.6.0: Multi-Stage Docker Build, Vitest Suite & Multi-Arch CI/CD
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

### Release v0.6.1: Paired Sister-App Field Testing & Final Polish
- **End-to-End FlightSentry + OpenFareScraper Homelab Dogfooding**
  - *Problem:* Live multi-day testing of the refactored scraper alongside FlightSentry across multi-stop scrapes, proxy rotation, remote pause/cooldown failover (`429`/`503`), reverse-proxy passkeys, and mobile viewports can surface subtle edge cases.
  - *Proposed Solution:* Buffer release for field-test remediations, updating `OPENFARESCRAPER_MIN_VERSION` / `OPENFARESCRAPER_RECOMMENDED_VERSION` in FlightSentry, and finalizing `README.md` screenshots and documentation.

### Release v0.7.0
- Monolithic breakups