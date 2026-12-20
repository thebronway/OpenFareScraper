'use client';

import ConnectionsCard from '@/components/settings/connections/ConnectionsCard';
import type { PublicScraperSettings } from '@/types';

interface Props {
  settings: PublicScraperSettings;
  onSettingsSynced: (updated: PublicScraperSettings) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export default function ConnectionsStep({ settings, onSettingsSynced, onNotify }: Props) {
  return (
    <div className="space-y-5">
      <p className="text-xs text-gunmetal-muted leading-relaxed">
        Proxies are optional. With none added, every search uses this server&apos;s own internet
        connection. Changes here save as soon as you make them.
      </p>
      <ConnectionsCard settings={settings} onSettingsUpdated={onSettingsSynced} onNotify={onNotify} />
    </div>
  );
}
