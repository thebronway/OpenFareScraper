export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { ensureDbReady } = await import('@/db/index');
    ensureDbReady();

    const { registerShutdownHandlers } = await import('@/services/shutdown');
    registerShutdownHandlers();
  }
}