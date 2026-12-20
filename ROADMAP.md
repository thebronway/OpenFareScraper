# OpenFareScraper Roadmap

*Last updated: 2026-12-20*  
*Current Version: v0.7.9*

## Overview
Tracks planned features, improvements, and technical debt for OpenFareScraper.

### Release v0.7.10: KAYAK Different-Airport Round Trips for Any Airline
- **Airline Prices Can Be Missing When No Airline Is Named**
  - *Problem:* When the return flight uses different airports, KAYAK is searched one of two ways. If the same single airline is named for both flights, the search finds that airline's own prices. Otherwise it is searched as a multi-city trip, which can leave out prices sold by the airline itself.
  - *Proposed Solution:*
    1. When no single airline is named for both flights, search KAYAK both ways and merge the results.
    2. Count both page loads toward the KAYAK limits and pacing.
    3. Document that a trip can still be missed, because KAYAK returns only the first 50 results of a round-trip search.

### Release v0.7.11: Setup Wizard Background Flashing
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