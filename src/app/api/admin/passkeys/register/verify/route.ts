import { NextRequest, NextResponse } from 'next/server';
import { verifyRegistrationResponse } from '@simplewebauthn/server';

type RegistrationResponseJSON =
  Parameters<typeof verifyRegistrationResponse>[0]['response'];
import {
  consumeWebAuthnChallenge,
  createPasskey,
  listPasskeys,
} from '@/db/passkeys';
import { isAdminAuthenticated } from '@/utils/auth';
import { passkeyRegisterVerifySchema } from '@/utils/validation';
import {
  extractChallengeFromClientData,
  resolveWebAuthnContext,
} from '@/utils/webauthn';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!isAdminAuthenticated(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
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

  const parsed = passkeyRegisterVerifySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? 'Invalid passkey registration payload.',
      },
      { status: 400 }
    );
  }

  const response = parsed.data.response as unknown as RegistrationResponseJSON;
  const clientDataJSON = response?.response?.clientDataJSON;
  if (typeof clientDataJSON !== 'string') {
    return NextResponse.json(
      { error: 'Missing clientDataJSON in passkey response.' },
      { status: 400 }
    );
  }

  const expectedChallenge = extractChallengeFromClientData(clientDataJSON);
  if (
    !expectedChallenge ||
    !consumeWebAuthnChallenge(expectedChallenge, 'registration')
  ) {
    return NextResponse.json(
      { error: 'Registration challenge expired or invalid. Please try again.' },
      { status: 400 }
    );
  }

  const ctx = resolveWebAuthnContext(req);

  try {
    const verification = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin: ctx.origin,
      expectedRPID: ctx.rpID,
      requireUserVerification: false,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json(
        { error: 'Passkey verification failed.' },
        { status: 400 }
      );
    }

    const { credential, credentialDeviceType, credentialBackedUp } =
      verification.registrationInfo;

    const record = createPasskey({
      credentialId: credential.id,
      publicKey: Buffer.from(credential.publicKey).toString('base64url'),
      counter: credential.counter,
      name: parsed.data.name,
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      transports: credential.transports ?? [],
    });

    return NextResponse.json(
      {
        ok: true,
        record,
        passkeys: listPasskeys(),
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to verify passkey registration.',
      },
      { status: 400 }
    );
  }
}