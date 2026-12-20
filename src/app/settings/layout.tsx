import type { ReactNode } from 'react';
import SettingsForm from '@/components/settings/SettingsForm';
import { apiKeysDb } from '@/db/apiKeys';
import { authDb } from '@/db/auth';
import { settingsDb } from '@/db/settings';
import { requireServerAuth } from '@/services/auth/serverSession';
import { getConfiguredTimezone } from '@/utils/configuredTimezone';

export const dynamic = 'force-dynamic';

function preloadSettingsData(sessionId: number) {
  const settings = settingsDb.getPublic();
  const keys = apiKeysDb.list();
  const sessions = authDb.listSessions(sessionId);
  const passkeys = authDb.listPasskeys();
  const timezone = getConfiguredTimezone();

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