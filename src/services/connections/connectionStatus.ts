import type { ConnectionCooldown } from '@/db/connectionCooldowns';
import type { StoredConnection } from '@/db/connections';
import type {
  ConnectionMode,
  ConnectionStatusItem,
  ConnectionsStatus,
  EngineConnectionStatus,
  ScraperProvider,
} from '@/types';
import {
  candidateConnections,
  connectionRestId,
  DIRECT_CONNECTION,
  restsBlockingEngine,
  selectConnectionForEngine,
  type ActiveConnection,
} from './connectionSelection';

function engineStatus(
  mode: ConnectionMode,
  connections: StoredConnection[],
  engine: ScraperProvider,
  rests: ConnectionCooldown[]
): EngineConnectionStatus {
  const selection = selectConnectionForEngine(mode, connections, engine, rests);
  if (!selection.ok) {
    return {
      state: selection.kind,
      connection: null,
      usingBackup: false,
      reason: selection.reason,
      retryAfter: selection.retryAfter,
    };
  }

  // Connections ahead of the chosen one are skipped because they are resting
  const preferred = candidateConnections(mode, connections)[0] as ActiveConnection;
  const usingBackup = connectionRestId(preferred) !== connectionRestId(selection.connection);
  const preferredRests = usingBackup ? restsBlockingEngine(preferred, engine, rests) : [];
  const latest = preferredRests.slice().sort((a, b) => a.until.localeCompare(b.until)).at(-1);

  return {
    state: 'ready',
    connection: selection.connection.name,
    usingBackup,
    reason: latest?.reason ?? null,
    retryAfter: latest?.until ?? null,
  };
}

function restsFor(id: number, rests: ConnectionCooldown[]): ConnectionStatusItem['rests'] {
  return rests
    .filter((r) => r.connectionId === id)
    .map((r) => ({ scope: r.scope, until: r.until, reason: r.reason }));
}

/**
 * Which connection each engine will use next, whether that is a backup, and which connections
 * are resting. Contains names only, never proxy addresses.
 */
export function buildConnectionsStatus(
  mode: ConnectionMode,
  connections: StoredConnection[],
  rests: ConnectionCooldown[]
): ConnectionsStatus {
  const proxies = connections
    .slice()
    .sort((a, b) => a.position - b.position || a.id - b.id)
    .map<ConnectionStatusItem>((c) => ({
      id: c.id,
      kind: 'proxy',
      name: c.name,
      enabled: c.enabled,
      usable: c.enabled && Boolean(c.proxyUrl),
      rests: restsFor(c.id, rests),
    }));

  const direct: ConnectionStatusItem = {
    id: null,
    kind: 'direct',
    name: DIRECT_CONNECTION.name,
    enabled: mode === 'proxy_when_blocked',
    usable: mode === 'proxy_when_blocked',
    rests: restsFor(0, rests),
  };

  return {
    mode,
    google: engineStatus(mode, connections, 'google', rests),
    kayak: engineStatus(mode, connections, 'kayak', rests),
    connections: [direct, ...proxies],
  };
}
