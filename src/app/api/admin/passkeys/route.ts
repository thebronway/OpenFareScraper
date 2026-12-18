import { NextRequest } from 'next/server';
import { authDb } from '@/db/auth';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  return noStoreJson({
    passkeys: authDb.listPasskeys(),
  });
}