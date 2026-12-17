import { NextRequest } from 'next/server';
import { listPreMigrationSnapshots, MAX_RETAINED_SNAPSHOTS } from '@/db/migration/snapshots';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  return noStoreJson({
    snapshots: listPreMigrationSnapshots(),
    maxRetained: MAX_RETAINED_SNAPSHOTS,
  });
}