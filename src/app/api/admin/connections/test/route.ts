import { NextRequest } from 'next/server';
import { connectionsDb } from '@/db/connections';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';
import { testConnection } from '@/services/connections/connectionTest';
import { testConnectionSchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

// One test at a time, so repeated clicks cannot open many outbound connections
let testInFlight = false;

export async function POST(req: NextRequest) {
  const guard = requireAdminAuth(req, { requireJsonContentType: true });
  if (guard.error) return guard.error;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return noStoreJson({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const parsed = testConnectionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return noStoreJson(
      { error: parsed.error.issues[0]?.message ?? 'Invalid connection test.' },
      { status: 400 }
    );
  }

  let proxyUrl: string | null = null;
  if (parsed.data.target === 'url') {
    proxyUrl = parsed.data.proxyUrl;
  } else if (parsed.data.target === 'connection') {
    const connection = connectionsDb.get(parsed.data.id);
    if (!connection) {
      return noStoreJson({ error: 'Proxy not found.' }, { status: 404 });
    }
    if (!connection.proxyUrl) {
      return noStoreJson(
        { error: 'The saved address for this proxy cannot be read with the current encryption key. Edit it and enter the address again.' },
        { status: 400 }
      );
    }
    proxyUrl = connection.proxyUrl;
  }

  if (testInFlight) {
    return noStoreJson(
      { error: 'A connection test is already running.' },
      { status: 429 }
    );
  }

  testInFlight = true;
  try {
    const result = await testConnection(proxyUrl);
    return noStoreJson({ result });
  } finally {
    testInFlight = false;
  }
}
