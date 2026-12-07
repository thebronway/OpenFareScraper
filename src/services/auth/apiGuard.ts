import { NextRequest, NextResponse } from 'next/server';
import { getAdminSession } from '@/utils/auth';
import { resolveRequestOrigin } from './proxyHeaders';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function noStoreJson(
  body: unknown,
  init?: ResponseInit
): NextResponse {
  const headers = new Headers(init?.headers);
  headers.set('Cache-Control', 'no-store');
  return NextResponse.json(body, {
    ...init,
    headers,
  });
}

export function validateInternalMutationRequest(
  req: NextRequest,
  options?: { requireJsonContentType?: boolean }
): NextResponse | null {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
    return null;
  }

  const secFetchSite = req.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (
    secFetchSite &&
    secFetchSite !== 'same-origin' &&
    secFetchSite !== 'none'
  ) {
    return noStoreJson(
      { error: 'Cross-site requests are not permitted.' },
      { status: 403 }
    );
  }

  const { origin: expectedOrigin } = resolveRequestOrigin(req);
  const originHeader = req.headers.get('origin')?.trim();
  const refererHeader = req.headers.get('referer')?.trim();

  if (originHeader) {
    if (originHeader !== expectedOrigin) {
      return noStoreJson(
        { error: 'Request origin mismatch.' },
        { status: 403 }
      );
    }
  } else if (refererHeader) {
    try {
      const refererOrigin = new URL(refererHeader).origin;
      if (refererOrigin !== expectedOrigin) {
        return noStoreJson(
          { error: 'Request referer mismatch.' },
          { status: 403 }
        );
      }
    } catch {
      return noStoreJson(
        { error: 'Invalid request referer.' },
        { status: 403 }
      );
    }
  }

  if (options?.requireJsonContentType) {
    const contentType = req.headers.get('content-type')?.toLowerCase() || '';
    if (!contentType.includes('application/json')) {
      return noStoreJson(
        { error: 'Content-Type must be application/json.' },
        { status: 415 }
      );
    }
  }

  return null;
}

export function requireAdminAuth(
  req: NextRequest,
  options?: { requireJsonContentType?: boolean }
):
  | { session: { id: number; username: string }; error?: undefined }
  | { session?: undefined; error: NextResponse } {
  const session = getAdminSession(req);
  if (!session) {
    return {
      error: noStoreJson({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  const csrfError = validateInternalMutationRequest(req, options);
  if (csrfError) {
    return { error: csrfError };
  }

  return { session };
}