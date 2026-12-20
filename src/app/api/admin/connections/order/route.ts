import { NextRequest } from 'next/server';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';
import { reorderConnections } from '@/services/connections/connectionMutations';
import { reorderConnectionsSchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

export async function PUT(req: NextRequest) {
  const guard = requireAdminAuth(req, { requireJsonContentType: true });
  if (guard.error) return guard.error;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return noStoreJson({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = reorderConnectionsSchema.safeParse(rawBody);
  if (!parsed.success) {
    return noStoreJson(
      { error: parsed.error.issues[0]?.message ?? 'Invalid proxy order.' },
      { status: 400 }
    );
  }

  const result = reorderConnections(parsed.data.ids);
  if (!result.ok) {
    return noStoreJson({ error: result.error }, { status: result.status });
  }
  return noStoreJson({ ok: true, settings: result.settings });
}
