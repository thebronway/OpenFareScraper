#!/bin/sh
set -e

DATA_DIR="${DATABASE_PATH:+$(dirname "$DATABASE_PATH")}"
DATA_DIR="${DATA_DIR:-/app/data}"
PROFILE_DIR="${CHROME_PROFILE_PATH:-/app/data/chrome-profile}"

mkdir -p "$DATA_DIR" "$DATA_DIR/backups" "$PROFILE_DIR"
rm -f "$PROFILE_DIR/SingletonLock" "$PROFILE_DIR/SingletonCookie" "$PROFILE_DIR/SingletonSocket"
chown -R node:node "$DATA_DIR" "$PROFILE_DIR" 2>/dev/null || true

export HOME=/home/node
export XDG_CONFIG_HOME=/tmp/.chromium-config
export XDG_CACHE_HOME=/tmp/.chromium-cache
export HOSTNAME=0.0.0.0
export PORT="${PORT:-4001}"

exec setpriv --reuid=node --regid=node --init-groups "$@"