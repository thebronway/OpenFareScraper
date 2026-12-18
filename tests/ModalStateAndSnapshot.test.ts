import crypto from 'node:crypto';
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as downloadLiveSqliteSnapshotRoute } from '@/app/api/admin/backup/sqlite/route';
import { acquireModalLock, getOpenModalCount, isAnyModalOpen, releaseModalLock, resetModalLockState, subscribeModalState } from '@/components/common/modalState';
import { setInitialAdminCredentials } from '@/db/authConfig';
import { createAdminSession } from '@/db/sessions';
import { createSqliteSnapshotFile } from '@/services/backup/exportBackup';
import { ADMIN_COOKIE_NAME, hashPassword, hashSessionToken } from '@/utils/auth';
import packageInfo from '../package.json';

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

describe('v0.7.4 Ref-Counted Modal Scroll Locking', () => {
  const originalDocument = globalThis.document;
  const originalWindow = globalThis.window;

  afterEach(() => {
    resetModalLockState();
    Object.defineProperty(globalThis, 'document', {
      value: originalDocument,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: originalWindow,
      configurable: true,
      writable: true,
    });
  });

  it('ref-counts nested modals, notifies listeners only on 0<->1 transitions, guards underflow, and restores body styles', () => {
    const bodyStyle = { overflow: 'auto', paddingRight: '4px' };
    Object.defineProperty(globalThis, 'document', {
      value: {
        body: { style: bodyStyle },
        documentElement: { clientWidth: 1264 },
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: {
        innerWidth: 1280,
        getComputedStyle: () => ({ paddingRight: '4px' }),
      },
      configurable: true,
      writable: true,
    });

    const listener = vi.fn();
    const unsubscribe = subscribeModalState(listener);

    expect(isAnyModalOpen()).toBe(false);
    expect(getOpenModalCount()).toBe(0);

    // Extra release at 0 is a safe no-op
    releaseModalLock();
    expect(getOpenModalCount()).toBe(0);
    expect(listener).not.toHaveBeenCalled();

    // First modal opens -> locks scroll + compensates 16px scrollbar width (4 + 16 = 20px)
    acquireModalLock();
    expect(isAnyModalOpen()).toBe(true);
    expect(getOpenModalCount()).toBe(1);
    expect(bodyStyle.overflow).toBe('hidden');
    expect(bodyStyle.paddingRight).toBe('20px');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenLastCalledWith(true);

    // Nested modal opens -> increments ref count without re-notifying or double-padding
    acquireModalLock();
    expect(getOpenModalCount()).toBe(2);
    expect(bodyStyle.paddingRight).toBe('20px');
    expect(listener).toHaveBeenCalledTimes(1);

    // Closing nested modal keeps scroll locked
    releaseModalLock();
    expect(isAnyModalOpen()).toBe(true);
    expect(getOpenModalCount()).toBe(1);
    expect(bodyStyle.overflow).toBe('hidden');
    expect(listener).toHaveBeenCalledTimes(1);

    // Closing final modal restores original body styles and notifies false
    releaseModalLock();
    expect(isAnyModalOpen()).toBe(false);
    expect(getOpenModalCount()).toBe(0);
    expect(bodyStyle.overflow).toBe('auto');
    expect(bodyStyle.paddingRight).toBe('4px');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith(false);

    unsubscribe();
    acquireModalLock();
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('v0.7.4 Live Binary SQLite Snapshot Generation & Download API', () => {
  it('creates a readable VACUUM INTO SQLite file and cleans it up on cleanup()', () => {
    const snapshot = createSqliteSnapshotFile();
    try {
      expect(fs.existsSync(snapshot.filePath)).toBe(true);
      const header = fs.readFileSync(snapshot.filePath).subarray(0, 16).toString('utf8');
      expect(header).toBe('SQLite format 3\0');

      const verifyDb = new Database(snapshot.filePath, { readonly: true });
      try {
        const settingsRow = verifyDb
          .prepare('SELECT id, scraperRoutingMode FROM settings WHERE id = 1')
          .get() as { id: number; scraperRoutingMode: string } | undefined;
        expect(settingsRow?.id).toBe(1);
        expect(settingsRow?.scraperRoutingMode).toBe('us_ca_google_else_kayak');
      } finally {
        verifyDb.close();
      }
    } finally {
      snapshot.cleanup();
    }

    expect(fs.existsSync(snapshot.filePath)).toBe(false);
  });

  it('rejects unauthenticated requests with 401 and streams a valid SQLite binary when authenticated', async () => {
    const unauthRes = await downloadLiveSqliteSnapshotRoute(
      new NextRequest('http://localhost:4001/api/admin/backup/sqlite')
    );
    expect(unauthRes.status).toBe(401);

    const sessionToken = mintAdminSessionToken();
    const res = await downloadLiveSqliteSnapshotRoute(
      new NextRequest('http://localhost:4001/api/admin/backup/sqlite', {
        headers: { Cookie: `${ADMIN_COOKIE_NAME}=${sessionToken}` },
      })
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/vnd.sqlite3');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Content-Disposition')).toContain(
      `openfarescraper-snapshot-v${packageInfo.version}-`
    );

    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.subarray(0, 16).toString('utf8')).toBe('SQLite format 3\0');
    expect(Number(res.headers.get('Content-Length'))).toBe(bytes.length);
  });
});