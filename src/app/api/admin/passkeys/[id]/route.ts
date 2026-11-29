import { NextRequest, NextResponse } from 'next/server';
import { deletePasskey, listPasskeys, renamePasskey } from '@/db/passkeys';
import { isAdminAuthenticated } from '@/utils/auth';
import { renamePasskeySchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: NextRequest,
  context: { params: { id: string } }
) {
  if (!isAdminAuthenticated(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const passkeyId = Number(context.params.id);
  if (!Number.isInteger(passkeyId) || passkeyId <= 0) {
    return NextResponse.json({ error: 'Invalid passkey ID.' }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = renamePasskeySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? 'Invalid passkey name.' },
      { status: 400 }
    );
  }

  const updated = renamePasskey(passkeyId, parsed.data.name);
  if (!updated) {
    return NextResponse.json({ error: 'Passkey not found.' }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    passkeys: listPasskeys(),
  });
}

export async function DELETE(
  req: NextRequest,
  context: { params: { id: string } }
) {
  if (!isAdminAuthenticated(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const passkeyId = Number(context.params.id);
  if (!Number.isInteger(passkeyId) || passkeyId <= 0) {
    return NextResponse.json({ error: 'Invalid passkey ID.' }, { status: 400 });
  }

  const deleted = deletePasskey(passkeyId);
  if (!deleted) {
    return NextResponse.json({ error: 'Passkey not found.' }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    passkeys: listPasskeys(),
  });
}