import { NextRequest } from 'next/server';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';
import { respondToScrape } from '@/services/scrapeStream/respondToScrape';
import { wantsScrapeStream } from '@/services/scrapeStream/scrapeStreamEvents';
import { scrapeRequestSchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const guard = requireAdminAuth(req, { requireJsonContentType: true });
  if (guard.error) return guard.error;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return noStoreJson(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = scrapeRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return noStoreJson(
      { error: parsed.error.issues[0]?.message ?? 'Invalid scrape request.' },
      { status: 400 }
    );
  }

  // Live Test Scrape searches are owned by the admin (no API key)
  return respondToScrape({
    scrapeRequest: parsed.data,
    owner: null,
    stream: wantsScrapeStream(req.headers.get('accept')),
    clientSignal: req.signal,
  });
}