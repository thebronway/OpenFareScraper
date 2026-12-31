# OpenFareScraper Roadmap

*Last updated: 2026-12-31*  
*Current Version: v0.7.17*

## Overview
Tracks planned features, improvements, and technical debt for OpenFareScraper.

### Release v0.7.18: Repeated KAYAK Searches
- **Repeating a KAYAK Search Can Wrongly Return "SoldOut"**
  - *Problem:* Opening the same KAYAK address again within minutes can return a much shorter list, in about 4 seconds instead of 20 to 30. On 2026-12-30, a production search returned 62 trips, and the same address 11 seconds later returned 15. When FlightSentry does not find a tracked flight in a wide search, it searches again for that flight. On normal round trips, KAYAK's address does not include the airline, so the second search opens the same address, gets the short list, and can report a flight that is still on sale as `SoldOut`.
  - *Proposed Solution:*
    1. Filter KAYAK by airline whenever a search names one, not only on trips with different return airports. The second search then opens a different address, and the list has more room for the flight.
    2. Detect when KAYAK answers with a short saved list, and find a supported way to load the full one.
    3. If the full list still does not load, add a `meta.warnings` code, so that finding no match is not treated as sold out. FlightSentry needs an update to show it.

### Release v0.7.19: Faster Retries for Empty Google Pages
- **A Google Page Without Flights Uses Up the Retry Time**
  - *Problem:* Google sometimes returns a complete page (HTTP 200) with no flight list, and OpenFareScraper waits about 33 seconds for flights that never arrive. That leaves time for only one retry in the 45 seconds allowed per date. In production's saved logs on 2026-12-30, 3 of 160 Google page loads ended this way, on the direct connection. They affected two searches, one of which returned no flights. A test search through a plain proxy failed in the same way, and Google's page reported an internal error (`status 13`).
  - *Proposed Solution:*
    1. Detect a page that has loaded without its flight list within a few seconds, and end that attempt early. Do not mistake a slow page or a real "no flights found" result for one.
    2. Retry with the existing growing, random pauses, so that up to four attempts fit in the time allowed.
    3. Record the reason, and Google's error code when there is one, in the Search Trace.

### Release v0.7.20: OpenFareScraper-Proxy Connections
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
- **The Version Card Does Not Say an Update Is Available**
  - *Problem:* On the Application Version card, only the version pill's amber or rose color shows that an update is available. FlightSentry and OpenFareScraper-Proxy also show it in words.
  - *Proposed Solution:*
    1. Add the green **Update available (vX.Y.Z)** pill beside the version pill, as in FlightSentry.
- **Docker Hub Builds Can Hang on arm64**
  - *Problem:* The arm64 image is built under QEMU emulation on an x86 runner, with no job timeouts. FlightSentry v1.1.14's publish hung this way and was cancelled at GitHub's 6-hour limit.
  - *Proposed Solution:*
    1. Build arm64 on native `ubuntu-24.04-arm` runners instead of QEMU, as FlightSentry v1.1.15 does.
    2. Add `timeout-minutes` to every job, so a stuck build fails in minutes instead of hours.

### Release v0.7.21: Check Now Reports Failed Checks
- **Check Now Says "Up to date" When GitHub Cannot Be Reached**
  - *Problem:* On the Application Version card, **Check Now** shows "Up to date" even when the check failed, because the result of the check is saved but not sent to the page. The last checked time also moves forward, so a failed check looks like a good one, and the next automatic check waits 24 hours.
  - *Proposed Solution:*
    1. Return the result of the last check from `/api/admin/updates`, and show an error with the reason when it failed.
    2. Change the last checked time only after a successful check, and show on the card when the last check failed.
    3. Try again an hour after a failed automatic check, as OpenFareScraper-Proxy v0.1.13 does.

### Release v0.8.X: Monolithic Breakups & Canonical Folder Reorganization
*Decomposes oversized scraper, component, type, and validation monoliths into `DESIGN_GUIDE.md` v1.9 domain folders, guarded by the Vitest suite.*

### Release v0.9.X: Paired Sister-App Field Testing & Final Pre-Launch Polish
- **End-to-End FlightSentry + OpenFareScraper Homelab Dogfooding**
  - *Problem:* Live multi-day testing of the refactored scraper alongside FlightSentry across multi-stop scrapes, proxy rotation, remote pause/cooldown failover (`429`/`503`), reverse-proxy passkeys, multi-arch (`amd64`/`arm64`) containers, and mobile viewports can surface subtle edge cases ahead of public launch.
  - *Proposed Solution:*
    1. Buffer release for paired homelab field-test remediations across `OpenFareScraper` and `FlightSentry`.
    2. Bump `OPENFARESCRAPER_MIN_VERSION` and `OPENFARESCRAPER_RECOMMENDED_VERSION` in FlightSentry's `src/utils/openFareScraperVersion.ts`, and finalize `README.md` badges, quickstart guide, and updated product screenshots.

### Release v0.9.1: Catching Google and KAYAK Changes
- **Site Changes Are Found Only After Searches Go Wrong**
  - *Problem:* Google and KAYAK change their pages without notice, as Google did on 2026-11-20 when it started checking each results request. A change is noticed only once searches start returning fewer flights or failing.
  - *Proposed Solution:*
    1. Add a maintenance check in Settings that runs a short list of saved searches and shows each result in a window as it runs. The searches count toward the hourly and daily limits.
    2. Check what should stay the same rather than exact flight counts, which change daily: the full list loads without a click, no request is refused, prices, legs and times are read, and the parser leaves out few flights.
    3. Compare each search with its earlier runs, and flag a large drop in flights or a Search Trace error not seen before.
    4. Remind the admin when a check is due, monthly by default, and keep a history of past checks.
    5. Optionally, have an AI model explain what changed from the Search Traces, using an API key the admin provides. The traces would be sent to that provider.
