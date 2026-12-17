import fs from 'fs';
import { acquireMigrationLock, type AcquireLockOptions } from './lock';
import { runShadowMigration, type ShadowMigrationOptions } from './shadowMigrator';
import { setMigrationFailed } from './state';
import type { MigrationResult } from './types';

export type {
  MigrationFailureNotice,
  MigrationLockHandle,
  MigrationResult,
  PreMigrationSnapshotInfo,
  SchemaDriftItem,
  SchemaDriftReason,
  SchemaDriftReport,
} from './types';
export { detectSchemaDrift, normalizeSqlDdl } from './driftDetector';
export { acquireMigrationLock, resolveMigrationLockPath } from './lock';
export {
  capturePreMigrationSnapshot,
  deletePreMigrationSnapshot,
  isValidSnapshotFilename,
  listPreMigrationSnapshots,
  MAX_RETAINED_SNAPSHOTS,
  prunePreMigrationSnapshots,
  resolvePreMigrationSnapshotPath,
  resolveSnapshotsDir,
} from './snapshots';
export {
  clearMigrationFailure,
  getMigrationFailure,
  isMigrationFailed,
  setMigrationFailed,
} from './state';

export interface EnsureDatabaseMigratedOptions extends ShadowMigrationOptions {
  lockOptions?: AcquireLockOptions;
}

/**
 * Coordinates exclusive migration locking and shadow-database drift migration
 * before opening the primary SQLite connection. Skips :memory: and brand-new files.
 */
export function ensureDatabaseMigrated(
  dbPath: string,
  options?: EnsureDatabaseMigratedOptions
): MigrationResult {
  if (!dbPath || dbPath === ':memory:' || !fs.existsSync(dbPath)) {
    return {
      status: 'skipped',
      driftItems: [],
      snapshotFilename: null,
      error: null,
    };
  }

  let lockHandle: ReturnType<typeof acquireMigrationLock> | null = null;
  try {
    lockHandle = acquireMigrationLock(dbPath, options?.lockOptions);
    return runShadowMigration(dbPath, options);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to acquire migration lock.';
    console.error('[DB Migration] Lock error:', message);
    setMigrationFailed(message, null);
    return {
      status: 'failed',
      driftItems: [],
      snapshotFilename: null,
      error: message,
    };
  } finally {
    lockHandle?.release();
  }
}