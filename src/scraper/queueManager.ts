import { getSettings } from '@/db/settings';
import type { ScraperProvider } from '@/types';

interface QueueItem<T> {
  provider: ScraperProvider;
  task: () => Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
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

  const settings = getSettings();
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

  activeWorker = true;
  try {
    await waitForProviderPacing(next.provider);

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

export function enqueueScrape<T>(
  task: () => Promise<T>,
  provider: ScraperProvider = 'google'
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    pendingQueue.push({
      provider,
      task: task as () => Promise<unknown>,
      resolve: resolve as (value: unknown) => void,
      reject,
    });
    void processNext();
  });
}