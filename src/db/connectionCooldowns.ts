import { db } from './index';
import type { ScraperProvider } from '@/types';

export type CooldownScope = ScraperProvider | 'offline';

/** connectionId used for the Direct connection, which has no row in connections */
export const DIRECT_CONNECTION_ID = 0;

export interface ConnectionCooldown {
  connectionId: number;
  scope: CooldownScope;
  until: string;
  reason: string | null;
}

export const connectionCooldownsDb = {
  /** Rests that have not ended yet. Ended rests are deleted. */
  listActive(now: Date = new Date()): ConnectionCooldown[] {
    const nowIso = now.toISOString();
    db.prepare('DELETE FROM connection_cooldowns WHERE until <= ?').run(nowIso);
    return db
      .prepare('SELECT connectionId, scope, until, reason FROM connection_cooldowns ORDER BY until ASC')
      .all() as ConnectionCooldown[];
  },

  set(connectionId: number, scope: CooldownScope, until: string, reason: string | null): void {
    db.prepare(
      `INSERT INTO connection_cooldowns (connectionId, scope, until, reason, createdAt)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(connectionId, scope) DO UPDATE SET until = excluded.until, reason = excluded.reason`
    ).run(connectionId, scope, until, reason, new Date().toISOString());
  },

  /** Ends every block rest for one engine, e.g. when an admin ends a cooldown early. */
  clearEngine(engine: ScraperProvider): void {
    db.prepare('DELETE FROM connection_cooldowns WHERE scope = ?').run(engine);
  },

  clearConnection(connectionId: number): void {
    db.prepare('DELETE FROM connection_cooldowns WHERE connectionId = ?').run(connectionId);
  },
};
