import { connectionCooldownsDb, type CooldownScope } from '@/db/connectionCooldowns';
import { connectionsDb } from '@/db/connections';
import { settingsDb } from '@/db/settings';
import type { ScraperProvider } from '@/types';
import { currentConnection, reportConnectionProblem } from './connectionContext';
import { connectionRestId, DIRECT_CONNECTION, selectConnectionForEngine, type ActiveConnection } from './connectionSelection';

/** An offline connection is tried again after this long. It is often a brief network problem. */
export const OFFLINE_REST_MINUTES = 5;

/**
 * Chromium network errors that can mean the connection itself is down. A search that fails with
 * one of these is only treated as offline after a connection test confirms it.
 */
const NETWORK_ERROR_PATTERN =
  /net::ERR_(TUNNEL_CONNECTION_FAILED|PROXY_CONNECTION_FAILED|PROXY_AUTH_UNSUPPORTED|PROXY_CERTIFICATE_INVALID|SOCKS_CONNECTION_FAILED|INTERNET_DISCONNECTED|NAME_NOT_RESOLVED|NAME_RESOLUTION_FAILED|CONNECTION_REFUSED|CONNECTION_RESET|CONNECTION_CLOSED|CONNECTION_TIMED_OUT|TIMED_OUT|ADDRESS_UNREACHABLE|NETWORK_CHANGED|NETWORK_ACCESS_DENIED|EMPTY_RESPONSE)\b/;

export function isPossibleNetworkError(message: string | null | undefined): boolean {
  return Boolean(message && NETWORK_ERROR_PATTERN.test(message));
}

function restUntil(minutes: number, now: Date = new Date()): string {
  return new Date(now.getTime() + minutes * 60 * 1000).toISOString();
}

export function restConnection(
  connection: ActiveConnection,
  scope: CooldownScope,
  minutes: number,
  reason: string
): string {
  const until = restUntil(minutes);
  connectionCooldownsDb.set(connectionRestId(connection), scope, until, reason.slice(0, 300));
  return until;
}

/** The connection the current search is using, or the one it would use. */
function resolveConnection(engine: ScraperProvider): ActiveConnection {
  const fromContext = currentConnection();
  if (fromContext) return fromContext;
  const settings = settingsDb.get();
  const selection = selectConnectionForEngine(
    settings.connectionMode,
    connectionsDb.list(),
    engine,
    connectionCooldownsDb.listActive()
  );
  return selection.ok ? selection.connection : DIRECT_CONNECTION;
}

/**
 * A site blocked the current connection. It rests for that engine only, for the engine's
 * cooldown from Guardrails. Returns when it can be used again.
 */
export function reportConnectionBlocked(engine: ScraperProvider, reason: string): string {
  const settings = settingsDb.get();
  const minutes = engine === 'kayak' ? settings.kayakCooldownMinutes : settings.googleCooldownMinutes;
  const connection = resolveConnection(engine);
  const retryAfter = restConnection(connection, engine, minutes, reason);
  reportConnectionProblem({ kind: 'blocked', reason, retryAfter });
  return retryAfter;
}

/** The connection did not work. It rests for every engine for OFFLINE_REST_MINUTES. */
export function reportConnectionOffline(connection: ActiveConnection, reason: string): string {
  return restConnection(connection, 'offline', OFFLINE_REST_MINUTES, reason);
}
