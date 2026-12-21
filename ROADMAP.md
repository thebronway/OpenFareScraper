# OpenFareScraper Roadmap

*Last updated: 2026-12-21*  
*Current Version: v0.7.15*

## Overview
Tracks planned features, improvements, and technical debt for OpenFareScraper.

### Release v0.7.16: OpenFareScraper-Proxy Connections
- **Setting Up a Proxy at Another Site Is Difficult**
  - *Problem:* Using another site's internet connection means setting up and securing a proxy server there by hand.
  - *Proposed Solution:*
    1. Support OpenFareScraper-Proxy, a small relay container built as a separate project, which must be released first. The browser stays in OpenFareScraper, and only its traffic goes through the other site.
    2. Add a relay to the connection list by pasting its pairing code, over either a VPN or a forwarded port.
    3. Require encryption, and identify OpenFareScraper to the relay with its own client certificate, created when pairing. The relay must block access to its own local network.
    4. Show each relay's status, version and public IP address in Settings.
    5. Stop Chromium's WebRTC and QUIC traffic from bypassing the relay and revealing the real IP address, at least while a relay is in use.
    6. Warn when a relay's public IP address matches OpenFareScraper's own, which means its traffic is coming back through a VPN tunnel.
    7. Show each relay's name, set by the host on the relay's admin page, and its update status (the latest version on GitHub and whether an update is available), read from the relay's status endpoint. Mark a relay that needs an update, as the version pill does.

### Release v0.7.17: Google Refusing More Flights
- **Google Sometimes Refuses to Load Its Full List**
  - *Problem:* About 1 in 3 Google Flights page loads has its **View more flights** request refused within 0.1 seconds, and Google then clears the list. A normal browser on the same connection was not refused when tested, and a fresh browser profile, waiting before the click and loading images and fonts did not help. The request carries Google's browser check either way. Retries usually recover, and otherwise the search returns `google_results_incomplete`.
  - *Proposed Solution:*
    1. Run Chromium visibly on a virtual display in the container instead of headless, and compare how often requests are refused, using the request details in the Search Trace.
    2. Keep the change only if refusals drop clearly, and check its memory and CPU use on `amd64` and `arm64`.

### Release v0.8.X: Monolithic Breakups & Canonical Folder Reorganization
*Decomposes oversized scraper, component, type, and validation monoliths into `DESIGN_GUIDE.md` v1.9 domain folders, guarded by the Vitest suite.*

### Release v0.9.X: Paired Sister-App Field Testing & Final Pre-Launch Polish
- **End-to-End FlightSentry + OpenFareScraper Homelab Dogfooding**
  - *Problem:* Live multi-day testing of the refactored scraper alongside FlightSentry across multi-stop scrapes, proxy rotation, remote pause/cooldown failover (`429`/`503`), reverse-proxy passkeys, multi-arch (`amd64`/`arm64`) containers, and mobile viewports can surface subtle edge cases ahead of public launch.
  - *Proposed Solution:*
    1. Buffer release for paired homelab field-test remediations across `OpenFareScraper` and `FlightSentry`.
    2. Bump `OPENFARESCRAPER_MIN_VERSION` and `OPENFARESCRAPER_RECOMMENDED_VERSION` in FlightSentry's `src/utils/openFareScraperVersion.ts`, and finalize `README.md` badges, quickstart guide, and updated product screenshots.