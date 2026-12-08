import fs from 'fs';
import { NextRequest, NextResponse } from 'next/server';
import { createSqliteSnapshotFile } from '@/services/backup/exportBackup';
import { requireAdminAuth } from '@/services/auth/apiGuard';
import { formatLocalDateStamp } from '@/utils/localDate';
import packageInfo from '../../../../../../package.json';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  let snapshot: ReturnType<typeof createSqliteSnapshotFile> | null = null;
  try {
    snapshot = createSqliteSnapshotFile();
    const buffer = fs.readFileSync(snapshot.filePath);
    const dateStamp = formatLocalDateStamp();
    const fileName = `openfarescraper-snapshot-v${packageInfo.version}-${dateStamp}.db`;

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.sqlite3',
        'Content-Disposition': `attachment; filename="${fileName}"`,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to create SQLite snapshot.',
      },
      { status: 500 }
    );
  } finally {
    snapshot?.cleanup();
  }
}