'use client';

import type { BackupImportSummary } from '@/services/backup/types';
import type { PublicScraperSettings } from '@/types';
import JsonExportCard from './data/JsonExportCard';
import JsonImportCard from './data/JsonImportCard';
import SqliteSnapshotCard from './data/SqliteSnapshotCard';
import SettingsIntroBanner from './shared/SettingsIntroBanner';

interface Props {
  settings: PublicScraperSettings;
  onImported: (updatedSettings: PublicScraperSettings, summary: BackupImportSummary) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export default function DataTab({ settings, onImported, onNotify }: Props) {
  return (
    <div className="space-y-6 pt-2">
      <SettingsIntroBanner
        title="Portable Backup, Restore & SQLite Snapshots"
        description="Export guardrail settings, outbound proxy credentials, and API key hashes before major schema upgrades or container migrations, or download a consistent binary SQLite snapshot."
      />

      <JsonExportCard onNotify={onNotify} />

      <JsonImportCard currentSettings={settings} onImported={onImported} onNotify={onNotify} />

      <SqliteSnapshotCard onNotify={onNotify} />
    </div>
  );
}