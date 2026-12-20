# OpenFareScraper Roadmap

*Last updated: 2026-12-19*  
*Current Version: v0.7.8*

## Overview
Tracks planned features, improvements, and technical debt for OpenFareScraper.

### Release v0.7.9: Round Trips With a Different Return Airport
- **Return to or From a Nearby Airport (for example `LHR → FLR`, then `FLR → LCY`)**
  - *Problem:* A round-trip request has no way to set different airports for the return flight. FlightSentry v1.1.16 needs this to track these trips.
  - *Proposed Solution:*
    1. Add optional return airports to `POST /api/v1/scrape`. Requests without them work as they do now.
    2. Search and filter the outbound and return flights by their own airports on both Google Flights and KAYAK.
    3. Update the API spec and tests, then refresh FlightSentry's copy of the spec after the release is pushed.
- **Daily Limits Above 500 Are Never Reached**
  - *Problem:* Daily usage is counted from the search log, which keeps only the latest 500 entries across Google Flights and KAYAK. Settings allow a daily limit of up to 5,000, but a limit above 500 is never enforced. Heavy use of one site, or many refused requests, can also push the other site's searches out of the count.
  - *Proposed Solution:*
    1. Keep every log entry from the last 24 hours, and apply the 500-entry limit only to older ones.
    2. Add tests for limits above 500 and for both sites sharing the log.

### Release v0.7.10: Setup Wizard Background Flashing
- **Dashboard Flashes Behind the Setup Wizard**
  - *Problem:* The page behind the setup wizard visibly flashes while the wizard is open. The likely cause is the blurred backdrop in `ModalShell.tsx`, which the browser has to redraw each time the dashboard behind it updates. Saving a step updates the dashboard's settings and the page address. The dashboard can also appear briefly before the wizard opens.
  - *Proposed Solution:*
    1. Reproduce the flashing on the development instance and confirm the cause.
    2. Replace the blurred backdrop with a solid dark one, as FlightSentry's `ModalShell.tsx` already does.
    3. Stop the dashboard re-rendering while the wizard is open, and open the wizard without showing the dashboard first.
    4. Check the wizard from both the dashboard and Settings, and the other windows that use `ModalShell`, on desktop and mobile.

### Release v0.8.X: Monolithic Breakups & Canonical Folder Reorganization
*Decomposes oversized scraper, component, type, and validation monoliths into `DESIGN_GUIDE.md` v1.9 domain folders, guarded by the Vitest suite.*

### Release v0.9.X: Paired Sister-App Field Testing & Final Pre-Launch Polish
- **End-to-End FlightSentry + OpenFareScraper Homelab Dogfooding**
  - *Problem:* Live multi-day testing of the refactored scraper alongside FlightSentry across multi-stop scrapes, proxy rotation, remote pause/cooldown failover (`429`/`503`), reverse-proxy passkeys, multi-arch (`amd64`/`arm64`) containers, and mobile viewports can surface subtle edge cases ahead of public launch.
  - *Proposed Solution:*
    1. Buffer release for paired homelab field-test remediations across `OpenFareScraper` and `FlightSentry`.
    2. Bump `OPENFARESCRAPER_MIN_VERSION` and `OPENFARESCRAPER_RECOMMENDED_VERSION` in FlightSentry's `src/utils/openFareScraperVersion.ts`, and finalize `README.md` badges, quickstart guide, and updated product screenshots.