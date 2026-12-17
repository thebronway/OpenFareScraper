import Database from 'better-sqlite3';
import { ensureParentDir, resolveDatabasePath } from '@/utils/dataDir';
import { initializeDatabase } from './init';
import { ensureDatabaseMigrated, isMigrationFailed } from './migration';

let instance: Database.Database | null = null;
let initialized = false;

function getConnection(): Database.Database {
  if (!instance) {
    const dbPath = resolveDatabasePath();
    ensureParentDir(dbPath);

    ensureDatabaseMigrated(dbPath);

    const connection = new Database(dbPath);
    connection.pragma('journal_mode = WAL');
    connection.pragma('busy_timeout = 10000');
    connection.pragma('foreign_keys = ON');
    instance = connection;
  }

  if (!initialized) {
    if (!isMigrationFailed()) {
      initializeDatabase(instance);
    }
    initialized = true;
  }

  return instance;
}

export function ensureDbReady(): void {
  getConnection();
}

export function closeDb(): void {
  if (!instance) return;

  const active = instance;
  instance = null;
  initialized = false;

  try {
    active.pragma('wal_checkpoint(TRUNCATE)');
  } catch {
    // Best-effort WAL checkpoint before close
  }

  try {
    active.close();
  } catch {
    // Ignore already-closed connection
  }
}

export const db = new Proxy({} as Database.Database, {
  get(_target, prop: keyof Database.Database) {
    const connection = getConnection();
    const value = connection[prop];
    return typeof value === 'function' ? value.bind(connection) : value;
  },
});