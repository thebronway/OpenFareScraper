# OpenFareScraper Roadmap

*Last updated: 2026-12-20*  
*Current Version: v0.7.13*

## Overview
Tracks planned features, improvements, and technical debt for OpenFareScraper.

### Release v0.7.14: Bug Fixes
- **Search Results Are Inconsistent**
  - *Problem:* Searches for the same trip return very different results from one run to the next. Details to be added before this release starts.
- **Toasts Are Confusing**
  - *Problem:* Some toast messages are unclear about what happened. Details to be added before this release starts.

### Release v0.7.15: OpenFareScraper-Proxy Connections
- **Setting Up a Proxy at Another Site Is Difficult**
  - *Problem:* Using another site's internet connection means setting up and securing a proxy server there by hand.
  - *Proposed Solution:*
    1. Support OpenFareScraper-Proxy, a small relay container built as a separate project, which must be released first. The browser stays in OpenFareScraper, and only its traffic goes through the other site.
    2. Add a relay to the connection list by pasting its pairing code, over either a VPN or a forwarded port.
    3. Require encryption and a secret token. The relay must block access to its own local network.
    4. Show each relay's status, version and public IP address in Settings.

### Release v0.8.X: Monolithic Breakups & Canonical Folder Reorganization
*Decomposes oversized scraper, component, type, and validation monoliths into `DESIGN_GUIDE.md` v1.9 domain folders, guarded by the Vitest suite.*

### Release v0.9.X: Paired Sister-App Field Testing & Final Pre-Launch Polish
- **End-to-End FlightSentry + OpenFareScraper Homelab Dogfooding**
  - *Problem:* Live multi-day testing of the refactored scraper alongside FlightSentry across multi-stop scrapes, proxy rotation, remote pause/cooldown failover (`429`/`503`), reverse-proxy passkeys, multi-arch (`amd64`/`arm64`) containers, and mobile viewports can surface subtle edge cases ahead of public launch.
  - *Proposed Solution:*
    1. Buffer release for paired homelab field-test remediations across `OpenFareScraper` and `FlightSentry`.
    2. Bump `OPENFARESCRAPER_MIN_VERSION` and `OPENFARESCRAPER_RECOMMENDED_VERSION` in FlightSentry's `src/utils/openFareScraperVersion.ts`, and finalize `README.md` badges, quickstart guide, and updated product screenshots.