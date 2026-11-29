import { NextRequest, NextResponse } from 'next/server';
import {
  listAdminSessions,
  revokeAdminSessionById,
} from '@/db/sessions';
import { clearSessionCookie, getAdminSession } from '@/utils/auth';

export const dynamic = 'force-dynamic';

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const currentSession = getAdminSession(req);
  if (!currentSession) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const sessionId = Number(context.params.id);
  if (!Number.isInteger(sessionId) || sessionId <= 0) {
    return NextResponse.json({ error: 'Invalid session ID.' }, { status: 400 });
  }

  const revoked = revokeAdminSessionById(sessionId);
  if (!revoked) {
    return NextResponse.json({ error: 'Session not found.' }, { status: 404 });
  }

  const revokedCurrent = sessionId === currentSession.id;
  const res = NextResponse.json({
    ok: true,
    revokedCurrent,
    sessions: revokedCurrent ? [] : listAdminSessions(currentSession.id),
  });

  if (revokedCurrent) {
    clearSessionCookie(res);
  }

  return res;
}