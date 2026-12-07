import type { NextRequest } from 'next/server';

export function isTrustProxyEnabled(): boolean {
  return process.env.TRUST_PROXY?.trim().toLowerCase() === 'true';
}

export function resolveClientIp(req: NextRequest): string {
  if (isTrustProxyEnabled()) {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded) {
      const first = forwarded.split(',')[0]?.trim();
      if (first) return first;
    }

    const realIp = req.headers.get('x-real-ip')?.trim();
    if (realIp) return realIp;
  }

  return req.ip?.trim() || 'direct';
}

export function resolveRequestOrigin(req: NextRequest): {
  protocol: string;
  host: string;
  hostname: string;
  origin: string;
} {
  const trustProxy = isTrustProxyEnabled();
  const forwardedHost = trustProxy
    ? req.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
    : undefined;
  const host = forwardedHost || req.headers.get('host') || req.nextUrl.host;

  const forwardedProto = trustProxy
    ? req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase()
    : undefined;
  const protocol =
    forwardedProto === 'http' || forwardedProto === 'https'
      ? forwardedProto
      : req.nextUrl.protocol.replace(/:$/, '') || 'http';

  const origin = `${protocol}://${host}`;
  let hostname = req.nextUrl.hostname;
  try {
    hostname = new URL(origin).hostname;
  } catch {
    // Fallback to nextUrl.hostname
  }

  return { protocol, host, hostname, origin };
}