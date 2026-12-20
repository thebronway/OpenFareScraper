import { NextRequest } from 'next/server';
import { authDb } from '@/db/auth';
import { connectionsDb } from '@/db/connections';
import { settingsDb } from '@/db/settings';
import { getBrowserSessionStats } from '@/scraper/browserManager';
import { noStoreJson, requireAdminAuth } from '@/services/auth/apiGuard';
import { checkAlwaysModeRule } from '@/services/connections/connectionSelection';
import { checkLoginRateLimit, clearLoginFailures, getClientIp, hashPassword, recordFailedLogin, verifyPassword } from '@/utils/auth';
import { updateSettingsSchema } from '@/utils/validation';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const guard = requireAdminAuth(req);
  if (guard.error) return guard.error;

 return noStoreJson({
    settings: settingsDb.getPublic(),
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
  const current = settingsDb.get();
  const auth = authDb.getConfig();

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
      authDb.updateCredentials(passwordHash, passwordSalt, data.adminUsername);
      authDb.revokeOtherSessions(currentSession.id);
    } else if (data.adminUsername) {
      authDb.updateUsername(data.adminUsername);
    }
  }

  if (data.sessionTtlDays !== undefined) {
    authDb.updateSessionDurationDays(data.sessionTtlDays);
  }

  if (data.updateCheckEnabled !== undefined) {
    settingsDb.setGithubSyncEnabled(data.updateCheckEnabled);
  }

  if (data.onboardingCompleted !== undefined) {
    settingsDb.setOnboardingCompleted(data.onboardingCompleted);
  }

  if (data.timeFormat !== undefined) {
    settingsDb.setTimeFormat(data.timeFormat);
  }

  if (data.connectionMode !== undefined) {
    const ruleError = checkAlwaysModeRule(data.connectionMode, connectionsDb.list());
    if (ruleError) {
      return noStoreJson({ error: ruleError }, { status: 400 });
    }
    settingsDb.setConnectionMode(data.connectionMode);
  }

  const resolvedGoogleMinJitter =
    data.googleMinJitterMs ?? current.googleMinJitterMs;
  const resolvedGoogleMaxJitter =
    data.googleMaxJitterMs ?? current.googleMaxJitterMs;
  if (resolvedGoogleMaxJitter < resolvedGoogleMinJitter) {
    return noStoreJson(
      {
        error:
          'Google max jitter must be greater than or equal to Google min jitter.',
      },
      { status: 400 }
    );
  }

  const resolvedGoogleHourly =
    data.googleMaxRequestsPerHour ?? current.googleMaxRequestsPerHour;
  const resolvedGoogleDaily =
    data.googleMaxRequestsPerDay ?? current.googleMaxRequestsPerDay;
  if (resolvedGoogleDaily < resolvedGoogleHourly) {
    return noStoreJson(
      {
        error:
          'Google daily limit must be greater than or equal to Google hourly limit.',
      },
      { status: 400 }
    );
  }

  const resolvedKayakMinJitter =
    data.kayakMinJitterMs ?? current.kayakMinJitterMs;
  const resolvedKayakMaxJitter =
    data.kayakMaxJitterMs ?? current.kayakMaxJitterMs;
  if (resolvedKayakMaxJitter < resolvedKayakMinJitter) {
    return noStoreJson(
      { error: 'KAYAK max jitter must be greater than or equal to min jitter.' },
      { status: 400 }
    );
  }

  const resolvedKayakHourly =
    data.kayakMaxRequestsPerHour ?? current.kayakMaxRequestsPerHour;
  const resolvedKayakDaily =
    data.kayakMaxRequestsPerDay ?? current.kayakMaxRequestsPerDay;
  if (resolvedKayakDaily < resolvedKayakHourly) {
    return noStoreJson(
      {
        error:
          'KAYAK daily limit must be greater than or equal to KAYAK hourly limit.',
      },
      { status: 400 }
    );
  }

  settingsDb.updateGuardrails({
    googleMinJitterMs: resolvedGoogleMinJitter,
    googleMaxJitterMs: resolvedGoogleMaxJitter,
    googleSettleDelayMs:
      data.googleSettleDelayMs ?? current.googleSettleDelayMs,
    googleMaxRequestsPerHour: resolvedGoogleHourly,
    googleMaxRequestsPerDay: resolvedGoogleDaily,
    googleCooldownMinutes:
      data.googleCooldownMinutes ?? current.googleCooldownMinutes,
    browserRecycleScrapes:
      data.browserRecycleScrapes ?? current.browserRecycleScrapes,
    scraperRoutingMode: data.scraperRoutingMode,
    googleFailbackToKayak: data.googleFailbackToKayak,
    kayakAllowMajorOtas: data.kayakAllowMajorOtas,
    kayakAllowOtherOtas: data.kayakAllowOtherOtas,
    kayakMinJitterMs: resolvedKayakMinJitter,
    kayakMaxJitterMs: resolvedKayakMaxJitter,
    kayakSettleDelayMs: data.kayakSettleDelayMs ?? current.kayakSettleDelayMs,
    kayakMaxRequestsPerHour: resolvedKayakHourly,
    kayakMaxRequestsPerDay: resolvedKayakDaily,
    kayakCooldownMinutes:
      data.kayakCooldownMinutes ?? current.kayakCooldownMinutes,
  });

  return noStoreJson({
    ok: true,
    settings: settingsDb.getPublic(),
    browserStats: getBrowserSessionStats(),
  });
}

export async function PATCH(req: NextRequest) {
  return PUT(req);
}