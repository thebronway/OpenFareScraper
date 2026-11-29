import { NextRequest, NextResponse } from 'next/server';
import {
  getPublicSettings,
  getSettings,
  setInitialAdminPassword,
} from '@/db/settings';
import { getUsageStats } from '@/scraper/rateLimiter';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  clearSessionCookie,
  createAndAttachAdminSession,
  getClientIp,
  hashPassword,
  isAdminAuthenticated,
  recordFailedLogin,
  revokeAdminSessionFromRequest,
  verifyPassword,
} from '@/utils/auth';
import { authActionSchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const settings = getSettings();
  const hasAdminPassword = Boolean(settings.adminPasswordHash);
  const authenticated = hasAdminPassword ? isAdminAuthenticated(req) : false;

  return NextResponse.json({
    hasAdminPassword,
    authenticated,
    settings: authenticated ? getPublicSettings() : null,
    usage: authenticated ? getUsageStats() : null,
  });
}

export async function POST(req: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = authActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? 'Validation failed.',
      },
      { status: 400 }
    );
  }

  const data = parsed.data;

  if (data.action === 'logout') {
    revokeAdminSessionFromRequest(req);
    const res = NextResponse.json({ ok: true });
    clearSessionCookie(res);
    return res;
  }

  if (data.action === 'setup') {
    const settings = getSettings();
    if (settings.adminPasswordHash) {
      return NextResponse.json(
        { error: 'Admin credentials have already been configured.' },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(data.password);
    const updated = setInitialAdminPassword(passwordHash, data.username);
    if (!updated) {
      return NextResponse.json(
        { error: 'Admin credentials have already been configured.' },
        { status: 409 }
      );
    }

    const res = NextResponse.json({
      ok: true,
      hasAdminPassword: true,
      authenticated: true,
      settings: getPublicSettings(),
    });
    createAndAttachAdminSession(res, req, data.username);
    return res;
  }

  // Login flow with per-IP rate limiting
  const clientIp = getClientIp(req);
  const rateLimit = checkLoginRateLimit(clientIp);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: `Too many failed login attempts. Try again in ${rateLimit.retryAfterSeconds}s.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) },
      }
    );
  }

  const settings = getSettings();
  if (!settings.adminPasswordHash) {
    return NextResponse.json(
      { error: 'Initial admin password setup is required first.' },
      { status: 403 }
    );
  }

  const usernameMatches =
    data.username.trim().toLowerCase() ===
    (settings.adminUsername || 'admin').toLowerCase();
  const passwordValid = verifyPassword(data.password, settings.adminPasswordHash);
  if (!usernameMatches || !passwordValid) {
    recordFailedLogin(clientIp);
    return NextResponse.json(
      { error: 'Invalid username or password.' },
      { status: 401 }
    );
  }

  clearLoginFailures(clientIp);
  const res = NextResponse.json({
    ok: true,
    hasAdminPassword: true,
    authenticated: true,
    settings: getPublicSettings(),
  });
  createAndAttachAdminSession(res, req, settings.adminUsername || 'admin');
  return res;
}