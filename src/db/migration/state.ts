import type { MigrationFailureNotice } from './types';

const GLOBAL_STATE_KEY = '__ofsDbMigrationFailureState';

interface MigrationGlobalContainer {
  [GLOBAL_STATE_KEY]?: MigrationFailureNotice | null;
}

function getStore(): MigrationGlobalContainer {
  return globalThis as unknown as MigrationGlobalContainer;
}

export function getMigrationFailure(): MigrationFailureNotice | null {
  return getStore()[GLOBAL_STATE_KEY] ?? null;
}

export function isMigrationFailed(): boolean {
  return getMigrationFailure() !== null;
}

export function setMigrationFailed(
  reason: string,
  snapshotFilename: string | null = null
): MigrationFailureNotice {
  const notice: MigrationFailureNotice = {
    failedAt: new Date().toISOString(),
    reason,
    snapshotFilename,
  };
  getStore()[GLOBAL_STATE_KEY] = notice;
  return notice;
}

export function clearMigrationFailure(): void {
  getStore()[GLOBAL_STATE_KEY] = null;
}