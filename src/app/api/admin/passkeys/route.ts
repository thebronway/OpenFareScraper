import { NextRequest, NextResponse } from 'next/server';
import { listPasskeys } from '@/db/passkeys';
import { isAdminAuthenticated } from '@/utils/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!isAdminAuthenticated(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return NextResponse.json({
    passkeys: listPasskeys(),
  });
}