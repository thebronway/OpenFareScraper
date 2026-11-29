import { NextRequest, NextResponse } from 'next/server';
import {
  dismissAnnouncementBanner,
  dismissUpdateBanner,
} from '@/db/settings';
import { isAdminAuthenticated } from '@/utils/auth';
import { buildUpdateBannerStatus } from '@/utils/updateChecker';
import { dismissUpdateSchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!isAdminAuthenticated(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = dismissUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid dismiss payload.' },
      { status: 400 }
    );
  }

  if (parsed.data.type === 'update') {
    dismissUpdateBanner(parsed.data.version, parsed.data.mode);
  } else {
    dismissAnnouncementBanner(parsed.data.id);
  }

  return NextResponse.json(buildUpdateBannerStatus());
}