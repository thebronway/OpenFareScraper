import { NextRequest } from 'next/server';
import { listAdminSessions, revokeOtherAdminSessions } from '@/db/sessions';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  return noStoreJson({
    sessions: listAdminSessions(guard.session.id),
  });
}

export async function DELETE(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  const revokedCount = revokeOtherAdminSessions(guard.session.id);

  return noStoreJson({
    ok: true,
    revokedCount,
    sessions: listAdminSessions(guard.session.id),
  });
}