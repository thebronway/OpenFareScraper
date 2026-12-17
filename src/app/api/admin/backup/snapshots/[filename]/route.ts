import fs from 'fs';
import { NextRequest, NextResponse } from 'next/server';
import { deletePreMigrationSnapshot, listPreMigrationSnapshots, resolvePreMigrationSnapshotPath } from '@/db/migration/snapshots';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: { filename: string } }
) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  const rawFilename = context.params.filename ?? '';
  const resolved = resolvePreMigrationSnapshotPath(rawFilename);
  if (!resolved.valid) {
    return noStoreJson({ error: 'Invalid snapshot filename.' }, { status: 400 });
  }
  if (!resolved.filePath || !resolved.info) {
    return noStoreJson({ error: 'Snapshot not found.' }, { status: 404 });
  }

  try {
    const buffer = fs.readFileSync(resolved.filePath);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.sqlite3',
        'Content-Disposition': `attachment; filename="${resolved.info.filename}"`,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return noStoreJson(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to read pre-migration snapshot.',
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: { filename: string } }
) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  const rawFilename = context.params.filename ?? '';
  const result = deletePreMigrationSnapshot(rawFilename);
  if (!result.valid) {
    return noStoreJson({ error: 'Invalid snapshot filename.' }, { status: 400 });
  }
  if (!result.deleted) {
    return noStoreJson({ error: 'Snapshot not found.' }, { status: 404 });
  }

  return noStoreJson({
    ok: true,
    snapshots: listPreMigrationSnapshots(),
  });
}