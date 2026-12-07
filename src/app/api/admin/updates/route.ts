import { NextRequest } from 'next/server';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';
import { buildUpdateBannerStatus, syncUpdatesFromGitHub } from '@/utils/updateChecker';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  void syncUpdatesFromGitHub(false).catch(() => null);
  return noStoreJson(buildUpdateBannerStatus());
}

export async function POST(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  await syncUpdatesFromGitHub(true);
  return noStoreJson(buildUpdateBannerStatus());
}