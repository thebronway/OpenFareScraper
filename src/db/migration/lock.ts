import fs from 'fs';
import path from 'path';
import type { MigrationLockHandle } from './types';

const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_POLL_INTERVAL_MS = 50;
const DEFAULT_STALE_MS = 5 * 60 * 1000; // 5 minutes

export interface AcquireLockOptions {
  timeoutMs?: number;
  pollIntervalMs?: number;
  staleMs?: number;
}

function sleepSync(ms: number): void {
  const safeMs = Math.max(1, Math.floor(ms));
  try {
    const sab = new SharedArrayBuffer(4);
    const view = new Int32Array(sab);
    Atomics.wait(view, 0, 0, safeMs);
  } catch {
    const end = Date.now() + safeMs;
    while (Date.now() < end) {
      // Fallback spin wait if SharedArrayBuffer is unavailable
    }
  }
}

export function resolveMigrationLockPath(dbPath: string): string {
  return path.join(path.dirname(dbPath), '.db_migration.lock');
}

function tryCreateLockFile(lockPath: string): boolean {
  try {
    const fd = fs.openSync(lockPath, 'wx', 0o600);
    try {
      const payload = JSON.stringify({
        pid: process.pid,
        acquiredAt: new Date().toISOString(),
      });
      fs.writeSync(fd, payload, 0, 'utf8');
    } finally {
      fs.closeSync(fd);
    }
    try {
      fs.chmodSync(lockPath, 0o600);
    } catch {
      // Ignore chmod failures on non-POSIX volumes
    }
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EEXIST') {
      return false;
    }
    throw err;
  }
}

function tryClearStaleLock(lockPath: string, staleMs: number): boolean {
  try {
    const stats = fs.statSync(lockPath);
    if (Date.now() - stats.mtimeMs >= staleMs) {
      fs.unlinkSync(lockPath);
      return true;
    }
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') {
      return true;
    }
  }
  return false;
}

/**
 * Acquires an exclusive migration lockfile beside the target SQLite database.
 * Coordinates rapid container restarts or overlapping worker invocations.
 */
export function acquireMigrationLock(
  dbPath: string,
  options?: AcquireLockOptions
): MigrationLockHandle {
  const lockPath = resolveMigrationLockPath(dbPath);
  const parentDir = path.dirname(lockPath);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }

  const timeoutMs = Math.max(0, options?.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const pollIntervalMs = Math.max(10, options?.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS);
  const staleMs = Math.max(10, options?.staleMs ?? DEFAULT_STALE_MS);
  const deadline = Date.now() + timeoutMs;

  while (true) {
    if (tryCreateLockFile(lockPath)) {
      let released = false;
      return {
        lockPath,
        release: () => {
          if (released) return;
          released = true;
          try {
            fs.unlinkSync(lockPath);
          } catch (err) {
            const code = (err as NodeJS.ErrnoException)?.code;
            if (code !== 'ENOENT') {
              console.error('[DB Migration] Failed to remove lockfile:', err);
            }
          }
        },
      };
    }

    if (tryClearStaleLock(lockPath, staleMs)) {
      continue;
    }

    if (Date.now() >= deadline) {
      throw new Error(
        `Timed out after ${timeoutMs}ms waiting for exclusive database migration lock (${lockPath}).`
      );
    }

    sleepSync(Math.min(pollIntervalMs, Math.max(1, deadline - Date.now())));
  }
}