import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import SettingsForm from '@/components/settings/SettingsForm';
import { listApiKeys } from '@/db/apiKeys';
import { listPasskeys } from '@/db/passkeys';
import { listAdminSessions } from '@/db/sessions';
import { getPublicSettings } from '@/db/settings';
import { ADMIN_COOKIE_NAME, getAdminSessionFromToken } from '@/utils/auth';

export const dynamic = 'force-dynamic';

function preloadSettingsData(sessionId: number) {
  const settings = getPublicSettings();
  const keys = listApiKeys();
  const sessions = listAdminSessions(sessionId);
  const passkeys = listPasskeys();
  const timezone =
    process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  return { settings, keys, sessions, passkeys, timezone };
}

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const token = cookies().get(ADMIN_COOKIE_NAME)?.value;
  const session = getAdminSessionFromToken(token);
  if (!session) {
    redirect('/login?next=/settings/general');
  }

  const { settings, keys, sessions, passkeys, timezone } = preloadSettingsData(
    session.id
  );

  return (
    <>
      <SettingsForm
        initialSettings={settings}
        initialKeys={keys}
        initialSessions={sessions}
        initialPasskeys={passkeys}
        timezone={timezone}
      />
      {children}
    </>
  );
}