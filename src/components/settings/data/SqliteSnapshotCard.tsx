'use client';

import { useState } from 'react';
import { Database, Download, Loader2 } from 'lucide-react';
import { parseContentDispositionFilename } from '@/utils/httpHeaders';
import { formatLocalDateStamp } from '@/utils/localDate';
import SettingsCard from '../shared/SettingsCard';

interface Props {
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export default function SqliteSnapshotCard({ onNotify }: Props) {
  const [downloading, setDownloading] = useState(false);

  const handleDownloadSnapshot = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const res = await fetch('/api/admin/backup/sqlite', {
        method: 'GET',
        cache: 'no-store',
      });

      if (res.status === 401) {
        window.location.assign('/login?next=/settings/data');
        return;
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        onNotify(
          data.error || `Snapshot download failed (HTTP ${res.status})`,
          'error'
        );
        return;
      }

      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition');
      const fileName =
        parseContentDispositionFilename(disposition) ||
        `openfarescraper-snapshot-${formatLocalDateStamp()}.db`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      onNotify(`Downloaded live SQLite snapshot (${fileName})`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Network error downloading SQLite snapshot',
        'error'
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <SettingsCard className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="space-y-1">
        <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
          <Database className="w-4 h-4 text-sky-400 flex-shrink-0" />
          <span>Binary SQLite Snapshot (.db)</span>
        </h3>
        <p className="text-xs text-gunmetal-muted leading-relaxed">
          Generate a consistent live WAL binary snapshot via <code className="text-slate-300">VACUUM INTO</code> for point-in-time archival backups. Note: encrypted proxy values require the matching <code className="text-slate-300">.encryption_key</code> or <code className="text-slate-300">ENCRYPTION_SECRET</code>.
        </p>
      </div>

      <button
        type="button"
        disabled={downloading}
        onClick={() => void handleDownloadSnapshot()}
        className="self-start sm:self-center flex-shrink-0 min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-slate-200 hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
      >
        {downloading ? (
          <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
        ) : (
          <Download className="w-4 h-4 text-sky-400" />
        )}
        <span>{downloading ? 'Creating Snapshot...' : 'Download .db Snapshot'}</span>
      </button>
    </SettingsCard>
  );
}