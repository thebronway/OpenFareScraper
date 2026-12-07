import { NextRequest, NextResponse } from 'next/server';
import { generateAuthenticationOptions } from '@simplewebauthn/server';

type WebAuthnTransport =
  | 'ble'
  | 'cable'
  | 'hybrid'
  | 'internal'
  | 'nfc'
  | 'smart-card'
  | 'usb';
import { getAuthConfig } from '@/db/authConfig';
import { listStoredPasskeys, saveWebAuthnChallenge } from '@/db/passkeys';
import { noStoreJson, validateInternalMutationRequest } from '@/services/auth/apiGuard';
import { checkLoginRateLimit, getClientIp } from '@/utils/auth';
import { resolveWebAuthnContext } from '@/utils/webauthn';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const csrfError = validateInternalMutationRequest(req);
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

  const auth = getAuthConfig();
  if (!auth.passwordHash) {
    return NextResponse.json(
      { error: 'Initial admin setup is required first.' },
      { status: 403 }
    );
  }

  const stored = listStoredPasskeys();
  if (stored.length === 0) {
    return NextResponse.json(
      { error: 'No passkeys are enrolled on this instance.' },
      { status: 404 }
    );
  }

  const ctx = resolveWebAuthnContext(req);
  if (ctx.isRawIp) {
    return NextResponse.json(
      {
        error:
          'WebAuthn passkeys require a domain name or localhost (raw IP addresses are not supported).',
      },
      { status: 400 }
    );
  }

  const options = await generateAuthenticationOptions({
    rpID: ctx.rpID,
    userVerification: 'preferred',
    allowCredentials: stored.map((pk) => {
      let transports: WebAuthnTransport[] | undefined;
      if (pk.transports) {
        try {
          const parsed = JSON.parse(pk.transports);
          if (Array.isArray(parsed)) {
            transports = parsed as WebAuthnTransport[];
          }
        } catch {
          // Ignore malformed transports
        }
      }
      return {
        id: pk.credentialId,
        transports,
      };
    }),
  });

  saveWebAuthnChallenge(options.challenge, 'authentication');

  return noStoreJson(options);
}