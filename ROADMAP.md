# OpenFareScraper Roadmap

*Last updated: 2026-12-20*  
*Current Version: v0.7.12*

## Overview
Tracks planned features, improvements, and technical debt for OpenFareScraper.

### Release v0.7.13: Backup Connections
- **Proxy Logins Do Not Work**
  - *Problem:* Settings accepts a username and password in the proxy address, but Playwright drops them, and Chromium does not support SOCKS5 logins.
  - *Proposed Solution:*
    1. Add a small forwarder inside the container that signs in to HTTP, HTTPS and SOCKS5 proxies on the browser's behalf.
    2. Add a **Test Connection** button that shows whether the proxy works and which public IP address it uses.
- **Only One Proxy, Always On**
  - *Problem:* Only one proxy can be saved, every search uses it, and nothing takes over if it is blocked or offline.
  - *Proposed Solution:*
    1. Replace the single proxy with an ordered list of connections, including the direct connection. Migrate the saved proxy and include the list in backups.
    2. Let the user always use a proxy, or use one only when the direct connection is blocked. Never fall back to the direct connection when set to always use a proxy.
    3. Track cooldowns separately for each engine and connection.
    4. Switch only when a connection is blocked or offline, with one retry per search. Hourly and daily limits still apply across all connections.
    5. Keep a separate browser profile for each connection.
    6. Show the connection used in the logs and progress updates.
    7. Add each connection's status to `GET /api/v1/health`: which one is in use, why it switched, and which are blocked or offline. FlightSentry uses this to send alerts, so OpenFareScraper does not send its own.

### Release v0.7.14: OpenFareScraper-Proxy Connections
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