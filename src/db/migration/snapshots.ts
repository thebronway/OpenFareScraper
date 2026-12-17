import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type Database from 'better-sqlite3';
import { getDataDir } from '@/utils/dataDir';
import packageInfo from '../../../package.json';
import type { PreMigrationSnapshotInfo } from './types';

export const MAX_RETAINED_SNAPSHOTS = 5;

const SNAPSHOT_FILENAME_REGEX =
  /^openfarescraper-pre-v\d+\.\d+\.\d+-\d{8}T\d{9}Z(?:-[a-f0-9]{4})?\.db$/;

export function resolveSnapshotsDir(dbPath?: string): string {
  const baseDir = dbPath ? path.dirname(dbPath) : getDataDir();
  return path.join(baseDir, 'backups');
}

export function isValidSnapshotFilename(filename: string): boolean {
  if (!filename || typeof filename !== 'string') return false;
  if (
    filename.includes('/') ||
    filename.includes('\\') ||
    filename.includes('..') ||
    path.basename(filename) !== filename
  ) {
    return false;
  }
  return SNAPSHOT_FILENAME_REGEX.test(filename);
}

function formatSnapshotTimestamp(date: Date = new Date()): string {
  return date.toISOString().replace(/[-:.]/g, '');
}

function buildSnapshotFilename(
  backupsDir: string,
  date: Date = new Date()
): string {
  const version = packageInfo.version;
  const stamp = formatSnapshotTimestamp(date);
  const baseName = `openfarescraper-pre-v${version}-${stamp}.db`;
  if (!fs.existsSync(path.join(backupsDir, baseName))) {
    return baseName;
  }
  const suffix = crypto.randomBytes(2).toString('hex');
  return `openfarescraper-pre-v${version}-${stamp}-${suffix}.db`;
}

function ensureSnapshotsDir(backupsDir: string): void {
  if (!fs.existsSync(backupsDir)) {
    fs.mkdirSync(backupsDir, { recursive: true, mode: 0o700 });
  }
  try {
    fs.chmodSync(backupsDir, 0o700);
  } catch {
    // Ignore chmod failures on non-POSIX volumes
  }
}

export function listPreMigrationSnapshots(
  backupsDir: string = resolveSnapshotsDir()
): PreMigrationSnapshotInfo[] {
  if (!fs.existsSync(backupsDir)) {
    return [];
  }

  const entries = fs.readdirSync(backupsDir);
  const snapshots: Array<PreMigrationSnapshotInfo & { mtimeMs: number }> = [];

  for (const name of entries) {
    if (!isValidSnapshotFilename(name)) continue;
    const fullPath = path.join(backupsDir, name);
    try {
      const stat = fs.lstatSync(fullPath);
      if (stat.isSymbolicLink() || !stat.isFile()) continue;
      snapshots.push({
        filename: name,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
        mtimeMs: stat.mtimeMs,
      });
    } catch {
      // Skip transient or unreadable entries
    }
  }

  snapshots.sort(
    (a, b) => b.mtimeMs - a.mtimeMs || b.filename.localeCompare(a.filename)
  );

  return snapshots.map(({ filename, sizeBytes, createdAt }) => ({
    filename,
    sizeBytes,
    createdAt,
  }));
}

export function prunePreMigrationSnapshots(
  backupsDir: string = resolveSnapshotsDir(),
  maxRetained: number = MAX_RETAINED_SNAPSHOTS
): string[] {
  const safeMax = Math.max(1, Math.floor(maxRetained));
  const snapshots = listPreMigrationSnapshots(backupsDir);
  const removed: string[] = [];

  if (snapshots.length <= safeMax) {
    return removed;
  }

  const resolvedRoot = path.resolve(backupsDir);
  const toDelete = snapshots.slice(safeMax);

  for (const item of toDelete) {
    const candidate = path.resolve(resolvedRoot, item.filename);
    if (!candidate.startsWith(`${resolvedRoot}${path.sep}`)) continue;
    try {
      const stat = fs.lstatSync(candidate);
      if (stat.isSymbolicLink() || !stat.isFile()) continue;
      fs.unlinkSync(candidate);
      removed.push(item.filename);
    } catch {
      // Best-effort pruning
    }
  }

  return removed;
}

export function capturePreMigrationSnapshot(
  liveDb: Database.Database,
  dbPath: string,
  maxRetained: number = MAX_RETAINED_SNAPSHOTS
): PreMigrationSnapshotInfo {
  const backupsDir = resolveSnapshotsDir(dbPath);
  ensureSnapshotsDir(backupsDir);

  const filename = buildSnapshotFilename(backupsDir);
  const targetPath = path.join(backupsDir, filename);
  const escapedPath = targetPath.replace(/'/g, "''");

  liveDb.exec(`VACUUM INTO '${escapedPath}'`);

  try {
    fs.chmodSync(targetPath, 0o600);
  } catch {
    // Ignore chmod failures on non-POSIX volumes
  }

  const stat = fs.lstatSync(targetPath);
  prunePreMigrationSnapshots(backupsDir, maxRetained);

  return {
    filename,
    sizeBytes: stat.size,
    createdAt: stat.mtime.toISOString(),
  };
}

export function resolvePreMigrationSnapshotPath(
  filename: string,
  backupsDir: string = resolveSnapshotsDir()
): { valid: boolean; filePath: string | null; info: PreMigrationSnapshotInfo | null } {
  if (!isValidSnapshotFilename(filename)) {
    return { valid: false, filePath: null, info: null };
  }

  const resolvedRoot = path.resolve(backupsDir);
  const candidate = path.resolve(resolvedRoot, filename);
  if (!candidate.startsWith(`${resolvedRoot}${path.sep}`)) {
    return { valid: false, filePath: null, info: null };
  }

  try {
    const stat = fs.lstatSync(candidate);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      return { valid: false, filePath: null, info: null };
    }
    return {
      valid: true,
      filePath: candidate,
      info: {
        filename,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
      },
    };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'ENOENT') {
      return { valid: true, filePath: null, info: null };
    }
    throw err;
  }
}

export function deletePreMigrationSnapshot(
  filename: string,
  backupsDir: string = resolveSnapshotsDir()
): { valid: boolean; deleted: boolean } {
  const resolved = resolvePreMigrationSnapshotPath(filename, backupsDir);
  if (!resolved.valid) {
    return { valid: false, deleted: false };
  }
  if (!resolved.filePath) {
    return { valid: true, deleted: false };
  }

  fs.unlinkSync(resolved.filePath);
  return { valid: true, deleted: true };
}