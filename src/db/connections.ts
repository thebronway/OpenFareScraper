import { db } from './index';
import { decryptIfEncrypted, encryptIfPlaintext, resetEncryptionKeyMismatchFlag } from '@/services/crypto';
import type { PublicConnection } from '@/types';
import { maskProxyUrl } from '@/utils/proxyMask';

export const MAX_CONNECTIONS = 10;

interface ConnectionRow {
  id: number;
  kind: 'proxy';
  name: string;
  proxyUrl: string;
  enabled: number;
  position: number;
  createdAt: string;
  updatedAt: string;
}

/** A saved proxy with its address decrypted. Server-side only. */
export interface StoredConnection {
  id: number;
  kind: 'proxy';
  name: string;
  /** null when the saved address cannot be decrypted with the current key */
  proxyUrl: string | null;
  enabled: boolean;
  position: number;
}

export interface NewConnectionInput {
  name: string;
  proxyUrl: string;
  enabled?: boolean;
}

export interface ConnectionUpdateInput {
  name?: string;
  proxyUrl?: string;
  enabled?: boolean;
}

function toStored(row: ConnectionRow): StoredConnection {
  return {
    id: row.id,
    kind: row.kind,
    name: row.name,
    proxyUrl: decryptIfEncrypted(row.proxyUrl),
    enabled: row.enabled === 1,
    position: row.position,
  };
}

export function toPublicConnection(connection: StoredConnection): PublicConnection {
  return {
    id: connection.id,
    kind: connection.kind,
    name: connection.name,
    maskedUrl: maskProxyUrl(connection.proxyUrl) ?? '****',
    enabled: connection.enabled,
    position: connection.position,
    unreadable: connection.proxyUrl === null,
  };
}

/** Renumbers positions 0..n-1 in the current order, so gaps never build up. */
function renumberPositions(): void {
  const rows = db
    .prepare('SELECT id FROM connections ORDER BY position ASC, id ASC')
    .all() as Array<{ id: number }>;
  const update = db.prepare('UPDATE connections SET position = ? WHERE id = ?');
  rows.forEach((row, index) => update.run(index, row.id));
}

export const connectionsDb = {
  list(): StoredConnection[] {
    const rows = db
      .prepare('SELECT * FROM connections ORDER BY position ASC, id ASC')
      .all() as ConnectionRow[];
    return rows.map(toStored);
  },

  listPublic(): PublicConnection[] {
    return this.list().map(toPublicConnection);
  },

  get(id: number): StoredConnection | null {
    const row = db
      .prepare('SELECT * FROM connections WHERE id = ?')
      .get(id) as ConnectionRow | undefined;
    return row ? toStored(row) : null;
  },

  count(): number {
    const row = db.prepare('SELECT COUNT(*) AS n FROM connections').get() as { n: number };
    return row.n;
  },

  create(input: NewConnectionInput): StoredConnection {
    const now = new Date().toISOString();
    const next = db
      .prepare('SELECT COALESCE(MAX(position) + 1, 0) AS position FROM connections')
      .get() as { position: number };
    const result = db
      .prepare(
        `INSERT INTO connections (kind, name, proxyUrl, enabled, position, createdAt, updatedAt)
         VALUES ('proxy', ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.name,
        encryptIfPlaintext(input.proxyUrl),
        input.enabled === false ? 0 : 1,
        next.position,
        now,
        now
      );
    resetEncryptionKeyMismatchFlag();
    return this.get(Number(result.lastInsertRowid)) as StoredConnection;
  },

  update(id: number, input: ConnectionUpdateInput): StoredConnection | null {
    const current = db
      .prepare('SELECT * FROM connections WHERE id = ?')
      .get(id) as ConnectionRow | undefined;
    if (!current) return null;

    db.prepare(
      `UPDATE connections SET name = ?, proxyUrl = ?, enabled = ?, updatedAt = ? WHERE id = ?`
    ).run(
      input.name ?? current.name,
      input.proxyUrl !== undefined ? encryptIfPlaintext(input.proxyUrl) : current.proxyUrl,
      input.enabled === undefined ? current.enabled : input.enabled ? 1 : 0,
      new Date().toISOString(),
      id
    );
    if (input.proxyUrl !== undefined) {
      resetEncryptionKeyMismatchFlag();
    }
    return this.get(id);
  },

  remove(id: number): boolean {
    const run = db.transaction(() => {
      const result = db.prepare('DELETE FROM connections WHERE id = ?').run(id);
      if (result.changes > 0) renumberPositions();
      return result.changes > 0;
    });
    const removed = run();
    if (removed) resetEncryptionKeyMismatchFlag();
    return removed;
  },

  /** Sets the order. ids must list every saved connection exactly once. */
  reorder(ids: number[]): boolean {
    const run = db.transaction(() => {
      const existing = (db.prepare('SELECT id FROM connections').all() as Array<{ id: number }>)
        .map((r) => r.id)
        .sort((a, b) => a - b);
      const requested = [...ids].sort((a, b) => a - b);
      if (
        existing.length !== requested.length ||
        existing.some((id, i) => id !== requested[i])
      ) {
        return false;
      }
      const update = db.prepare('UPDATE connections SET position = ?, updatedAt = ? WHERE id = ?');
      const now = new Date().toISOString();
      ids.forEach((id, index) => update.run(index, now, id));
      return true;
    });
    return run();
  },

  /** Replaces every saved connection, in order. Used by backup restore. */
  replaceAll(entries: NewConnectionInput[]): void {
    const run = db.transaction(() => {
      db.prepare('DELETE FROM connections').run();
      for (const entry of entries) this.create(entry);
    });
    run();
    resetEncryptionKeyMismatchFlag();
  },
};
