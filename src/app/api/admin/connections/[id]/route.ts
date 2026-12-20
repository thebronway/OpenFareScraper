import { NextRequest } from 'next/server';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';
import { deleteConnection, updateConnection } from '@/services/connections/connectionMutations';
import { updateConnectionSchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

function parseId(raw: string): number | null {
  const id = Number(raw);
  return /^\d+$/.test(raw) && Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const guard = requireAdminAuth(req, { requireJsonContentType: true });
  if (guard.error) return guard.error;

  const id = parseId(context.params.id);
  if (!id) return noStoreJson({ error: 'Invalid proxy ID.' }, { status: 400 });

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return noStoreJson({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = updateConnectionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return noStoreJson(
      { error: parsed.error.issues[0]?.message ?? 'Invalid proxy update.' },
      { status: 400 }
    );
  }

  const result = updateConnection(id, parsed.data);
  if (!result.ok) {
    return noStoreJson({ error: result.error }, { status: result.status });
  }
  return noStoreJson({ ok: true, settings: result.settings });
}

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  const id = parseId(context.params.id);
  if (!id) return noStoreJson({ error: 'Invalid proxy ID.' }, { status: 400 });

  const result = deleteConnection(id);
  if (!result.ok) {
    return noStoreJson({ error: result.error }, { status: result.status });
  }
  return noStoreJson({ ok: true, settings: result.settings });
}
