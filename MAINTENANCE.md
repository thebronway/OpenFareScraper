# OpenFareScraper Maintenance Runbook

OpenFareScraper uses a **Docker-only** maintenance workflow pinned to **Node.js 22 LTS** (`node:22-bookworm-slim`). Do not run `npm install` or `npm test` directly on the host machine—always use the helper scripts under `scripts/`.

## Core Scripts

### 1. Synchronize `package-lock.json`
Run after any change to `package.json` (version bumps or dependency updates):

```bash
./scripts/sync-lockfile.sh
```

- Runs `npm install --package-lock-only` inside `node:22-bookworm-slim`.
- Keeps `package-lock.json` deterministic for `npm ci` in CI and the multi-stage `Dockerfile`.

### 2. Run Typecheck, OpenAPI Export & Unit Tests
Run before every commit or container build:

```bash
./scripts/test.sh
```

- Detects lockfile hash changes and runs `npm ci` inside `node:22-bookworm-slim` (`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`).
- Verifies strict lockfile parity (`npm ci --dry-run`), runs `npx tsc --noEmit --incremental false`, exports `docs/openapi.json` (via `pretest`), and executes the Vitest suite.

### 3. Build, Restart & Health-Check Production Container
Run to deploy local changes cleanly:

```bash
./scripts/build.sh
```

- Executes `./scripts/test.sh` first as a gate.
- Rebuilds the 3-stage production image and recreates the container via `docker compose up -d --build`.
- Polls `GET /api/health` on `127.0.0.1:${PORT:-4001}` until SQLite liveness returns `HTTP 200`.

## Development Instance

The development instance runs beside production on port `4011`, with its own database, encryption key, logins, API keys, and Chromium profile in `data-dev/` (`docker-compose.dev.yml`). It does not read `.env`, apart from `TZ`. Keep it on a private network, and create the admin account as soon as it starts.

- Run tests, rebuild, and restart development only:
  ```bash
  ./scripts/build-dev.sh
  ```
- Stop it (its data is kept):
  ```bash
  docker compose -f docker-compose.dev.yml down
  ```

Both instances search from the same IP address, so heavy testing can get production blocked. In **Settings**, keep development's limits low for Google Flights and KAYAK (for example, 5 searches an hour and 20 a day each).

## Container Diagnostics

### Verify Native Docker Healthcheck
```bash
docker inspect --format '{{.State.Health.Status}}' openfarescraper
```

### Verify Bundled Chromium Launch (Offline)
```bash
docker exec -u node openfarescraper node -e "const { chromium } = require('playwright'); chromium.launch({ channel: 'chromium', headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] }).then(async (b) => { console.log('Chromium:', b.version()); await b.close(); });"
```

### Run Live Diagnostic Probes
Mount `scripts/` read-only into an ephemeral container from the built image to run ad-hoc Google Flights or KAYAK probes without touching the live container's Chromium profile:

```bash
docker run --rm --shm-size=1gb -v "$(pwd)/scripts:/app/scripts:ro" thebronway/openfarescraper:latest node scripts/probes/cli.mjs --help
```

## Database & Backup Notes

- Automatic pre-migration snapshots are captured via `VACUUM INTO` under `/app/data/backups/` (`0600` permissions, newest 5 retained) whenever schema drift is detected on startup.
- On-demand portable JSON exports and live `.db` snapshots are available under **Settings → Backup & Data**.
- Keep `ENCRYPTION_SECRET` (or `/app/data/.encryption_key`) intact when restoring binary `.db` snapshots so encrypted outbound proxy URLs remain readable.