# OpenFareScraper Roadmap

*Last updated: 2026-11-28*  
*Current Version: v0.4.9*

## Overview
Tracks planned features, improvements, and technical debt for OpenFareScraper.

## Release Roadmap

### Release v0.5.0: API Updates
Objective: Add an automated OpenAPI export pipeline to this repository so a static docs/openapi.json file is always kept up to date on GitHub. A separate documentation website (flightsentry-web) will fetch this file from GitHub's raw URL during its build. Do not change how the app runs in Docker or how the live /api/v1/openapi.json endpoint behaves.

1. Make the OpenAPI Spec Builder Standalone
Inspect src/app/api/v1/openapi.json/route.ts and trace where the OpenAPI 3.1 JSON object is constructed.

If the spec is built inline inside the Next.js route handler or depends on Next.js runtime objects, extract the spec builder into a standalone module that can be imported cleanly by both route.ts and a CLI script without starting Next.js or requiring a database/live server.

2. Add an Export Script
Create a small export script inside scripts/ using the TypeScript/Node tooling already compatible with this repository.

The script must import the standalone OpenAPI spec builder, ensure the docs/ directory exists, and write the formatted JSON output to docs/openapi.json.

Wire this script to an openapi:export command in package.json.

3. Add a GitHub Actions Workflow
Because this project is developed and run exclusively in Docker (no local npm commands), create a GitHub Actions workflow in .github/workflows/ to handle generating and committing docs/openapi.json on GitHub's servers.

Triggers: Run on pushes to main when API routes, the OpenAPI spec builder, or the export script change. Also include workflow_dispatch so it can be triggered manually from the GitHub Actions tab.

Permissions: Grant contents: write so the workflow can commit the generated file back to the repo.

Steps: Check out the repo, set up the Node version matching this project, install dependencies, run the openapi:export script, and commit + push docs/openapi.json back to main only if the file actually changed (skip committing if there is no diff).

4. Verification
Verify that the exported docs/openapi.json is valid OpenAPI 3.1 JSON and matches what /api/v1/openapi.json returns at runtime.

Confirm that the existing Docker build and runtime behavior of the app are completely unaffected.

One manual step for you after the AI finishes: Once those changes are pushed to GitHub in both repos, open each repo's Actions tab and click Run workflow once to generate the initial docs/openapi.json file. After that, it updates automatically.

### Release v0.5.1: Security & Session Management
- Keep authentication mandatory (no unauthenticated mode) while upgrading login and `/settings/security` credentials from password-only to **username + password**.
- Add container environment variable recovery/override (`ADMIN_USERNAME` / `ADMIN_PASSWORD`) on startup so admins can reset locked-out credentials via Docker env without wiping SQLite data (invalidating existing sessions on reset).
- Add WebAuthn passkey registration, inline rename, synced badge, and sign-in (`@simplewebauthn/server` & `@simplewebauthn/browser`), including secure-context and raw-IP hostname notices.
- Migrate from stateless HMAC cookies to SQLite-backed sessions with configurable session lifetime, device/IP inspection, single-session revoke, and sign-out-other-sessions (`ActiveSessionsCard`).

### Release v0.5.2: Update & Announcement Banners
- Add `SystemBanners` (`update` and `info`/`warning` announcement banners with `SafeRichText` links and 24-hour / permanent dismissal) plus 24-hour GitHub update sync controls in `/settings/general`.
- Expose `latestVersion`, `updateAvailable`, and active `announcements[]` in `GET /api/v1/health` so FlightSentry displays OpenFareScraper update and security notices directly in its UI.

### Release v0.5.3: Guided Onboarding Wizard
- Add URL-routed onboarding modal (`/dashboard/onboarding` and `/dashboard/onboarding/[step]`) covering Welcome, General/Proxy, Guardrails, Security/API Keys, and Setup Summary checklist.
- Support debounced auto-save, `onboardingCompleted` persistence, first-run redirect, and a **Launch Setup Wizard** trigger in `/settings/general`.

### Release v0.5.4: Polling & Live Diagnostics
- Add visibility-aware `focus` and `visibilitychange` immediate telemetry sync on `/dashboard` (pausing background polls while modals/onboarding are open).
- Add optional raw payload inspection (`includeRaw: true` / `meta.rawPayload`) in **Live Test Scrape** for debugging upstream Google Flights parser changes.

### Release v0.7.0: Monolithic Breakups
- Refactor large scraper modules (`googleFlightsScraper.ts`, `flightParser.ts`, `shoppingTokenInspector.ts`) into smaller single-responsibility units.

### Release v0.7.0
- Monolithic breakups