import { NextRequest } from 'next/server';
import { authDb } from '@/db/auth';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  return noStoreJson({
    sessions: authDb.listSessions(guard.session.id),
  });
}

export async function DELETE(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  const revokedCount = authDb.revokeOtherSessions(guard.session.id);

  return noStoreJson({
    ok: true,
    revokedCount,
    sessions: authDb.listSessions(guard.session.id),
  });
}