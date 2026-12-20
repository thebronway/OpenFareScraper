import type { ConnectionCooldown } from '@/db/connectionCooldowns';
import type { StoredConnection } from '@/db/connections';
import type { ConnectionMode, ScraperProvider } from '@/types';

export type ActiveConnection =
  | { kind: 'direct'; id: null; name: 'Direct'; proxyUrl: null }
  | { kind: 'proxy'; id: number; name: string; proxyUrl: string };

export const DIRECT_CONNECTION: ActiveConnection = {
  kind: 'direct',
  id: null,
  name: 'Direct',
  proxyUrl: null,
};

export const NO_PROXY_AVAILABLE_MESSAGE =
  'Always use a proxy is on, but no proxy is turned on. Turn one on in Settings → Connections, or choose Use a proxy only when blocked.';

export type ConnectionSelection =
  | { ok: true; connection: ActiveConnection }
  | { ok: false; reason: string };

/** Proxies a search may use, in order: turned on and with a readable address. */
export function usableProxies(connections: StoredConnection[]): StoredConnection[] {
  return connections
    .filter((c) => c.enabled && c.proxyUrl)
    .sort((a, b) => a.position - b.position || a.id - b.id);
}

/**
 * Picks the connection for the next search. Always use a proxy takes the first usable proxy and
 * never falls back to the direct connection. Use a proxy only when blocked starts with direct.
 */
export function selectConnection(
  mode: ConnectionMode,
  connections: StoredConnection[]
): ConnectionSelection {
  if (mode === 'proxy_when_blocked') {
    return { ok: true, connection: DIRECT_CONNECTION };
  }

  const first = usableProxies(connections)[0];
  if (!first || !first.proxyUrl) {
    return { ok: false, reason: NO_PROXY_AVAILABLE_MESSAGE };
  }
  return {
    ok: true,
    connection: { kind: 'proxy', id: first.id, name: first.name, proxyUrl: first.proxyUrl },
  };
}

/** Connections a search may try in this mode, in order. Rests are not considered here. */
export function candidateConnections(
  mode: ConnectionMode,
  connections: StoredConnection[]
): ActiveConnection[] {
  const proxies: ActiveConnection[] = usableProxies(connections).map((c) => ({
    kind: 'proxy',
    id: c.id,
    name: c.name,
    proxyUrl: c.proxyUrl as string,
  }));
  return mode === 'proxy_when_blocked' ? [DIRECT_CONNECTION, ...proxies] : proxies;
}

/** The id rests are stored under: 0 for Direct, otherwise the proxy's id. */
export function connectionRestId(connection: ActiveConnection): number {
  return connection.kind === 'direct' ? 0 : connection.id;
}

/** Rests that stop this connection being used for this engine: blocked on it, or offline. */
export function restsBlockingEngine(
  connection: ActiveConnection,
  engine: ScraperProvider,
  rests: ConnectionCooldown[]
): ConnectionCooldown[] {
  const id = connectionRestId(connection);
  return rests.filter(
    (r) => r.connectionId === id && (r.scope === engine || r.scope === 'offline')
  );
}

export type EngineConnectionSelection =
  | { ok: true; connection: ActiveConnection }
  | { ok: false; kind: 'no_proxy' | 'all_resting'; reason: string; retryAfter: string | null };

const ENGINE_LABELS: Record<ScraperProvider, string> = {
  google: 'Google Flights',
  kayak: 'KAYAK',
};

/**
 * Picks the connection for an engine: the first in order that is not resting for it.
 * Returns why none can be used, and when the first one will be ready again.
 */
export function selectConnectionForEngine(
  mode: ConnectionMode,
  connections: StoredConnection[],
  engine: ScraperProvider,
  rests: ConnectionCooldown[]
): EngineConnectionSelection {
  const candidates = candidateConnections(mode, connections);
  if (candidates.length === 0) {
    return { ok: false, kind: 'no_proxy', reason: NO_PROXY_AVAILABLE_MESSAGE, retryAfter: null };
  }

  let earliest: string | null = null;
  for (const candidate of candidates) {
    const blocking = restsBlockingEngine(candidate, engine, rests);
    if (blocking.length === 0) return { ok: true, connection: candidate };
    // A connection is ready again when its last blocking rest ends
    const readyAt = blocking.map((r) => r.until).sort().at(-1) as string;
    if (!earliest || readyAt < earliest) earliest = readyAt;
  }

  return {
    ok: false,
    kind: 'all_resting',
    reason: `Every connection is resting for ${ENGINE_LABELS[engine]} after being blocked or offline.`,
    retryAfter: earliest,
  };
}

/**
 * Checks a planned change against the safety rule: Always use a proxy needs at least one proxy
 * turned on. Returns an error message, or null when the change is allowed.
 */
export function checkAlwaysModeRule(
  mode: ConnectionMode,
  connectionsAfterChange: Array<Pick<StoredConnection, 'enabled'>>
): string | null {
  if (mode !== 'always_proxy') return null;
  if (connectionsAfterChange.some((c) => c.enabled)) return null;
  return 'Always use a proxy needs at least one proxy turned on. Turn another proxy on first, or choose Use a proxy only when blocked.';
}
