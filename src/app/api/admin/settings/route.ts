import { NextRequest } from 'next/server';
import { getAuthConfig, updateAdminCredentials, updateAdminUsername, updateSessionDurationDays } from '@/db/authConfig';
import { revokeOtherAdminSessions } from '@/db/sessions';
import { getPublicSettings, getSettings, setGithubSyncEnabled, setOnboardingCompleted, setTimeFormat, updateGuardrails } from '@/db/settings';
import { getBrowserSessionStats } from '@/scraper/browserManager';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';
import { checkLoginRateLimit, clearLoginFailures, getClientIp, hashPassword, recordFailedLogin, verifyPassword } from '@/utils/auth';
import { updateSettingsSchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

  return noStoreJson({
    settings: getPublicSettings(),
    browserStats: getBrowserSessionStats(),
  });
}

export async function PUT(req: NextRequest) {
  const guard = requireAdminAuth(req, { requireJsonContentType: true });
  if (guard.error) return guard.error;
  const currentSession = guard.session;

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return noStoreJson(
      { error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const parsed = updateSettingsSchema.safeParse(rawBody);
  if (!parsed.success) {
    return noStoreJson(
      { error: parsed.error.issues[0]?.message ?? 'Invalid settings.' },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const current = getSettings();
  const auth = getAuthConfig();

  if (data.newPassword || data.adminUsername) {
    const clientIp = getClientIp(req);
    const rateLimit = checkLoginRateLimit(clientIp);
    if (!rateLimit.allowed) {
      return noStoreJson(
        {
          error: `Too many failed password attempts. Try again in ${rateLimit.retryAfterSeconds}s.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    if (
      !auth.passwordHash ||
      !auth.passwordSalt ||
      !data.currentPassword ||
      !verifyPassword(data.currentPassword, auth.passwordHash, auth.passwordSalt)
    ) {
      recordFailedLogin(clientIp);
      return noStoreJson(
        { error: 'Current admin password is incorrect.' },
        { status: 403 }
      );
    }

    clearLoginFailures(clientIp);

    if (data.newPassword) {
      const { passwordHash, passwordSalt } = hashPassword(data.newPassword);
      updateAdminCredentials(passwordHash, passwordSalt, data.adminUsername);
      revokeOtherAdminSessions(currentSession.id);
    } else if (data.adminUsername) {
      updateAdminUsername(data.adminUsername);
    }
  }

  if (data.sessionTtlDays !== undefined) {
    updateSessionDurationDays(data.sessionTtlDays);
  }

  if (data.updateCheckEnabled !== undefined) {
    setGithubSyncEnabled(data.updateCheckEnabled);
  }

  if (data.onboardingCompleted !== undefined) {
    setOnboardingCompleted(data.onboardingCompleted);
  }

  if (data.timeFormat !== undefined) {
    setTimeFormat(data.timeFormat);
  }

  const resolvedMinJitter = data.minJitterMs ?? current.minJitterMs;
  const resolvedMaxJitter = data.maxJitterMs ?? current.maxJitterMs;
  if (resolvedMaxJitter < resolvedMinJitter) {
    return noStoreJson(
      { error: 'Max jitter must be greater than or equal to min jitter.' },
      { status: 400 }
    );
  }

  const resolvedHourly = data.maxRequestsPerHour ?? current.maxRequestsPerHour;
  const resolvedDaily = data.maxRequestsPerDay ?? current.maxRequestsPerDay;
  if (resolvedDaily < resolvedHourly) {
    return noStoreJson(
      { error: 'Daily limit must be greater than or equal to hourly limit.' },
      { status: 400 }
    );
  }

  updateGuardrails({
    minJitterMs: resolvedMinJitter,
    maxJitterMs: resolvedMaxJitter,
    settleDelayMs: data.settleDelayMs ?? current.settleDelayMs,
    maxRequestsPerHour: resolvedHourly,
    maxRequestsPerDay: resolvedDaily,
    cooldownMinutes: data.cooldownMinutes ?? current.cooldownMinutes,
    browserRecycleScrapes:
      data.browserRecycleScrapes ?? current.browserRecycleScrapes,
    proxyUrl: data.proxyUrl,
  });

  return noStoreJson({
    ok: true,
    settings: getPublicSettings(),
    browserStats: getBrowserSessionStats(),
  });
}

export async function PATCH(req: NextRequest) {
  return PUT(req);
}