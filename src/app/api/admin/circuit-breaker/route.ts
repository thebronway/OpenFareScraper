import { NextRequest } from 'next/server';
import { getPublicSettings, resetCircuitBreaker } from '@/db/settings';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  resetCircuitBreaker();

  return noStoreJson({
    ok: true,
    settings: getPublicSettings(),
  });
}