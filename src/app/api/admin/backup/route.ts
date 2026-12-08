import { NextRequest, NextResponse } from 'next/server';
import { getPublicSettings } from '@/db/settings';
import { exportBackupJson } from '@/services/backup/exportBackup';
import { importBackupJson } from '@/services/backup/importBackup';
import { requireAdminAuth } from '@/services/auth/apiGuard';
import { formatLocalDateStamp } from '@/utils/localDate';

export const dynamic = 'force-dynamic';

const MAX_IMPORT_BYTES = 10 * 1024 * 1024; // 10 MB cap

function parseBoolParam(value: string | null, defaultValue: boolean): boolean {
  if (value === null) return defaultValue;
  return value === '1' || value.toLowerCase() === 'true';
}

export async function GET(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  const sp = req.nextUrl.searchParams;
  const scopes = {
    settings: parseBoolParam(sp.get('settings'), true),
    secrets: parseBoolParam(sp.get('secrets'), true),
    apiKeys: parseBoolParam(sp.get('apiKeys'), true),
    logs: parseBoolParam(sp.get('logs'), false),
  };

  if (!scopes.settings && !scopes.secrets && !scopes.apiKeys && !scopes.logs) {
    return NextResponse.json(
      { error: 'At least one export scope must be selected.' },
      { status: 400 }
    );
  }

  const payload = exportBackupJson(scopes);
  const dateStamp = formatLocalDateStamp();
  const fileName = `openfarescraper-backup-v${payload.appVersion}-${dateStamp}.json`;

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'no-store',
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = requireAdminAuth(req, { requireJsonContentType: true });
  if (guard.error) return guard.error;

  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredSize = Number(contentLengthHeader);
    if (Number.isFinite(declaredSize) && declaredSize > MAX_IMPORT_BYTES) {
      return NextResponse.json(
        { error: 'Backup payload exceeds the 10 MB maximum size limit.' },
        { status: 413 }
      );
    }
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return NextResponse.json(
      { error: 'Failed to read request body.' },
      { status: 400 }
    );
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_IMPORT_BYTES) {
    return NextResponse.json(
      { error: 'Backup payload exceeds the 10 MB maximum size limit.' },
      { status: 413 }
    );
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON backup payload.' },
      { status: 400 }
    );
  }

  try {
    const summary = importBackupJson(parsedBody);
    return NextResponse.json(
      {
        success: true,
        settings: getPublicSettings(),
        summary,
      },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store' },
      }
    );
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error: err instanceof Error ? err.message : 'Failed to import backup.',
      },
      { status: 400 }
    );
  }
}