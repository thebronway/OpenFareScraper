import { NextRequest, NextResponse } from 'next/server';
import { authenticateApiKey } from '@/utils/apiKeyAuth';
import { buildOpenApiSpec } from '@/utils/openapi';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = authenticateApiKey(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const spec = buildOpenApiSpec(req.nextUrl.origin);

  return NextResponse.json(spec, {
    status: 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}