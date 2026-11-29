'use client';

import type {
  AdminPasskeyRecord,
  AdminSessionRecord,
  ApiKeyRecord,
  PublicScraperSettings,
} from '@/types';
import ActiveSessionsCard from './security/ActiveSessionsCard';
import AdminCredentialsCard from './security/AdminCredentialsCard';
import ApiKeysCard from './security/ApiKeysCard';
import InstanceProtectionCard from './security/InstanceProtectionCard';
import PasskeysCard from './security/PasskeysCard';
import SettingsIntroBanner from './shared/SettingsIntroBanner';

interface Props {
  settings: PublicScraperSettings;
  keys: ApiKeyRecord[];
  sessions: AdminSessionRecord[];
  passkeys: AdminPasskeyRecord[];
  onRefreshKeys: () => Promise<void>;
  onRefreshSessions: () => Promise<void>;
  onSessionsUpdated: (sessions: AdminSessionRecord[]) => void;
  onPasskeysUpdated: (passkeys: AdminPasskeyRecord[]) => void;
  onSettingsUpdated: (settings: PublicScraperSettings) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export default function SecurityTab({
  settings,
  keys,
  sessions,
  passkeys,
  onRefreshKeys,
  onRefreshSessions,
  onSessionsUpdated,
  onPasskeysUpdated,
  onSettingsUpdated,
  onNotify,
}: Props) {
  return (
    <div className="space-y-6 pt-2">
      <SettingsIntroBanner
        title="Authentication, Sessions & Passkeys"
        description="Protect your OpenFareScraper dashboard and API endpoints with username/password login, multi-device WebAuthn passkeys, and revocable SQLite sessions."
      />

      <InstanceProtectionCard
        username={settings.adminUsername}
        passkeyCount={passkeys.length}
      />

      <AdminCredentialsCard
        currentUsername={settings.adminUsername}
        onSettingsUpdated={onSettingsUpdated}
        onSessionsChanged={onRefreshSessions}
        onNotify={onNotify}
      />

      <PasskeysCard
        passkeys={passkeys}
        onPasskeysUpdated={onPasskeysUpdated}
        onNotify={onNotify}
      />

      <ActiveSessionsCard
        sessions={sessions}
        sessionTtlDays={settings.sessionTtlDays}
        onSessionsUpdated={onSessionsUpdated}
        onSettingsUpdated={onSettingsUpdated}
        onNotify={onNotify}
      />

      <ApiKeysCard
        keys={keys}
        onRefresh={onRefreshKeys}
        onNotify={onNotify}
      />
    </div>
  );
}