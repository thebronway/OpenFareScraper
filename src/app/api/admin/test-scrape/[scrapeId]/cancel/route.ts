import { NextRequest } from 'next/server';
import { requireAdminAuth } from '@/services/auth/apiGuard';
import { buildCancelResponse } from '@/services/scrapeCancel/cancelResponse';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  { params }: { params: { scrapeId: string } }
) {
  const guard = requireAdminAuth(req, { requireJsonContentType: true });
  if (guard.error) return guard.error;

  // Live Test Scrape searches are owned by the admin (no API key)
  return buildCancelResponse(params.scrapeId, null);
}
