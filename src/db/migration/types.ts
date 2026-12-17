export type SchemaDriftReason =
  | 'missing_table'
  | 'extra_table'
  | 'table_ddl_mismatch'
  | 'missing_index'
  | 'extra_index'
  | 'index_ddl_mismatch';

export interface SchemaDriftItem {
  kind: SchemaDriftReason;
  name: string;
  detail: string;
}

export interface SchemaDriftReport {
  hasDrift: boolean;
  items: SchemaDriftItem[];
}

export interface MigrationLockHandle {
  lockPath: string;
  release: () => void;
}

export interface PreMigrationSnapshotInfo {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

export interface MigrationFailureNotice {
  failedAt: string;
  reason: string;
  snapshotFilename: string | null;
}

export interface MigrationResult {
  status: 'skipped' | 'clean' | 'migrated' | 'failed';
  driftItems: SchemaDriftItem[];
  snapshotFilename: string | null;
  error: string | null;
}