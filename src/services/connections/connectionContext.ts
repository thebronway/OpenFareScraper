import { AsyncLocalStorage } from 'node:async_hooks';
import type { ActiveConnection } from './connectionSelection';

export interface ConnectionProblem {
  kind: 'blocked' | 'offline';
  reason: string;
  retryAfter: string | null;
}

interface ConnectionAttempt {
  connection: ActiveConnection;
  problem: ConnectionProblem | null;
}

const storage = new AsyncLocalStorage<ConnectionAttempt>();

/**
 * Runs one engine attempt on a connection. Code called from it (the browser, block checks and
 * search logs) reads the connection from here, so it does not have to be passed through every call.
 */
export function runOnConnection<T>(
  connection: ActiveConnection,
  fn: () => Promise<T>
): { result: Promise<T>; attempt: ConnectionAttempt } {
  const attempt: ConnectionAttempt = { connection, problem: null };
  return { result: storage.run(attempt, fn), attempt };
}

export function currentConnection(): ActiveConnection | null {
  return storage.getStore()?.connection ?? null;
}

/** Records that the current attempt's connection was blocked or offline. The first problem wins. */
export function reportConnectionProblem(problem: ConnectionProblem): void {
  const attempt = storage.getStore();
  if (attempt && !attempt.problem) attempt.problem = problem;
}
