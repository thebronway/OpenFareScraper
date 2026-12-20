import { connectionCooldownsDb } from '@/db/connectionCooldowns';
import { connectionsDb, MAX_CONNECTIONS, type ConnectionUpdateInput, type NewConnectionInput } from '@/db/connections';
import { settingsDb } from '@/db/settings';
import { removeConnectionProfile } from '@/scraper/browserManager';
import type { PublicScraperSettings } from '@/types';
import { checkAlwaysModeRule } from './connectionSelection';

export type MutationResult =
  | { ok: true; settings: PublicScraperSettings }
  | { ok: false; status: number; error: string };

function done(): MutationResult {
  return { ok: true, settings: settingsDb.getPublic() };
}

function fail(status: number, error: string): MutationResult {
  return { ok: false, status, error };
}

export function addConnection(input: NewConnectionInput): MutationResult {
  if (connectionsDb.count() >= MAX_CONNECTIONS) {
    return fail(400, `You can save up to ${MAX_CONNECTIONS} proxies.`);
  }
  connectionsDb.create(input);
  return done();
}

export function updateConnection(id: number, input: ConnectionUpdateInput): MutationResult {
  const current = connectionsDb.get(id);
  if (!current) return fail(404, 'Proxy not found.');

  if (input.enabled === false) {
    const after = connectionsDb
      .list()
      .map((c) => (c.id === id ? { ...c, enabled: false } : c));
    const ruleError = checkAlwaysModeRule(settingsDb.get().connectionMode, after);
    if (ruleError) return fail(400, ruleError);
  }

  connectionsDb.update(id, input);
  return done();
}

export function deleteConnection(id: number): MutationResult {
  const current = connectionsDb.get(id);
  if (!current) return fail(404, 'Proxy not found.');

  const after = connectionsDb.list().filter((c) => c.id !== id);
  const ruleError = checkAlwaysModeRule(settingsDb.get().connectionMode, after);
  if (ruleError) return fail(400, ruleError);

  connectionsDb.remove(id);
  connectionCooldownsDb.clearConnection(id);
  removeConnectionProfile(id);
  return done();
}

export function reorderConnections(ids: number[]): MutationResult {
  if (new Set(ids).size !== ids.length || !connectionsDb.reorder(ids)) {
    return fail(400, 'The new order must list every saved proxy once.');
  }
  return done();
}
