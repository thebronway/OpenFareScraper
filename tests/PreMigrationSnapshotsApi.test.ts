import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DELETE as deleteSnapshotRoute, GET as downloadSnapshotRoute } from '@/app/api/admin/backup/snapshots/[filename]/route';
import { GET as listSnapshotsRoute } from '@/app/api/admin/backup/snapshots/route';
import { setInitialAdminCredentials } from '@/db/authConfig';
import { initializeDatabase } from '@/db/init';
import { capturePreMigrationSnapshot } from '@/db/migration';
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

describe('v0.7.0 Admin Pre-Migration Snapshots API', () => {
  let originalDbPath: string | undefined;
  let tempDir: string;
  let sessionToken: string;

  beforeEach(() => {
    // Initialize the :memory: singleton connection before pointing getDataDir() to tempDir
    sessionToken = mintAdminSessionToken();
    originalDbPath = process.env.DATABASE_PATH;
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ofs-snapshots-api-'));
    process.env.DATABASE_PATH = path.join(tempDir, 'openfarescraper.db');
  });

  afterEach(() => {
    if (originalDbPath === undefined) {
      delete process.env.DATABASE_PATH;
    } else {
      process.env.DATABASE_PATH = originalDbPath;
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('rejects unauthenticated requests with HTTP 401', async () => {
    const listRes = await listSnapshotsRoute(
      new NextRequest('http://localhost:4001/api/admin/backup/snapshots')
    );
    expect(listRes.status).toBe(401);

    const downloadRes = await downloadSnapshotRoute(
      new NextRequest('http://localhost:4001/api/admin/backup/snapshots/test.db'),
      { params: { filename: 'test.db' } }
    );
    expect(downloadRes.status).toBe(401);

    const deleteRes = await deleteSnapshotRoute(
      new NextRequest('http://localhost:4001/api/admin/backup/snapshots/test.db', {
        method: 'DELETE',
      }),
      { params: { filename: 'test.db' } }
    );
    expect(deleteRes.status).toBe(401);
  });

  it('lists, downloads, and deletes pre-migration snapshots and blocks path traversal', async () => {
    const tempDbPath = process.env.DATABASE_PATH!;
    const tempDb = new Database(tempDbPath);
    let capturedFilename: string;
    try {
      initializeDatabase(tempDb);
      const snap = capturePreMigrationSnapshot(tempDb, tempDbPath, 5);
      capturedFilename = snap.filename;
    } finally {
      tempDb.close();
    }

    // 1. List snapshots
    const listRes = await listSnapshotsRoute(
      new NextRequest('http://localhost:4001/api/admin/backup/snapshots', {
        headers: { Cookie: `${ADMIN_COOKIE_NAME}=${sessionToken}` },
      })
    );
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.maxRetained).toBe(5);
    expect(listBody.snapshots).toHaveLength(1);
    expect(listBody.snapshots[0].filename).toBe(capturedFilename);

    // 2. Reject path traversal and arbitrary filenames with 400
    for (const badName of ['../openfarescraper.db', '..\\secret.db', 'evil.db']) {
      const badDownload = await downloadSnapshotRoute(
        new NextRequest(
          `http://localhost:4001/api/admin/backup/snapshots/${encodeURIComponent(badName)}`,
          { headers: { Cookie: `${ADMIN_COOKIE_NAME}=${sessionToken}` } }
        ),
        { params: { filename: badName } }
      );
      expect(badDownload.status).toBe(400);

      const badDelete = await deleteSnapshotRoute(
        new NextRequest(
          `http://localhost:4001/api/admin/backup/snapshots/${encodeURIComponent(badName)}`,
          {
            method: 'DELETE',
            headers: { Cookie: `${ADMIN_COOKIE_NAME}=${sessionToken}` },
          }
        ),
        { params: { filename: badName } }
      );
      expect(badDelete.status).toBe(400);
    }

    // 3. Download valid binary SQLite snapshot
    const downloadRes = await downloadSnapshotRoute(
      new NextRequest(
        `http://localhost:4001/api/admin/backup/snapshots/${encodeURIComponent(capturedFilename)}`,
        { headers: { Cookie: `${ADMIN_COOKIE_NAME}=${sessionToken}` } }
      ),
      { params: { filename: capturedFilename } }
    );
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers.get('Content-Type')).toBe('application/vnd.sqlite3');
    expect(downloadRes.headers.get('Cache-Control')).toBe('no-store');
    expect(downloadRes.headers.get('Content-Disposition')).toContain(capturedFilename);

    const bytes = Buffer.from(await downloadRes.arrayBuffer());
    expect(bytes.subarray(0, 16).toString('utf8')).toBe('SQLite format 3\0');

    // 4. Delete snapshot and confirm 404 on repeat
    const deleteRes = await deleteSnapshotRoute(
      new NextRequest(
        `http://localhost:4001/api/admin/backup/snapshots/${encodeURIComponent(capturedFilename)}`,
        {
          method: 'DELETE',
          headers: { Cookie: `${ADMIN_COOKIE_NAME}=${sessionToken}` },
        }
      ),
      { params: { filename: capturedFilename } }
    );
    expect(deleteRes.status).toBe(200);
    const deleteBody = await deleteRes.json();
    expect(deleteBody.ok).toBe(true);
    expect(deleteBody.snapshots).toEqual([]);

    const missingRes = await downloadSnapshotRoute(
      new NextRequest(
        `http://localhost:4001/api/admin/backup/snapshots/${encodeURIComponent(capturedFilename)}`,
        { headers: { Cookie: `${ADMIN_COOKIE_NAME}=${sessionToken}` } }
      ),
      { params: { filename: capturedFilename } }
    );
    expect(missingRes.status).toBe(404);
  });
});