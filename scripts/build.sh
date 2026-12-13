#!/bin/sh
set -e

# 1. Verify strict lockfile parity, TypeScript types, OpenAPI spec, and Vitest suite
./scripts/test.sh

# 2. Build the production image (enforcing npm ci) and restart OpenFareScraper
docker compose up -d --build