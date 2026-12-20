import { NextRequest, NextResponse } from 'next/server';
import { respondToScrape } from '@/services/scrapeStream/respondToScrape';
import { wantsScrapeStream } from '@/services/scrapeStream/scrapeStreamEvents';
import { authenticateApiKey } from '@/utils/apiKeyAuth';
import { scrapeRequestSchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const auth = authenticateApiKey(req);
  if (!auth.authenticated) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = scrapeRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Invalid scrape request.',
        issues: parsed.error.issues,
      },
      { status: 400 }
    );
  }

  return respondToScrape({
    scrapeRequest: parsed.data,
    owner: auth.keyId,
    stream: wantsScrapeStream(req.headers.get('accept')),
    clientSignal: req.signal,
  });
}