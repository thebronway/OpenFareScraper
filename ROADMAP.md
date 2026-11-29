# OpenFareScraper Roadmap

*Last updated: 2026-11-29*  
*Current Version: v0.5.2*

## Overview
Tracks planned features, improvements, and technical debt for OpenFareScraper.

## Release Roadmap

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