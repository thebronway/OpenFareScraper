'use client';

import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileJson, Loader2, Upload, X } from 'lucide-react';
import { DEFAULT_GUARDRAILS } from '@/components/settings/guardrails/guardrailsConfig';
import type { BackupImportSummary } from '@/services/backup/types';
import type { PublicScraperSettings } from '@/types';
import SettingsCard from '../shared/SettingsCard';
import RestoreOverwriteWarningModal from './RestoreOverwriteWarningModal';

interface Props {
  currentSettings?: PublicScraperSettings;
  onImported: (updatedSettings: PublicScraperSettings, summary: BackupImportSummary) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

function getOverwriteImpactLabels(
  currentSettings: PublicScraperSettings | undefined,
  preview: ParsedFilePreview
): string[] {
  if (!currentSettings) return [];
  const impacted: string[] = [];

  if (preview.hasSettings) {
    const hasCustomGuardrails =
      currentSettings.googleMinJitterMs !== DEFAULT_GUARDRAILS.googleMinJitterMs ||
      currentSettings.googleMaxJitterMs !== DEFAULT_GUARDRAILS.googleMaxJitterMs ||
      currentSettings.googleSettleDelayMs !== DEFAULT_GUARDRAILS.googleSettleDelayMs ||
      currentSettings.googleMaxRequestsPerHour !== DEFAULT_GUARDRAILS.googleMaxRequestsPerHour ||
      currentSettings.googleMaxRequestsPerDay !== DEFAULT_GUARDRAILS.googleMaxRequestsPerDay ||
      currentSettings.googleCooldownMinutes !== DEFAULT_GUARDRAILS.googleCooldownMinutes ||
      (currentSettings.kayakMinJitterMs ?? DEFAULT_GUARDRAILS.kayakMinJitterMs) !==
        DEFAULT_GUARDRAILS.kayakMinJitterMs ||
      (currentSettings.kayakMaxJitterMs ?? DEFAULT_GUARDRAILS.kayakMaxJitterMs) !==
        DEFAULT_GUARDRAILS.kayakMaxJitterMs ||
      (currentSettings.kayakSettleDelayMs ?? DEFAULT_GUARDRAILS.kayakSettleDelayMs) !==
        DEFAULT_GUARDRAILS.kayakSettleDelayMs ||
      (currentSettings.kayakMaxRequestsPerHour ?? DEFAULT_GUARDRAILS.kayakMaxRequestsPerHour) !==
        DEFAULT_GUARDRAILS.kayakMaxRequestsPerHour ||
      (currentSettings.kayakMaxRequestsPerDay ?? DEFAULT_GUARDRAILS.kayakMaxRequestsPerDay) !==
        DEFAULT_GUARDRAILS.kayakMaxRequestsPerDay ||
      (currentSettings.kayakCooldownMinutes ?? DEFAULT_GUARDRAILS.kayakCooldownMinutes) !==
        DEFAULT_GUARDRAILS.kayakCooldownMinutes ||
      (currentSettings.scraperRoutingMode ?? 'us_ca_google_else_kayak') !==
        'us_ca_google_else_kayak' ||
      (currentSettings.googleFailbackToKayak ?? true) !== true ||
      Boolean(currentSettings.kayakAllowMajorOtas) ||
      Boolean(currentSettings.kayakAllowOtherOtas) ||
      currentSettings.browserRecycleScrapes !== DEFAULT_GUARDRAILS.browserRecycleScrapes;

    if (hasCustomGuardrails) {
      impacted.push('custom anti-bot guardrails');
    }
    if (currentSettings.sessionTtlDays !== 30) {
      impacted.push(`session lifetime (${currentSettings.sessionTtlDays} days)`);
    }
    if (!currentSettings.updateCheckEnabled) {
      impacted.push('GitHub update sync preference');
    }
  }

  if (preview.hasSecrets && currentSettings.hasProxy) {
    impacted.push('configured outbound proxy');
  }

  return impacted;
}

interface ParsedFilePreview {
  fileName: string;
  rawObject: Record<string, unknown>;
  appVersion: string | null;
  exportedAt: string | null;
  hasSettings: boolean;
  hasSecrets: boolean;
  apiKeysCount: number;
  logsCount: number;
}

export default function JsonImportCard({ currentSettings, onImported, onNotify }: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [preview, setPreview] = useState<ParsedFilePreview | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [showOverwriteWarning, setShowOverwriteWarning] = useState(false);
  const [lastSummary, setLastSummary] = useState<BackupImportSummary | null>(null);

  const overwriteImpacts = preview
    ? getOverwriteImpactLabels(currentSettings, preview)
    : [];

  const clearSelection = () => {
    setPreview(null);
    setParseError(null);
    setShowOverwriteWarning(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setParseError(null);
    setLastSummary(null);

    if (file.size > 10 * 1024 * 1024) {
      setParseError('Backup file exceeds the 10 MB maximum size limit.');
      setPreview(null);
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setParseError('Selected file is not a valid OpenFareScraper JSON backup object.');
        setPreview(null);
        return;
      }

      const obj = parsed as Record<string, unknown>;
      if (obj.format !== 'openfarescraper-backup') {
        setParseError(
          'Unrecognized backup format. Please select an OpenFareScraper JSON backup file.'
        );
        setPreview(null);
        return;
      }

      const hasSettings = Boolean(
        obj.settings && typeof obj.settings === 'object' && !Array.isArray(obj.settings)
      );
      const hasSecrets = Boolean(
        obj.secrets && typeof obj.secrets === 'object' && !Array.isArray(obj.secrets)
      );
      const apiKeysCount = Array.isArray(obj.apiKeys) ? obj.apiKeys.length : 0;
      const logsCount = Array.isArray(obj.scrapeLogs) ? obj.scrapeLogs.length : 0;

      if (!hasSettings && !hasSecrets && apiKeysCount === 0 && logsCount === 0) {
        setParseError(
          'Backup file does not contain settings, secrets, API keys, or scrape logs.'
        );
        setPreview(null);
        return;
      }

      setPreview({
        fileName: file.name,
        rawObject: obj,
        appVersion: typeof obj.appVersion === 'string' ? obj.appVersion : null,
        exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : null,
        hasSettings,
        hasSecrets,
        apiKeysCount,
        logsCount,
      });
    } catch {
      setParseError('Unable to parse JSON. Please select a valid .json backup file.');
      setPreview(null);
    }
  };

  const handleConfirmImport = async () => {
    if (!preview || importing) return;
    setImporting(true);
    setParseError(null);

    try {
      const res = await fetch('/api/admin/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(preview.rawObject),
      });

      if (res.status === 401) {
        window.location.assign('/login?next=/settings/data');
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        const msg = data.error || `Import failed (HTTP ${res.status})`;
        setParseError(msg);
        onNotify(msg, 'error');
        return;
      }

      const summary = data.summary as BackupImportSummary;
      setLastSummary(summary);
      clearSelection();
      if (data.settings) {
        onImported(data.settings as PublicScraperSettings, summary);
      }
      onNotify('Backup imported and applied successfully', 'success');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Network error importing backup';
      setParseError(msg);
      onNotify(msg, 'error');
    } finally {
      setImporting(false);
      setShowOverwriteWarning(false);
    }
  };

  const handleRestoreClick = () => {
    if (!preview || importing) return;
    if (overwriteImpacts.length > 0) {
      setShowOverwriteWarning(true);
    } else {
      void handleConfirmImport();
    }
  };

  return (
    <>
    <SettingsCard className="space-y-4">
      <div>
        <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
          <Upload className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>Schema-Tolerant JSON Import</span>
        </h3>
        <p className="text-xs text-gunmetal-muted mt-0.5 leading-relaxed">
          Restore guardrail settings, outbound proxy credentials, API key hashes, and optional scrape logs from an OpenFareScraper{' '}
          <span className="font-mono text-slate-300">.json</span> backup. Unknown legacy fields are stripped automatically, and proxy credentials are re-encrypted with this container&apos;s active key.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileChange}
          className="hidden"
        />
        <button
          type="button"
          disabled={importing}
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-slate-200 hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45"
        >
          <FileJson className="w-4 h-4 text-sky-400" />
          <span>{preview ? 'Choose Different File' : 'Select Backup .json File'}</span>
        </button>

        {preview && (
          <button
            type="button"
            disabled={importing}
            onClick={clearSelection}
            className="min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-lg text-xs font-semibold bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-gunmetal-muted hover:text-slate-100 inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {parseError && (
        <div className="p-3 rounded-lg bg-rose-950/45 border border-rose-700/70 flex items-start gap-2 text-xs text-rose-200">
          <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
          <span>{parseError}</span>
        </div>
      )}

      {preview && (
        <div className="p-3.5 rounded-lg bg-gunmetal-card/90 border border-gunmetal-border space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono font-bold text-slate-100 truncate">
              {preview.fileName}
            </span>
            {preview.appVersion && (
              <span className="px-2 py-0.5 rounded border bg-gunmetal-canvas border-gunmetal-border font-mono text-[11px] text-slate-300">
                Exported from v{preview.appVersion}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            {preview.hasSettings && (
              <span className="px-2 py-0.5 rounded border bg-sky-950/60 text-sky-300 border-sky-800/60">
                Settings Included
              </span>
            )}
            {preview.hasSecrets && (
              <span className="px-2 py-0.5 rounded border bg-amber-950/60 text-amber-300 border-amber-800/60">
                Outbound Proxy Included
              </span>
            )}
            {preview.apiKeysCount > 0 && (
              <span className="px-2 py-0.5 rounded border bg-emerald-950/60 text-emerald-300 border-emerald-800/60">
                {preview.apiKeysCount} API Key{preview.apiKeysCount === 1 ? '' : 's'} (merged safely)
              </span>
            )}
            {preview.logsCount > 0 && (
              <span className="px-2 py-0.5 rounded border bg-sky-950/60 text-sky-300 border-sky-800/60">
                {preview.logsCount} Scrape Log{preview.logsCount === 1 ? '' : 's'}
              </span>
            )}
          </div>

          <div className="pt-2 border-t border-gunmetal-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <span className="text-[11px] text-gunmetal-muted">
              Admin credentials, sessions, and passkeys are untouched during JSON import.
            </span>
            <button
              type="button"
              disabled={importing}
              onClick={handleRestoreClick}
              className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-emerald-950/60 hover:bg-emerald-900/75 border border-emerald-700/80 text-emerald-200 hover:text-white shadow-sm inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
            >
              {importing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>{importing ? 'Importing...' : 'Restore Backup Now'}</span>
            </button>
          </div>
        </div>
      )}

      {lastSummary && (
        <div className="p-3 rounded-lg bg-emerald-950/35 border border-emerald-800/60 text-xs text-emerald-200 space-y-1">
          <div className="font-semibold text-emerald-100 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>Import Complete</span>
          </div>
          <p className="text-[11px] font-mono">
            Settings: {lastSummary.settingsUpdated ? 'Updated' : 'Unchanged'} · Secrets re-encrypted: {lastSummary.secretsImported} · API keys: {lastSummary.apiKeysImported} · Scrape logs: {lastSummary.scrapeLogsImported}
            {lastSummary.strippedUnknownFields > 0
              ? ` · Legacy fields stripped: ${lastSummary.strippedUnknownFields}`
              : ''}
          </p>
          {lastSummary.warnings.length > 0 && (
            <ul className="list-disc pl-4 text-[11px] text-amber-300 pt-1">
              {lastSummary.warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </SettingsCard>

    <RestoreOverwriteWarningModal
      isOpen={showOverwriteWarning}
      importing={importing}
      impactedItems={overwriteImpacts}
      onConfirm={() => void handleConfirmImport()}
      onCancel={() => setShowOverwriteWarning(false)}
    />
    </>
  );
}