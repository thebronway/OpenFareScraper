# OpenFareScraper Roadmap

*Last updated: 2026-12-20*  
*Current Version: v0.7.9*

## Overview
Tracks planned features, improvements, and technical debt for OpenFareScraper.

### Release v0.7.10: Missing Price Warning for Any-Airline Trips
- **Airline Prices Can Be Missing When No Airline Is Named**
  - *Problem:* When the return flight uses different airports and no single airline is named for both flights, KAYAK is searched as a multi-city trip, which can leave out prices sold by the airline itself. Apps using the API are not told. Adding a round-trip search would not reliably help: in testing, KAYAK found 839 trips, returned only the first 50, and none used the requested airports.
  - *Proposed Solution:*
    1. Add a warning to the API response when a trip is searched this way, so FlightSentry and other apps can tell the user that some airlines' own prices may be missing and suggest searching for one airline by name.
    2. Show the warning in Live Test Scrape.
    3. Document that naming one airline for both flights finds that airline's own prices, and that KAYAK returns only the first 50 results of a round-trip search.
    4. Keep the current searches and the number of KAYAK page loads unchanged.

### Release v0.7.11: Screen Flashing Across the App
- **Dashboard Flashes Behind the Setup Wizard**
  - *Problem:* The page behind the setup wizard visibly flashes while the wizard is open. The likely cause is the blurred backdrop in `ModalShell.tsx`, which the browser has to redraw each time the dashboard behind it updates. Saving a step updates the dashboard's settings and the page address. The dashboard can also appear briefly before the wizard opens.
  - *Proposed Solution:*
    1. Reproduce the flashing on the development instance and confirm the cause.
    2. Replace the blurred backdrop with a solid dark one, as FlightSentry's `ModalShell.tsx` already does.
    3. Stop the dashboard re-rendering while the wizard is open, and open the wizard without showing the dashboard first.
    4. Check the wizard from both the dashboard and Settings, and the other windows that use `ModalShell`, on desktop and mobile.
- **Check the Rest of the App for Flashing**
  - *Problem:* Other parts of the app may flash or jump for similar reasons. Toasts and tooltips also use blur, windows lock page scrolling slightly after they appear, and dates and times may be formatted differently by the server and the browser.
  - *Proposed Solution:*
    1. Check every page, window, toast and tooltip on desktop and mobile, including first load, background refreshes and saving settings.
    2. Fix each confirmed cause, including the scroll lock timing that FlightSentry's `ModalShell.tsx` already handles.

### Release v0.7.12: Live Search Progress & Cancelling
- **Apps Cannot See What a Search Is Doing**
  - *Problem:* `POST /api/v1/scrape` sends nothing until the whole search ends. A multi-day Google search runs one day at a time with a random wait between days, so FlightSentry has to guess at progress and set one timeout for the whole job.
  - *Proposed Solution:*
    1. Add optional progress updates for waiting in the queue, each search step, each wait between searches, and completion. Requests that do not ask for them work as before.
    2. Send a regular "still working" signal, so apps can time out when updates stop instead of guessing the total time.
    3. Include each day's results as it finishes, so a later failure does not lose them.
    4. Report KAYAK searches as fewer steps, because one page load covers every day.
    5. Show the updates in Live Test Scrape. FlightSentry needs its own release to use them.
- **Searches Cannot Be Cancelled**
  - *Problem:* Once a search starts, nothing can stop it. If a user starts a long search by mistake, or an app gives up or disconnects, the search continues, holds up the queue and uses the limits.
  - *Proposed Solution:*
    1. Give each search an ID and add a cancel request to the API, so a **Cancel** button in FlightSentry or another app can stop it. An API key can only cancel its own searches.
    2. Remove a waiting search from the queue straight away. Stop a running one as soon as it is safe, and skip its remaining days.
    3. Confirm the cancellation to the app, and show the search as **Cancelled** in the logs. It must not count as a failure or trigger a cooldown. Page loads already made still count toward the limits.
    4. Cancel automatically when the app disconnects.
    5. Add a **Cancel** button to Live Test Scrape. FlightSentry needs its own release to add one.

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