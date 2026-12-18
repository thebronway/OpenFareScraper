import { db } from './index';

export type ReleaseSyncStatus = 'never' | 'ok' | 'offline' | 'error';

export interface ReleaseSyncStateRow {
  id: number;
  latestVersion: string | null;
  announcementsJson: string;
  lastCheckedAt: string | null;
  lastSyncStatus: ReleaseSyncStatus;
  dismissedUpdateVersion: string | null;
  dismissedUpdateUntil: string | null;
  dismissedAnnouncementIds: string;
}

export const releaseSyncDb = {
  getState(): ReleaseSyncStateRow {
    return db
      .prepare('SELECT * FROM release_sync_state WHERE id = 1')
      .get() as ReleaseSyncStateRow;
  },

  saveResult(input: {
    checkedAt: string;
    latestVersion: string | null;
    announcementsJson: string;
    lastSyncStatus: ReleaseSyncStatus;
  }): void {
    db.prepare(
      `UPDATE release_sync_state
       SET lastCheckedAt = ?,
           latestVersion = ?,
           announcementsJson = ?,
           lastSyncStatus = ?
       WHERE id = 1`
    ).run(
      input.checkedAt,
      input.latestVersion,
      input.announcementsJson,
      input.lastSyncStatus
    );
  },

  dismissUpdate(version: string, mode: '24h' | 'forever'): void {
    const until =
      mode === '24h'
        ? new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
        : null;

    db.prepare(
      `UPDATE release_sync_state
       SET dismissedUpdateVersion = ?,
           dismissedUpdateUntil = ?
       WHERE id = 1`
    ).run(version, until);
  },

  dismissAnnouncement(id: string): void {
    const current = this.getState();
    let existing: string[] = [];
    if (current.dismissedAnnouncementIds) {
      try {
        const parsed = JSON.parse(current.dismissedAnnouncementIds);
        if (Array.isArray(parsed)) {
          existing = parsed.filter((v): v is string => typeof v === 'string');
        }
      } catch {
        existing = [];
      }
    }

    if (!existing.includes(id)) {
      existing.push(id);
    }

    db.prepare(
      `UPDATE release_sync_state
       SET dismissedAnnouncementIds = ?
       WHERE id = 1`
    ).run(JSON.stringify(existing.slice(-200)));
  },
};