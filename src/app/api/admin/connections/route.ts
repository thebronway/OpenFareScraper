import { NextRequest } from 'next/server';
import { settingsDb } from '@/db/settings';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';
import { addConnection } from '@/services/connections/connectionMutations';
import { createConnectionSchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  const settings = settingsDb.getPublic();
  return noStoreJson({
    connectionMode: settings.connectionMode,
    connections: settings.connections,
  });
}

export async function POST(req: NextRequest) {
  const guard = requireAdminAuth(req, { requireJsonContentType: true });
  if (guard.error) return guard.error;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return noStoreJson({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = createConnectionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return noStoreJson(
      { error: parsed.error.issues[0]?.message ?? 'Invalid proxy.' },
      { status: 400 }
    );
  }

  const result = addConnection(parsed.data);
  if (!result.ok) {
    return noStoreJson({ error: result.error }, { status: result.status });
  }
  return noStoreJson({ ok: true, settings: result.settings }, { status: 201 });
}
