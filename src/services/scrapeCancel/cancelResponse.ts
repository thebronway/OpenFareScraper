import type { NextResponse } from 'next/server';
import { requestScrapeCancel, type ScrapeOwner } from '@/scraper/cancellation/scrapeRegistry';
import { noStoreJson } from '@/services/auth/apiGuard';
import { scrapeIdSchema } from '@/utils/validation';

/**
 * Shared by the API key and admin cancel routes.
 * 200: removed from the queue. 202: running, stops at the next safe point.
 * 404: unknown, finished, or started by someone else.
 */
export function buildCancelResponse(
  rawScrapeId: string,
  owner: ScrapeOwner
): NextResponse {
  const parsed = scrapeIdSchema.safeParse(rawScrapeId);
  if (!parsed.success) {
    return noStoreJson({ error: 'Invalid search ID.' }, { status: 400 });
  }

  const scrapeId = parsed.data;
  const outcome = requestScrapeCancel(scrapeId, owner);
  if (outcome === 'not_found') {
    return noStoreJson(
      { error: 'Search not found or already finished.' },
      { status: 404 }
    );
  }

  return noStoreJson(
    { scrapeId, status: outcome },
    { status: outcome === 'cancelled' ? 200 : 202 }
  );
}
