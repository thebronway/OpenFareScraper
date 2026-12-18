import { NextRequest } from 'next/server';
import { authDb } from '@/db/auth';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';
import { renamePasskeySchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const guard = requireAdminAuth(req, { requireJsonContentType: true });
  if (guard.error) return guard.error;

  const passkeyId = Number(context.params.id);
  if (!Number.isInteger(passkeyId) || passkeyId <= 0) {
    return noStoreJson({ error: 'Invalid passkey ID.' }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return noStoreJson(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = renamePasskeySchema.safeParse(rawBody);
  if (!parsed.success) {
    return noStoreJson(
      { error: parsed.error.issues[0]?.message ?? 'Invalid passkey name.' },
      { status: 400 }
    );
  }

  const updated = authDb.renamePasskey(passkeyId, parsed.data.name);
  if (!updated) {
    return noStoreJson({ error: 'Passkey not found.' }, { status: 404 });
  }

  return noStoreJson({
    ok: true,
    passkeys: authDb.listPasskeys(),
  });
}

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  const passkeyId = Number(context.params.id);
  if (!Number.isInteger(passkeyId) || passkeyId <= 0) {
    return noStoreJson({ error: 'Invalid passkey ID.' }, { status: 400 });
  }

  const deleted = authDb.deletePasskey(passkeyId);
  if (!deleted) {
    return noStoreJson({ error: 'Passkey not found.' }, { status: 404 });
  }

  return noStoreJson({
    ok: true,
    passkeys: authDb.listPasskeys(),
  });
}