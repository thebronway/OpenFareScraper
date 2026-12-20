import { connectionCooldownsDb } from '@/db/connectionCooldowns';
import { connectionsDb } from '@/db/connections';
import { settingsDb } from '@/db/settings';
import { runOnConnection, type ConnectionProblem } from '@/services/connections/connectionContext';
import { isPossibleNetworkError, reportConnectionOffline } from '@/services/connections/connectionRests';
import { selectConnectionForEngine, type ActiveConnection, type EngineConnectionSelection } from '@/services/connections/connectionSelection';
import { testConnection, type ConnectionTestResult } from '@/services/connections/connectionTest';
import type { ScrapeConnectionUse, ScrapeExecutionResult, ScrapeRequest, ScraperProvider } from '@/types';
import { abortableSleep, type ScrapeRunControl } from './cancellation/scrapeAbort';
import { emitProgress } from './progress/scrapeProgress';

export type EngineRunner = (
  req: ScrapeRequest,
  apiKeyId: number | null,
  control?: ScrapeRunControl
) => Promise<ScrapeExecutionResult>;

export interface FailoverDeps {
  selectConnection: (engine: ScraperProvider) => EngineConnectionSelection;
  testConnection: (proxyUrl: string | null) => Promise<ConnectionTestResult>;
  markOffline: (connection: ActiveConnection, reason: string) => string;
  pauseBetweenAttemptsMs: (engine: ScraperProvider) => number;
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
}

const defaultDeps: FailoverDeps = {
  selectConnection: (engine) => {
    const settings = settingsDb.get();
    return selectConnectionForEngine(
      settings.connectionMode,
      connectionsDb.list(),
      engine,
      connectionCooldownsDb.listActive()
    );
  },
  testConnection: (proxyUrl) => testConnection(proxyUrl),
  markOffline: reportConnectionOffline,
  // The engine's usual random pause, so the retry does not follow the block immediately
  pauseBetweenAttemptsMs: (engine) => {
    const s = settingsDb.get();
    const min = engine === 'kayak' ? s.kayakMinJitterMs : s.googleMinJitterMs;
    const max = engine === 'kayak' ? s.kayakMaxJitterMs : s.googleMaxJitterMs;
    return Math.round(min + Math.random() * Math.max(0, max - min));
  },
  sleep: abortableSleep,
};

interface AttemptOutcome {
  result: ScrapeExecutionResult;
  problem: ConnectionProblem | null;
}

async function runAttempt(
  connection: ActiveConnection,
  run: () => Promise<ScrapeExecutionResult>,
  deps: FailoverDeps
): Promise<AttemptOutcome> {
  const { result, attempt } = runOnConnection(connection, run);
  const outcome = await result;
  if (attempt.problem) return { result: outcome, problem: attempt.problem };

  // A network error only counts as offline when a connection test confirms it
  if (
    outcome.response.status === 'Error' &&
    isPossibleNetworkError(outcome.response.errorMessage)
  ) {
    const check = await deps.testConnection(connection.proxyUrl);
    if (!check.ok) {
      const reason = `${connection.name} is offline: ${check.error ?? 'the connection test failed.'}`;
      const retryAfter = deps.markOffline(connection, reason);
      return { result: outcome, problem: { kind: 'offline', reason, retryAfter } };
    }
  }

  return { result: outcome, problem: null };
}

function withConnectionUse(
  result: ScrapeExecutionResult,
  use: ScrapeConnectionUse
): ScrapeExecutionResult {
  return {
    ...result,
    response: { ...result.response, meta: { ...result.response.meta, connections: [use] } },
  };
}

/**
 * Runs an engine on the first connection that is not resting. If that connection is blocked or
 * offline, it rests and the search is retried once on the next connection in the list.
 */
export function withConnectionFailover(
  engine: ScraperProvider,
  runner: EngineRunner,
  overrides?: Partial<FailoverDeps>
): EngineRunner {
  const deps = { ...defaultDeps, ...overrides };

  return async (req, apiKeyId, control) => {
    const first = deps.selectConnection(engine);
    if (!first.ok) {
      // The engine's own pre-check reports why no connection can be used
      return runner(req, apiKeyId, control);
    }

    const run = () => runner(req, apiKeyId, control);
    const firstAttempt = await runAttempt(first.connection, run, deps);
    const firstUse: ScrapeConnectionUse = {
      engine,
      connection: first.connection.name,
      switchedFrom: null,
      switchReason: null,
    };
    if (!firstAttempt.problem || control?.signal?.aborted) {
      return withConnectionUse(firstAttempt.result, firstUse);
    }

    // The connection that failed is resting now, so this picks the next one
    const second = deps.selectConnection(engine);
    if (!second.ok) {
      return withConnectionUse(firstAttempt.result, firstUse);
    }

    emitProgress(control?.onProgress, {
      type: 'connection_switch',
      engine,
      fromConnection: first.connection.name,
      toConnection: second.connection.name,
      detail: firstAttempt.problem.reason,
    });

    const waitMs = deps.pauseBetweenAttemptsMs(engine);
    emitProgress(control?.onProgress, { type: 'waiting', engine, reason: 'retry', waitMs });
    try {
      await deps.sleep(waitMs, control?.signal);
    } catch {
      // Cancelled while waiting: report the first attempt
      return withConnectionUse(firstAttempt.result, firstUse);
    }

    const secondAttempt = await runAttempt(second.connection, run, deps);
    return withConnectionUse(secondAttempt.result, {
      engine,
      connection: second.connection.name,
      switchedFrom: first.connection.name,
      switchReason: firstAttempt.problem.reason,
    });
  };
}
