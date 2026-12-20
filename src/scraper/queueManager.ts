import { settingsDb } from '@/db/settings';
import type { ScraperProvider } from '@/types';
import { abortableSleep, ScrapeCancelledError, throwIfCancelled } from './cancellation/scrapeAbort';

interface QueueItem<T> {
  provider: ScraperProvider;
  task: () => Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
  signal?: AbortSignal;
  detachAbort?: () => void;
  onPositionChange?: (position: number) => void;
  onPacingWait?: (waitMs: number) => void;
}

export interface EnqueueOptions {
  /** Aborting removes a waiting search from the queue without running it. */
  signal?: AbortSignal;
  /** Called with the search's place in line (1 = next) whenever it changes. */
  onPositionChange?: (position: number) => void;
  /** Called before the pacing wait that runs just before this search starts. */
  onPacingWait?: (waitMs: number) => void;
}

const pendingQueue: QueueItem<unknown>[] = [];
let activeWorker = false;
const lastCompletedByProvider: Record<ScraperProvider, number> = {
  google: 0,
  kayak: 0,
};

function randomJitterMs(minMs: number, maxMs: number): number {
  const safeMin = Math.max(0, Math.floor(minMs));
  const safeMax = Math.max(safeMin, Math.floor(maxMs));
  if (safeMax === safeMin) return safeMin;
  return safeMin + Math.floor(Math.random() * (safeMax - safeMin + 1));
}

function notifyQueuePositions(): void {
  pendingQueue.forEach((item, index) => {
    try {
      item.onPositionChange?.(index + 1);
    } catch {
      // Listeners must not break the queue
    }
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Waits for per-engine human pacing only if the same upstream provider was queried recently.
 * Switching between Google Flights and KAYAK incurs 0ms cross-engine wait unless the target
 * provider itself is still inside its own jitter window.
 */
export async function waitForProviderPacing(
  provider: ScraperProvider,
  sleepFn: (ms: number) => Promise<void> = sleep
): Promise<number> {
  const lastCompleted = lastCompletedByProvider[provider];
  if (lastCompleted <= 0) {
    return 0;
  }

  const settings = settingsDb.get();
  const isKayak = provider === 'kayak';
  const targetDelay = randomJitterMs(
    isKayak ? settings.kayakMinJitterMs : settings.googleMinJitterMs,
    isKayak ? settings.kayakMaxJitterMs : settings.googleMaxJitterMs
  );
  const elapsed = Date.now() - lastCompleted;
  if (elapsed < targetDelay) {
    const waitMs = targetDelay - elapsed;
    await sleepFn(waitMs);
    return waitMs;
  }
  return 0;
}

export function markProviderCompleted(
  provider: ScraperProvider,
  timestamp: number = Date.now()
): void {
  lastCompletedByProvider[provider] = timestamp;
}

export function resetProviderPacingState(): void {
  lastCompletedByProvider.google = 0;
  lastCompletedByProvider.kayak = 0;
}

async function processNext(): Promise<void> {
  if (activeWorker) return;
  const next = pendingQueue.shift();
  if (!next) return;
  next.detachAbort?.();
  notifyQueuePositions();

  activeWorker = true;
  try {
    await waitForProviderPacing(next.provider, (ms) => {
      next.onPacingWait?.(ms);
      return abortableSleep(ms, next.signal);
    });
    throwIfCancelled(next.signal);

    const result = await next.task();
    next.resolve(result);
  } catch (err) {
    next.reject(err);
  } finally {
    activeWorker = false;
    if (pendingQueue.length > 0) {
      void processNext();
    }
  }
}

export function getQueueDepth(): number {
  return pendingQueue.length + (activeWorker ? 1 : 0);
}

/**
 * Adds a search to the serial queue. If signal aborts while the search is still waiting,
 * it is removed from the queue and rejects with ScrapeCancelledError without running.
 */
export function enqueueScrape<T>(
  task: () => Promise<T>,
  provider: ScraperProvider,
  options: EnqueueOptions = {}
): Promise<T> {
  const { signal } = options;
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ScrapeCancelledError());
      return;
    }

    const item: QueueItem<unknown> = {
      provider,
      task: task as () => Promise<unknown>,
      resolve: resolve as (value: unknown) => void,
      reject,
      signal,
      onPositionChange: options.onPositionChange,
      onPacingWait: options.onPacingWait,
    };

    if (signal) {
      const onAbort = () => {
        const index = pendingQueue.indexOf(item);
        if (index === -1) return;
        pendingQueue.splice(index, 1);
        reject(new ScrapeCancelledError());
        notifyQueuePositions();
      };
      signal.addEventListener('abort', onAbort, { once: true });
      item.detachAbort = () => signal.removeEventListener('abort', onAbort);
    }

    pendingQueue.push(item);
    notifyQueuePositions();
    void processNext();
  });
}