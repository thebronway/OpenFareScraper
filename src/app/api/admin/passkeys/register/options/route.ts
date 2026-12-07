import { NextRequest, NextResponse } from 'next/server';
import { generateRegistrationOptions } from '@simplewebauthn/server';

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
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';
import { resolveWebAuthnContext } from '@/utils/webauthn';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  const ctx = resolveWebAuthnContext(req);
  if (ctx.isRawIp) {
    return NextResponse.json(
      {
        error:
          'WebAuthn passkeys require a domain name or localhost (raw IP addresses are not supported by browsers).',
      },
      { status: 400 }
    );
  }

  const auth = getAuthConfig();
  const username = auth.username || 'admin';
  const existing = listStoredPasskeys();

  const options = await generateRegistrationOptions({
    rpName: ctx.rpName,
    rpID: ctx.rpID,
    userName: username,
    userID: new TextEncoder().encode(`ofs-admin:${username}`),
    attestationType: 'none',
    excludeCredentials: existing.map((pk) => {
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
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'preferred',
    },
  });

  saveWebAuthnChallenge(options.challenge, 'registration');

  return noStoreJson(options);
}