# OpenFareScraper Roadmap

*Last updated: 2026-12-18*  
*Current Version: v0.7.5*

## Overview
Tracks planned features, improvements, and technical debt for OpenFareScraper.

### Release v0.7.6: Spec-Driven `/api-docs` & Consolidated Domain Data-Access Layer
*Removes the hardcoded API documentation duplication and aligns database access modules with FlightSentry's standardized domain-object pattern.*

- **Spec-Driven `/api-docs` Reference**
  - *Problem:* The interactive `/api-docs` page hardcodes a duplicate endpoint catalog and uses a string-replacement hack for future example dates instead of reading from the OpenAPI 3.1 specification, causing drift whenever endpoints or fields evolve.
  - *Proposed Solution:*
    1. Derive `/api-docs` endpoint definitions, parameters, and example payloads directly from the live OpenAPI 3.1 specification builder on the server and pass them into the interactive viewer, removing the hardcoded duplicate catalog.

- **Standardized Domain Data-Access Objects**
  - *Problem:* OpenFareScraper exports loose database query functions across 10 separate files (splitting auth config, sessions, passkeys, and login attempts), whereas FlightSentry encapsulates related table queries into cohesive domain data-access objects.
  - *Proposed Solution:*
    1. Consolidate database access behind standardized domain data-access objects (settings, unified auth/sessions/passkeys/lockouts, API keys, scrape logs, and release sync) and update all API routes, services, and tests to consume them consistently.

### Release v0.8.X: Monolithic Breakups & Canonical Folder Reorganization
*Decomposes oversized scraper, component, type, and validation monoliths into `DESIGN_GUIDE.md` v1.9 domain folders, guarded by the Vitest suite.*

### Release v0.9.X: Paired Sister-App Field Testing & Final Pre-Launch Polish
- **End-to-End FlightSentry + OpenFareScraper Homelab Dogfooding**
  - *Problem:* Live multi-day testing of the refactored scraper alongside FlightSentry across multi-stop scrapes, proxy rotation, remote pause/cooldown failover (`429`/`503`), reverse-proxy passkeys, multi-arch (`amd64`/`arm64`) containers, and mobile viewports can surface subtle edge cases ahead of public launch.
  - *Proposed Solution:*
    1. Buffer release for paired homelab field-test remediations across `OpenFareScraper` and `FlightSentry`.
    2. Bump `OPENFARESCRAPER_MIN_VERSION` and `OPENFARESCRAPER_RECOMMENDED_VERSION` in FlightSentry's `src/utils/openFareScraperVersion.ts`, and finalize `README.md` badges, quickstart guide, and updated product screenshots.