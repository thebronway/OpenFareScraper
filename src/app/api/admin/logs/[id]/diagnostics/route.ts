import { NextRequest, NextResponse } from 'next/server';
import { logsDb } from '@/db/logs';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';

export const dynamic = 'force-dynamic';

/** The diagnostics trace of one scrape log entry, parsed. Null when none was recorded. */
export async function GET(
  req: NextRequest,
  context: { params: { id: string } }
) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  const logId = Number(context.params.id);
  if (!Number.isInteger(logId) || logId <= 0) {
    return NextResponse.json({ error: 'Invalid log ID.' }, { status: 400 });
  }

  const raw = logsDb.getDiagnostics(logId);
  if (raw === undefined) {
    return NextResponse.json({ error: 'Log entry not found.' }, { status: 404 });
  }

  let diagnostics: unknown = null;
  if (raw) {
    try {
      diagnostics = JSON.parse(raw);
    } catch {
      diagnostics = null;
    }
  }
  return noStoreJson({ diagnostics });
}
