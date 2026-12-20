import { NextRequest } from 'next/server';
import { z } from 'zod';
import { connectionCooldownsDb } from '@/db/connectionCooldowns';
import { settingsDb } from '@/db/settings';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';

export const dynamic = 'force-dynamic';

const resetCircuitBreakerSchema = z.object({
  provider: z.enum(['google', 'kayak', 'all']).default('all'),
});

export async function POST(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  let target: 'google' | 'kayak' | 'all' = 'all';

  const rawText = await req.text().catch(() => '');
  if (rawText.trim().length > 0) {
    let rawBody: unknown;
    try {
      rawBody = JSON.parse(rawText);
    } catch {
      return noStoreJson(
        { error: 'Invalid JSON request body.' },
        { status: 400 }
      );
    }

    const parsed = resetCircuitBreakerSchema.safeParse(rawBody);
    if (!parsed.success) {
      return noStoreJson(
        { error: parsed.error.issues[0]?.message ?? 'Invalid circuit breaker reset target.' },
        { status: 400 }
      );
    }
    target = parsed.data.provider;
  }

  // Ending a cooldown early also ends the engine's block rests on every connection
  if (target === 'google' || target === 'all') {
    settingsDb.resetGoogleCircuitBreaker();
    connectionCooldownsDb.clearEngine('google');
  }
  if (target === 'kayak' || target === 'all') {
    settingsDb.resetKayakCircuitBreaker();
    connectionCooldownsDb.clearEngine('kayak');
  }

  return noStoreJson({
    ok: true,
    reset: target,
    settings: settingsDb.getPublic(),
  });
}