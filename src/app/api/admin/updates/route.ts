import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/utils/auth';
import {
  buildUpdateBannerStatus,
  syncUpdatesFromGitHub,
} from '@/utils/updateChecker';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!isAdminAuthenticated(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await syncUpdatesFromGitHub(false);
  return NextResponse.json(buildUpdateBannerStatus());
}

export async function POST(req: NextRequest) {
  if (!isAdminAuthenticated(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await syncUpdatesFromGitHub(true);
  return NextResponse.json(buildUpdateBannerStatus());
}