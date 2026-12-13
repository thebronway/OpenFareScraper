import { NextRequest } from 'next/server';
import { getRecentScrapeLogs, getRollingUsageCounts } from '@/db/logs';
import { getUsageStats } from '@/scraper/rateLimiter';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  const limitParam = req.nextUrl.searchParams.get('limit');
  const limit = limitParam ? Number(limitParam) : 50;

  return noStoreJson({
    logs: getRecentScrapeLogs(Number.isFinite(limit) ? limit : 50),
    usage: getRollingUsageCounts(),
    engineUsage: {
      google: getUsageStats('google'),
      kayak: getUsageStats('kayak'),
    },
  });
}