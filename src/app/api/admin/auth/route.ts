import { NextRequest, NextResponse } from 'next/server';
import { getAuthConfig, setInitialAdminCredentials } from '@/db/authConfig';
import { getPublicSettings } from '@/db/settings';
import { getUsageStats } from '@/scraper/rateLimiter';
import { noStoreJson, validateInternalMutationRequest } from '@/services/auth/apiGuard';
import { checkLoginRateLimit, clearLoginFailures, clearSessionCookie, createAndAttachAdminSession, getClientIp, hashPassword, isAdminAuthenticated, recordFailedLogin, revokeAdminSessionFromRequest, verifyPassword } from '@/utils/auth';
import { authActionSchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const auth = getAuthConfig();
  const hasAdminPassword = Boolean(auth.passwordHash);
  const authenticated = hasAdminPassword ? isAdminAuthenticated(req) : false;

  return noStoreJson({
    hasAdminPassword,
    authenticated,
    settings: authenticated ? getPublicSettings() : null,
    usage: authenticated ? getUsageStats('google') : null,
    engineUsage: authenticated
      ? {
          google: getUsageStats('google'),
          kayak: getUsageStats('kayak'),
        }
      : null,
  });
}

export async function POST(req: NextRequest) {
  const csrfError = validateInternalMutationRequest(req, {
    requireJsonContentType: true,
  });
  if (csrfError) return csrfError;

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
    const res = noStoreJson({ ok: true });
    clearSessionCookie(res);
    return res;
  }

  if (data.action === 'setup') {
    const auth = getAuthConfig();
    if (auth.passwordHash) {
      return NextResponse.json(
        { error: 'Admin credentials have already been configured.' },
        { status: 409 }
      );
    }

    const { passwordHash, passwordSalt } = hashPassword(data.password);
    const updated = setInitialAdminCredentials(
      data.username,
      passwordHash,
      passwordSalt
    );
    if (!updated) {
      return NextResponse.json(
        { error: 'Admin credentials have already been configured.' },
        { status: 409 }
      );
    }

    const res = noStoreJson({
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

  const auth = getAuthConfig();
  if (!auth.passwordHash || !auth.passwordSalt) {
    return NextResponse.json(
      { error: 'Initial admin password setup is required first.' },
      { status: 403 }
    );
  }

  const usernameMatches =
    data.username.trim().toLowerCase() ===
    (auth.username || 'admin').toLowerCase();
  const passwordValid = verifyPassword(
    data.password,
    auth.passwordHash,
    auth.passwordSalt
  );
  if (!usernameMatches || !passwordValid) {
    recordFailedLogin(clientIp);
    return NextResponse.json(
      { error: 'Invalid username or password.' },
      { status: 401 }
    );
  }

  clearLoginFailures(clientIp);
  const res = noStoreJson({
    ok: true,
    hasAdminPassword: true,
    authenticated: true,
    settings: getPublicSettings(),
  });
  createAndAttachAdminSession(res, req, auth.username || 'admin');
  return res;
}