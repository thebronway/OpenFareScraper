#!/bin/sh
set -e

# Verify strict lockfile parity, sync container node_modules when lockfile changes, run TypeScript typecheck, auto-export docs/openapi.json (via pretest), and run Vitest in Docker
docker run --rm -v "$(pwd):/app" -w /app -e PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 node:20-bookworm-slim sh -c '
  LOCK_HASH=$(sha256sum package-lock.json | cut -d" " -f1)
  if [ ! -f node_modules/.lock-hash ] || [ "$(cat node_modules/.lock-hash)" != "$LOCK_HASH" ]; then
    npm ci
    printf "%s" "$LOCK_HASH" > node_modules/.lock-hash
  fi
  npm ci --dry-run > /dev/null && npx tsc --noEmit --incremental false && npm test
'