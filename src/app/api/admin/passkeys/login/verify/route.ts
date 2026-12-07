import { NextRequest, NextResponse } from 'next/server';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';

type AuthenticationResponseJSON =
  Parameters<typeof verifyAuthenticationResponse>[0]['response'];

type WebAuthnTransport =
  | 'ble'
  | 'cable'
  | 'hybrid'
  | 'internal'
  | 'nfc'
  | 'smart-card'
  | 'usb';
import { consumeWebAuthnChallenge, findPasskeyByCredentialId, updatePasskeyUsage } from '@/db/passkeys';
import { getAuthConfig } from '@/db/authConfig';
import { getPublicSettings } from '@/db/settings';
import { noStoreJson, validateInternalMutationRequest } from '@/services/auth/apiGuard';
import { checkLoginRateLimit, clearLoginFailures, createAndAttachAdminSession, getClientIp, recordFailedLogin } from '@/utils/auth';
import { extractChallengeFromClientData, resolveWebAuthnContext } from '@/utils/webauthn';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const csrfError = validateInternalMutationRequest(req, {
    requireJsonContentType: true,
  });
  if (csrfError) return csrfError;

  const clientIp = getClientIp(req);
  const rateLimit = checkLoginRateLimit(clientIp);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: `Too many failed login attempts. Try again in ${rateLimit.retryAfterSeconds}s.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) },
      }
    );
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

  const response = rawBody as AuthenticationResponseJSON;
  const credentialId = response?.id;
  const clientDataJSON = response?.response?.clientDataJSON;

  if (typeof credentialId !== 'string' || typeof clientDataJSON !== 'string') {
    recordFailedLogin(clientIp);
    return NextResponse.json(
      { error: 'Invalid passkey assertion payload.' },
      { status: 400 }
    );
  }

  const expectedChallenge = extractChallengeFromClientData(clientDataJSON);
  if (
    !expectedChallenge ||
    !consumeWebAuthnChallenge(expectedChallenge, 'authentication')
  ) {
    recordFailedLogin(clientIp);
    return NextResponse.json(
      { error: 'Authentication challenge expired or invalid. Please try again.' },
      { status: 400 }
    );
  }

  const passkey = findPasskeyByCredentialId(credentialId);
  if (!passkey) {
    recordFailedLogin(clientIp);
    return NextResponse.json(
      { error: 'Unrecognized passkey credential.' },
      { status: 401 }
    );
  }

  let transports: WebAuthnTransport[] | undefined;
  if (passkey.transports) {
    try {
      const parsed = JSON.parse(passkey.transports);
      if (Array.isArray(parsed)) {
        transports = parsed as WebAuthnTransport[];
      }
    } catch {
      // Ignore malformed transports
    }
  }

  const ctx = resolveWebAuthnContext(req);

  try {
    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: ctx.origin,
      expectedRPID: ctx.rpID,
      credential: {
        id: passkey.credentialId,
        publicKey: new Uint8Array(Buffer.from(passkey.publicKey, 'base64url')),
        counter: passkey.counter,
        transports,
      },
      requireUserVerification: true,
    });

    if (!verification.verified) {
      recordFailedLogin(clientIp);
      return NextResponse.json(
        { error: 'Passkey verification failed.' },
        { status: 401 }
      );
    }

    updatePasskeyUsage(
      passkey.id,
      verification.authenticationInfo.newCounter,
      verification.authenticationInfo.credentialBackedUp
    );
    clearLoginFailures(clientIp);

    const auth = getAuthConfig();
    const res = noStoreJson({
      ok: true,
      hasAdminPassword: true,
      authenticated: true,
      settings: getPublicSettings(),
    });
    createAndAttachAdminSession(res, req, auth.username || 'admin');
    return res;
  } catch (err) {
    recordFailedLogin(clientIp);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : 'Passkey authentication failed.',
      },
      { status: 401 }
    );
  }
}