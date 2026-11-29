import { NextRequest, NextResponse } from 'next/server';
import {
  listAdminSessions,
  revokeOtherAdminSessions,
} from '@/db/sessions';
import { getAdminSession } from '@/utils/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const currentSession = getAdminSession(req);
  if (!currentSession) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return NextResponse.json({
    sessions: listAdminSessions(currentSession.id),
  });
}

export async function DELETE(req: NextRequest) {
  const currentSession = getAdminSession(req);
  if (!currentSession) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const revokedCount = revokeOtherAdminSessions(currentSession.id);

  return NextResponse.json({
    ok: true,
    revokedCount,
    sessions: listAdminSessions(currentSession.id),
  });
}