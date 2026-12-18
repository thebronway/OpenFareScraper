import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { db } from '@/db';
import { apiKeysDb } from '@/db/apiKeys';
import { authDb } from '@/db/auth';
import { authenticateApiKey, generateApiKey, hashApiKey } from '@/utils/apiKeyAuth';

describe('v0.7.4 Timing-Safe API Key Authentication', () => {
  afterEach(() => {
    db.prepare('DELETE FROM api_keys').run();
  });

  it('authenticates active keys via Authorization: Bearer and X-API-Key and updates lastUsedAt', () => {
    const { rawKey, keyPrefix, keyHash } = generateApiKey();
    expect(rawKey).toMatch(/^ofs_[a-f0-9]{64}$/);
    expect(keyPrefix).toBe(rawKey.slice(0, 12));
    expect(hashApiKey(rawKey)).toBe(keyHash);

    const created = apiKeysDb.create('Vitest Primary Key', keyPrefix, keyHash);
    expect(created.lastUsedAt).toBeNull();

    const bearerReq = new NextRequest('http://localhost:4001/api/v1/health', {
      headers: { Authorization: `Bearer ${rawKey}` },
    });
    const bearerResult = authenticateApiKey(bearerReq);
    expect(bearerResult).toEqual({
      authenticated: true,
      keyId: created.id,
      keyName: 'Vitest Primary Key',
    });

    const afterBearer = apiKeysDb.list().find((k) => k.id === created.id);
    expect(afterBearer?.lastUsedAt).not.toBeNull();

    const headerReq = new NextRequest('http://localhost:4001/api/v1/health', {
      headers: { 'X-API-Key': rawKey },
    });
    const headerResult = authenticateApiKey(headerReq);
    expect(headerResult).toEqual({
      authenticated: true,
      keyId: created.id,
      keyName: 'Vitest Primary Key',
    });
  });

  it('rejects missing, malformed, unknown, and revoked API keys', () => {
    const { rawKey, keyPrefix, keyHash } = generateApiKey();
    const created = apiKeysDb.create('Vitest Revokable Key', keyPrefix, keyHash);

    const missingRes = authenticateApiKey(
      new NextRequest('http://localhost:4001/api/v1/health')
    );
    expect(missingRes).toEqual({ authenticated: false, keyId: null, keyName: null });

    const malformedTokens = [
      'fss_' + 'a'.repeat(64),
      'ofs_short',
      'ofs_' + 'A'.repeat(64),
      'ofs_' + 'g'.repeat(64),
    ];
    for (const badToken of malformedTokens) {
      const res = authenticateApiKey(
        new NextRequest('http://localhost:4001/api/v1/health', {
          headers: { Authorization: `Bearer ${badToken}` }, }) ); expect(res.authenticated).toBe(false); }  const unknownKey = generateApiKey().rawKey; const unknownRes = authenticateApiKey( new NextRequest('http://localhost:4001/api/v1/health', { headers: { 'X-API-Key': unknownKey }, }) ); expect(unknownRes.authenticated).toBe(false);  expect(apiKeysDb.revoke(created.id)).toBe(true); const revokedRes = authenticateApiKey( new NextRequest('http://localhost:4001/api/v1/health', { headers: { Authorization: `Bearer ${rawKey}` },
      })
    );
    expect(revokedRes).toEqual({ authenticated: false, keyId: null, keyName: null });
  });
});

describe('v0.7.4 SQLite-Backed Login Lockout Backoff', () => {
  afterEach(() => {
    vi.useRealTimers();
    db.prepare('DELETE FROM auth_login_attempts').run();
  });

  it('allows 4 free attempts, applies exponential backoff capped at 15 minutes, recovers on expiry, and resets on clear', () => {
    vi.useFakeTimers();
    const baseTime = new Date('2026-12-18T12:00:00.000Z');
    vi.setSystemTime(baseTime);

    const ip = '198.51.100.42';

    expect(authDb.checkLoginLockout(ip)).toEqual({ allowed: true, retryAfterSeconds: 0 });

    // Attempts 1–4 are free (no lockout)
    for (let i = 1; i <= 4; i++) {
      const rec = authDb.recordLoginFailure(ip);
      expect(rec.failedCount).toBe(i);
      expect(rec.lockedUntil).toBeNull();
      expect(authDb.checkLoginLockout(ip)).toEqual({ allowed: true, retryAfterSeconds: 0 });
    }

    // Attempt 5 -> 30s lockout
    const fifth = authDb.recordLoginFailure(ip);
    expect(fifth.failedCount).toBe(5);
    expect(fifth.lockedUntil).not.toBeNull();
    expect(authDb.checkLoginLockout(ip)).toEqual({ allowed: false, retryAfterSeconds: 30 });

    // Attempt 6 -> 60s lockout
    const sixth = authDb.recordLoginFailure(ip);
    expect(sixth.failedCount).toBe(6);
    expect(authDb.checkLoginLockout(ip)).toEqual({ allowed: false, retryAfterSeconds: 60 });

    // Attempt 7 -> 120s lockout
    authDb.recordLoginFailure(ip);
    expect(authDb.checkLoginLockout(ip)).toEqual({ allowed: false, retryAfterSeconds: 120 });

    // Attempts 8, 9, 10 -> 240s, 480s, capped at 900s (15 min)
    authDb.recordLoginFailure(ip);
    authDb.recordLoginFailure(ip);
    authDb.recordLoginFailure(ip);
    expect(authDb.checkLoginLockout(ip)).toEqual({ allowed: false, retryAfterSeconds: 900 });

    // Advancing past 15 minutes lifts the lockout
    vi.advanceTimersByTime(901 * 1000);
    expect(authDb.checkLoginLockout(ip)).toEqual({ allowed: true, retryAfterSeconds: 0 });

    // Trigger lockout again, then verify clearLoginFailures resets immediately
    authDb.recordLoginFailure(ip);
    expect(authDb.checkLoginLockout(ip).allowed).toBe(false);
    authDb.clearLoginFailures(ip);
    expect(authDb.checkLoginLockout(ip)).toEqual({ allowed: true, retryAfterSeconds: 0 });
  });
});