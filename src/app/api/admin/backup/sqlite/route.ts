import fs from 'fs';
import { NextRequest, NextResponse } from 'next/server';
import { createSqliteSnapshotFile } from '@/services/backup/exportBackup';
import { isAdminAuthenticated } from '@/utils/auth';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!isAdminAuthenticated(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let snapshot: ReturnType<typeof createSqliteSnapshotFile> | null = null;
  try {
    snapshot = createSqliteSnapshotFile();
    const buffer = fs.readFileSync(snapshot.filePath);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const fileName = `openfarescraper-snapshot-${dateStamp}.db`;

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