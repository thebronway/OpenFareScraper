import type { ReactNode } from 'react';
import SettingsForm from '@/components/settings/SettingsForm';
import { listApiKeys } from '@/db/apiKeys';
import { listPasskeys } from '@/db/passkeys';
import { listAdminSessions } from '@/db/sessions';
import { getPublicSettings } from '@/db/settings';
import { requireServerAuth } from '@/services/auth/serverSession';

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
  const session = requireServerAuth('/settings/general');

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