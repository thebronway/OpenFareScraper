import { NextRequest, NextResponse } from 'next/server';
import { createApiKey, getOverallApiKeyUsage, listApiKeys } from '@/db/apiKeys';
import { generateApiKey } from '@/utils/apiKeyAuth';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';
import { createApiKeySchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  return noStoreJson({
    keys: listApiKeys(),
    overallUsage: getOverallApiKeyUsage(),
  });
}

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

  const parsed = createApiKeySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid key name.' },
      { status: 400 }
    );
  }

  const { rawKey, keyPrefix, keyHash } = generateApiKey();
  const record = createApiKey(parsed.data.name, keyPrefix, keyHash);

  return noStoreJson(
    {
      record,
      rawKey,
    },
    { status: 201 }
  );
}