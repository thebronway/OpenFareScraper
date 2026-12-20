'use client';

import { useCallback, useEffect, useState } from 'react';
import { Archive, Download, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import { useFormatDateTime, type DateTimeFormatter } from '@/components/common/DateTimeProvider';
import { parseContentDispositionFilename } from '@/utils/httpHeaders';
import SettingsCard from '../shared/SettingsCard';

interface PreMigrationSnapshotItem {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

interface Props {
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatTimestamp(format: DateTimeFormatter, iso: string): string {
  return format(
    iso,
    { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' },
    iso
  );
}

function extractVersionTag(filename: string): string | null {
  const match = filename.match(/-(pre-v\d+\.\d+\.\d+)-/);
  return match?.[1] ?? null;
}

export default function PreMigrationSnapshotsCard({ onNotify }: Props) {
  const format = useFormatDateTime();
  const [snapshots, setSnapshots] = useState<PreMigrationSnapshotItem[]>([]);
  const [maxRetained, setMaxRetained] = useState(5);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [downloadingName, setDownloadingName] = useState<string | null>(null);
  const [confirmDeleteName, setConfirmDeleteName] = useState<string | null>(null);
  const [deletingName, setDeletingName] = useState<string | null>(null);

  const loadSnapshots = useCallback(
    async (silent = false) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await fetch('/api/admin/backup/snapshots', {
          method: 'GET',
          cache: 'no-store',
        });
        if (res.status === 401) {
          window.location.assign('/login?next=/settings/data');
          return;
        }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          onNotify(
            data.error || `Failed to load pre-migration snapshots (HTTP ${res.status})`,
            'error'
          );
          return;
        }
        if (Array.isArray(data.snapshots)) {
          setSnapshots(data.snapshots);
        }
        if (typeof data.maxRetained === 'number') {
          setMaxRetained(data.maxRetained);
        }
      } catch {
        onNotify('Network error loading pre-migration snapshots.', 'error');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [onNotify]
  );

  useEffect(() => {
    void loadSnapshots(false);
  }, [loadSnapshots]);

  const handleDownload = async (filename: string) => {
    if (downloadingName !== null) return;
    setDownloadingName(filename);
    try {
      const res = await fetch(
        `/api/admin/backup/snapshots/${encodeURIComponent(filename)}`,
        {
          method: 'GET',
          cache: 'no-store',
        }
      );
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
      const resolvedName =
        parseContentDispositionFilename(disposition) || filename;

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = resolvedName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      onNotify(`Downloaded pre-migration snapshot (${resolvedName})`, 'success');
    } catch {
      onNotify('Network error downloading pre-migration snapshot.', 'error');
    } finally {
      setDownloadingName(null);
    }
  };

  const handleDelete = async (filename: string) => {
    if (deletingName !== null) return;
    setDeletingName(filename);
    try {
      const res = await fetch(
        `/api/admin/backup/snapshots/${encodeURIComponent(filename)}`,
        {
          method: 'DELETE',
        }
      );
      if (res.status === 401) {
        window.location.assign('/login?next=/settings/data');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        onNotify(data.error || 'Failed to delete pre-migration snapshot.', 'error');
        return;
      }
      setConfirmDeleteName(null);
      if (Array.isArray(data.snapshots)) {
        setSnapshots(data.snapshots);
      } else {
        setSnapshots((prev) => prev.filter((item) => item.filename !== filename));
      }
      onNotify(`Deleted pre-migration snapshot (${filename})`, 'success');
    } catch {
      onNotify('Network error deleting pre-migration snapshot.', 'error');
    } finally {
      setDeletingName(null);
    }
  };

  return (
    <SettingsCard className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <Archive className="w-4 h-4 text-sky-400 flex-shrink-0" />
              <span>Automatic Pre-Migration Snapshots</span>
            </h3>
            <span className="px-2 py-0.5 rounded border text-[10px] font-semibold bg-sky-950/60 text-sky-300 border-sky-800/60">
              Last {maxRetained} Retained
            </span>
          </div>
          <p className="text-xs text-gunmetal-muted leading-relaxed">
            Whenever an OpenFareScraper release updates the SQLite schema, an automatic binary backup is saved to <code className="text-slate-300">/app/data/backups/</code> (0600 permissions) via <code className="text-slate-300">VACUUM INTO</code> before migrating.
          </p>
        </div>

        <button
          type="button"
          disabled={loading || refreshing}
          onClick={() => void loadSnapshots(true)}
          className="self-start sm:self-center flex-shrink-0 min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md text-xs font-semibold bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-slate-300 hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-sky-400 ${refreshing ? 'animate-spin' : ''}`}
          />
          <span>Refresh</span>
        </button>
      </div>

      {loading ? (
        <div className="py-8 px-4 text-center border border-gunmetal-border rounded-xl bg-gunmetal-canvas/40 text-xs text-gunmetal-muted inline-flex items-center justify-center gap-2 w-full">
          <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
          <span>Loading pre-migration snapshots...</span>
        </div>
      ) : snapshots.length === 0 ? (
        <div className="py-10 px-4 text-center border-2 border-dashed border-gunmetal-border rounded-xl bg-gunmetal-canvas/30 space-y-2">
          <Archive className="w-7 h-7 text-gunmetal-muted mx-auto" />
          <p className="text-sm font-semibold text-slate-300">
            No automatic pre-migration snapshots yet
          </p>
          <p className="text-xs text-gunmetal-muted">
            Snapshots are created automatically whenever OpenFareScraper detects schema drift and runs a shadow-database migration on startup.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-gunmetal-border border border-gunmetal-border rounded-lg bg-gunmetal-card/90 overflow-hidden">
          {snapshots.map((item) => {
            const isDownloading = downloadingName === item.filename;
            const isDeleting = deletingName === item.filename;
            const isConfirming = confirmDeleteName === item.filename;
            const versionTag = extractVersionTag(item.filename);

            return (
              <div
                key={item.filename}
                className="p-3 sm:px-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className="font-mono text-xs font-semibold text-slate-100 truncate"
                      title={item.filename}
                    >
                      {item.filename}
                    </span>
                    {versionTag && (
                      <span className="px-2 py-0.5 rounded border text-[10px] font-mono font-semibold bg-emerald-950/60 text-emerald-300 border-emerald-800/60 flex-shrink-0">
                        {versionTag}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-gunmetal-muted">
                    <span>Created {formatTimestamp(format, item.createdAt)}</span>
                    <span>·</span>
                    <span className="font-mono">{formatBytes(item.sizeBytes)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-end lg:self-center flex-shrink-0">
                  <button
                    type="button"
                    disabled={isDownloading || isDeleting}
                    onClick={() => void handleDownload(item.filename)}
                    className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
                  >
                    {isDownloading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span>{isDownloading ? 'Downloading...' : 'Download .db'}</span>
                  </button>

                  {isConfirming ? (
                    <>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => void handleDelete(item.filename)}
                        className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md bg-rose-950/60 hover:bg-rose-900/80 border border-rose-700/80 text-xs font-semibold text-rose-200 hover:text-white inline-flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{isDeleting ? 'Deleting...' : 'Confirm Delete'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteName(null)}
                        className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-300 hover:text-white transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={isDownloading || isDeleting}
                      onClick={() => setConfirmDeleteName(item.filename)}
                      aria-label={`Delete snapshot ${item.filename}`}
                      title="Delete snapshot"
                      className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-md bg-gunmetal-canvas hover:bg-rose-950/60 border border-gunmetal-border hover:border-rose-700/80 text-gunmetal-muted hover:text-rose-200 transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </SettingsCard>
  );
}