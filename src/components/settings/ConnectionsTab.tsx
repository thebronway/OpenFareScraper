'use client';

import type { PublicScraperSettings } from '@/types';
import ConnectionsCard from './connections/ConnectionsCard';
import SettingsIntroBanner from './shared/SettingsIntroBanner';

interface Props {
  settings: PublicScraperSettings;
  onSettingsUpdated: (settings: PublicScraperSettings) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export default function ConnectionsTab({ settings, onSettingsUpdated, onNotify }: Props) {
  return (
    <div className="space-y-6 pt-2">
      <SettingsIntroBanner
        title="Connections"
        description="Choose whether searches use this server's own internet connection or go through a proxy, and set up backup proxies."
      />
      <ConnectionsCard
        settings={settings}
        onSettingsUpdated={onSettingsUpdated}
        onNotify={onNotify}
      />
    </div>
  );
}
