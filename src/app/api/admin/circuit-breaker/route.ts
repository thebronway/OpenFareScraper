import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getPublicSettings, resetGoogleCircuitBreaker, resetKayakCircuitBreaker } from '@/db/settings';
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

  if (target === 'google' || target === 'all') {
    resetGoogleCircuitBreaker();
  }
  if (target === 'kayak' || target === 'all') {
    resetKayakCircuitBreaker();
  }

  return noStoreJson({
    ok: true,
    reset: target,
    settings: getPublicSettings(),
  });
}