import fs from 'fs';
import Database from 'better-sqlite3';
import { SCHEMA_SQL } from '../schema';
import { detectSchemaDrift } from './driftDetector';
import { copyDatabaseRowsToShadow } from './rowNormalizers';
import { capturePreMigrationSnapshot, MAX_RETAINED_SNAPSHOTS } from './snapshots';
import { clearMigrationFailure, setMigrationFailed } from './state';
import type { MigrationResult, SchemaDriftItem } from './types';

export interface ShadowMigrationOptions {
  targetSchemaSql?: string;
  maxRetainedSnapshots?: number;
  beforeSwapHook?: (shadowDb: Database.Database) => void;
}

function unlinkIfExists(filePath: string): void {
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Best-effort cleanup
  }
}

function cleanupShadowArtifacts(shadowPath: string): void {
  unlinkIfExists(shadowPath);
  unlinkIfExists(`${shadowPath}-wal`);
  unlinkIfExists(`${shadowPath}-shm`);
}

function verifyShadowDatabase(
  shadowDb: Database.Database,
  targetSchemaSql: string
): void {
  const fkViolations = shadowDb.pragma('foreign_key_check') as unknown[];
  if (fkViolations.length > 0) {
    throw new Error(
      `Shadow database failed PRAGMA foreign_key_check (${fkViolations.length} violation(s)).`
    );
  }

  const integrityRows = shadowDb.pragma('integrity_check') as Array<{
    integrity_check?: string;
  }>;
  if (
    integrityRows.length !== 1 ||
    integrityRows[0]?.integrity_check?.toLowerCase() !== 'ok'
  ) {
    const detail = integrityRows
      .map((r) => r.integrity_check ?? 'unknown')
      .join('; ');
    throw new Error(`Shadow database failed PRAGMA integrity_check: ${detail}`);
  }

  const postDrift = detectSchemaDrift(shadowDb, targetSchemaSql);
  if (postDrift.hasDrift) {
    throw new Error(
      `Shadow database still exhibits schema drift after rebuild (${postDrift.items.length} item(s)).`
    );
  }
}

/**
 * Detects drift on dbPath and, if drifted, captures a pre-migration snapshot,
 * rebuilds a verified shadow database, and atomically swaps it into place.
 * On any failure, leaves the live database untouched and records failure state.
 */
export function runShadowMigration(
  dbPath: string,
  options?: ShadowMigrationOptions
): MigrationResult {
  const targetSchemaSql = options?.targetSchemaSql ?? SCHEMA_SQL;
  const maxRetainedSnapshots =
    options?.maxRetainedSnapshots ?? MAX_RETAINED_SNAPSHOTS;
  const shadowPath = `${dbPath}.migrating.db`;

  let liveDb: Database.Database | null = null;
  let shadowDb: Database.Database | null = null;
  let driftItems: SchemaDriftItem[] = [];
  let snapshotFilename: string | null = null;

  try {
    liveDb = new Database(dbPath);
    liveDb.pragma('busy_timeout = 10000');

    const drift = detectSchemaDrift(liveDb, targetSchemaSql);
    driftItems = drift.items;

    if (!drift.hasDrift) {
      liveDb.close();
      liveDb = null;
      clearMigrationFailure();
      return {
        status: 'clean',
        driftItems: [],
        snapshotFilename: null,
        error: null,
      };
    }

    console.log(
      `[DB Migration] Schema drift detected (${driftItems.length} change(s)): ${driftItems
        .map((i) => `${i.kind}:${i.name}`)
        .join(', ')}`
    );

    // 1. Capture consistent binary snapshot before rebuilding
    const snapshot = capturePreMigrationSnapshot(
      liveDb,
      dbPath,
      maxRetainedSnapshots
    );
    snapshotFilename = snapshot.filename;
    console.log(
      `[DB Migration] Captured pre-migration snapshot: ${snapshot.filename} (${snapshot.sizeBytes} bytes)`
    );

    // 2. Build shadow database in DELETE journal mode so all pages live in one file
    cleanupShadowArtifacts(shadowPath);
    shadowDb = new Database(shadowPath);
    shadowDb.pragma('journal_mode = DELETE');
    shadowDb.pragma('foreign_keys = ON');
    shadowDb.exec(targetSchemaSql);

    // 3. Copy rows via column-intersection and row normalizers
    copyDatabaseRowsToShadow(liveDb, shadowDb);

    // Optional test hook for simulating post-copy validation/swap faults
    if (options?.beforeSwapHook) {
      options.beforeSwapHook(shadowDb);
    }

    // 4. Verify FK integrity, SQLite B-tree integrity, and zero remaining drift
    verifyShadowDatabase(shadowDb, targetSchemaSql);

    shadowDb.close();
    shadowDb = null;

    // 5. Checkpoint and close live DB cleanly before atomic swap
    try {
      liveDb.pragma('wal_checkpoint(TRUNCATE)');
    } catch {
      // Best-effort checkpoint before closing
    }
    liveDb.close();
    liveDb = null;

    // 6. Atomic swap into place and remove old WAL/SHM sidecars
    fs.renameSync(shadowPath, dbPath);
    unlinkIfExists(`${dbPath}-wal`);
    unlinkIfExists(`${dbPath}-shm`);

    clearMigrationFailure();
    console.log('[DB Migration] Shadow-database migration completed successfully.');

    return {
      status: 'migrated',
      driftItems,
      snapshotFilename,
      error: null,
    };
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : 'Unknown database migration failure.';
    console.error('[DB Migration] Migration aborted safely:', errorMessage);

    if (shadowDb) {
      try {
        shadowDb.close();
      } catch {
        // Ignore close error
      }
      shadowDb = null;
    }

    if (liveDb) {
      try {
        liveDb.close();
      } catch {
        // Ignore close error
      }
      liveDb = null;
    }

    cleanupShadowArtifacts(shadowPath);
    setMigrationFailed(errorMessage, snapshotFilename);

    return {
      status: 'failed',
      driftItems,
      snapshotFilename,
      error: errorMessage,
    };
  }
}