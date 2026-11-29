import type { NextRequest } from 'next/server';

const IPV4_REGEX = /^\d{1,3}(?:\.\d{1,3}){3}$/;

export interface WebAuthnContext {
  rpName: string;
  rpID: string;
  origin: string;
  isRawIp: boolean;
}

export function isRawIpHostname(hostname: string): boolean {
  const cleaned = hostname.trim().toLowerCase();
  if (!cleaned) return false;
  if (IPV4_REGEX.test(cleaned)) return true;
  if (cleaned.startsWith('[') && cleaned.endsWith(']')) return true;
  if (cleaned.includes(':')) return true;
  return false;
}

export function resolveWebAuthnContext(req: NextRequest): WebAuthnContext {
  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const hostHeader = forwardedHost || req.headers.get('host') || req.nextUrl.host;
  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto = forwardedProto || req.nextUrl.protocol.replace(/:$/, '') || 'http';

  const origin = `${proto}://${hostHeader}`;
  let hostname = req.nextUrl.hostname;
  try {
    hostname = new URL(origin).hostname;
  } catch {
    // Fallback to nextUrl.hostname
  }

  return {
    rpName: 'OpenFareScraper',
    rpID: hostname,
    origin,
    isRawIp: isRawIpHostname(hostname),
  };
}

export function extractChallengeFromClientData(
  clientDataJSON: string
): string | null {
  try {
    const decoded = Buffer.from(clientDataJSON, 'base64url').toString('utf8');
    const parsed = JSON.parse(decoded) as { challenge?: unknown };
    return typeof parsed.challenge === 'string' ? parsed.challenge : null;
  } catch {
    return null;
  }
}