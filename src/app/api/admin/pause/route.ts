import { NextRequest, NextResponse } from 'next/server';
import { settingsDb } from '@/db/settings';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';
import { togglePauseSchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const guard = requireAdminAuth(req, { requireJsonContentType: true });
  if (guard.error) return guard.error;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = togglePauseSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid pause payload.' },
      { status: 400 }
    );
  }

  const settings = settingsDb.setGlobalPaused(parsed.data.paused);

  return noStoreJson({
    ok: true,
    settings,
  });
}