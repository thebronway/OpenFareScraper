'use client';

import type { BackupImportSummary } from '@/services/backup/types';
import type { PublicScraperSettings } from '@/types';
import JsonExportCard from './data/JsonExportCard';
import JsonImportCard from './data/JsonImportCard';
import PreMigrationSnapshotsCard from './data/PreMigrationSnapshotsCard';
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
        title="Backup, Migration & Database Snapshots"
        description="Export a portable JSON backup to migrate settings, proxy credentials, and API keys to a fresh container, restore from a previous export, or download on-demand and automatic pre-migration SQLite snapshots."
      />

      <JsonExportCard onNotify={onNotify} />

      <JsonImportCard currentSettings={settings} onImported={onImported} onNotify={onNotify} />

      <SqliteSnapshotCard onNotify={onNotify} />

      <PreMigrationSnapshotsCard onNotify={onNotify} />
    </div>
  );
}