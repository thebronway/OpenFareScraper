import { NextRequest, NextResponse } from 'next/server';
import { buildCancelResponse } from '@/services/scrapeCancel/cancelResponse';
import { authenticateApiKey } from '@/utils/apiKeyAuth';

export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  { params }: { params: { scrapeId: string } }
) {
  const auth = authenticateApiKey(req);
  if (!auth.authenticated || auth.keyId === null) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return buildCancelResponse(params.scrapeId, auth.keyId);
}
