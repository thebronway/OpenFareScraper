import { NextRequest } from 'next/server';
import { authDb } from '@/db/auth';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';
import { clearSessionCookie } from '@/utils/auth';

export const dynamic = 'force-dynamic';

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;
  const currentSession = guard.session;

  const sessionId = Number(context.params.id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return noStoreJson({ error: 'Invalid session ID.' }, { status: 400 });
  }

  const revoked = authDb.revokeSessionById(sessionId);
  if (!revoked) {
    return noStoreJson({ error: 'Session not found.' }, { status: 404 });
  }

  const revokedCurrent = sessionId === currentSession.id;
  const res = noStoreJson({
    ok: true,
    revokedCurrent,
    sessions: revokedCurrent ? [] : authDb.listSessions(currentSession.id),
  });

  if (revokedCurrent) {
    clearSessionCookie(res);
  }

  return res;
}