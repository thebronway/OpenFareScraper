import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as loginOptionsRoute } from '@/app/api/admin/passkeys/login/options/route';
import { POST as registerOptionsRoute } from '@/app/api/admin/passkeys/register/options/route';
import { setInitialAdminCredentials } from '@/db/authConfig';
import { createPasskey } from '@/db/passkeys';
import { createAdminSession } from '@/db/sessions';
import { ADMIN_COOKIE_NAME, hashPassword, hashSessionToken } from '@/utils/auth';

function mintAdminSessionToken(): string {
  const { passwordHash, passwordSalt } = hashPassword('VitestStrongPass123!');
  setInitialAdminCredentials('admin', passwordHash, passwordSalt);
  const rawToken = crypto.randomBytes(32).toString('hex');
  createAdminSession({
    tokenHash: hashSessionToken(rawToken),
    username: 'admin',
    deviceLabel: 'Vitest',
    ipAddress: '127.0.0.1',
    userAgent: 'Vitest',
    ttlDays: 1,
  });
  return rawToken;
}

describe('v0.7.2 WebAuthn Passkey Options Parity', () => {
  it('requests userVerification: required for passkey registration options', async () => {
    const sessionToken = mintAdminSessionToken();
    const req = new NextRequest(
      'http://localhost:4001/api/admin/passkeys/register/options',
      {
        method: 'POST',
        headers: {
          Cookie: `${ADMIN_COOKIE_NAME}=${sessionToken}`,
        },
      }
    );

    const res = await registerOptionsRoute(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.authenticatorSelection?.userVerification).toBe('required');
  });

  it('requests userVerification: required for passkey login options', async () => {
    mintAdminSessionToken();
    createPasskey({
      credentialId: `vitest-cred-${crypto.randomBytes(8).toString('hex')}`,
      publicKey: crypto.randomBytes(32).toString('base64url'),
      counter: 0,
      name: 'Vitest Security Key',
      deviceType: 'singleDevice',
      backedUp: false,
      transports: ['internal'],
    });

    const req = new NextRequest(
      'http://localhost:4001/api/admin/passkeys/login/options',
      {
        method: 'POST',
      }
    );

    const res = await loginOptionsRoute(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.userVerification).toBe('required');
  });
});