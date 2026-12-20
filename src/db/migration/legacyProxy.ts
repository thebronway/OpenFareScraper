import type Database from 'better-sqlite3';

export const LEGACY_PROXY_CONNECTION_NAME = 'Proxy 1';

function readLegacyProxyCiphertext(liveDb: Database.Database): string | null {
  const columns = liveDb.prepare('PRAGMA table_info("settings")').all() as Array<{ name: string }>;
  if (!columns.some((c) => c.name === 'proxyUrl')) return null;
  const row = liveDb.prepare('SELECT proxyUrl FROM settings WHERE id = 1').get() as
    | { proxyUrl?: unknown }
    | undefined;
  const value = row?.proxyUrl;
  return typeof value === 'string' && value.trim() ? value : null;
}

/** True when the database being migrated still has a proxy saved in the old single-proxy column. */
export function hasLegacyProxy(liveDb: Database.Database): boolean {
  return readLegacyProxyCiphertext(liveDb) !== null;
}

/**
 * Moves a proxy saved in the old settings.proxyUrl column into the connections list as Proxy 1.
 * The stored value is copied verbatim, so an encrypted address stays encrypted and is never read.
 */
export function carryLegacyProxyIntoConnections(
  liveDb: Database.Database,
  shadowDb: Database.Database,
  nowIso: string
): boolean {
  const ciphertext = readLegacyProxyCiphertext(liveDb);
  if (!ciphertext) return false;

  const existing = shadowDb.prepare('SELECT COUNT(*) AS n FROM connections').get() as { n: number };
  if (existing.n > 0) return false;

  shadowDb
    .prepare(
      `INSERT INTO connections (kind, name, proxyUrl, enabled, position, createdAt, updatedAt)
       VALUES ('proxy', ?, ?, 1, 0, ?, ?)`
    )
    .run(LEGACY_PROXY_CONNECTION_NAME, ciphertext, nowIso, nowIso);
  return true;
}
