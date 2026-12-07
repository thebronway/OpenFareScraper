import { closeDb } from '@/db/index';
import { closeBrowserContext } from '@/scraper/browserManager';

export function registerShutdownHandlers(): void {
  const globalFlag = '__ofsShutdownRegistered';
  if ((globalThis as Record<string, unknown>)[globalFlag]) {
    return;
  }
  (globalThis as Record<string, unknown>)[globalFlag] = true;

  let shuttingDown = false;

  const handleShutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;

    console.log(`[Shutdown] Received ${signal}, closing Chromium and SQLite...`);

    try {
      await closeBrowserContext();
    } catch (err) {
      console.error('[Shutdown] Error closing Chromium context:', err);
    }

    try {
      closeDb();
    } catch (err) {
      console.error('[Shutdown] Error closing SQLite database:', err);
    }

    process.exit(0);
  };

  process.once('SIGTERM', () => {
    void handleShutdown('SIGTERM');
  });

  process.once('SIGINT', () => {
    void handleShutdown('SIGINT');
  });
}