'use client';

import { useState } from 'react';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import JsonImportCard from '@/components/settings/data/JsonImportCard';
import type { BackupImportSummary } from '@/services/backup/types';
import type { PublicScraperSettings } from '@/types';

interface Props {
  settings: PublicScraperSettings;
  onRestored: (updatedSettings: PublicScraperSettings) => Promise<void> | void;
  onJumpToSummary: () => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export default function RestoreStep({
  settings,
  onRestored,
  onJumpToSummary,
  onNotify,
}: Props) {
  const [restoredSummary, setRestoredSummary] =
    useState<BackupImportSummary | null>(null);

  const handleImported = async (
    updatedSettings: PublicScraperSettings,
    summary: BackupImportSummary
  ) => {
    setRestoredSummary(summary);
    await onRestored(updatedSettings);
  };

  return (
    <div className="space-y-4">
      <JsonImportCard
        currentSettings={settings}
        onImported={(updated, summary) => void handleImported(updated, summary)}
        onNotify={onNotify}
      />

      {restoredSummary ? (
        <div className="p-3.5 rounded-lg bg-emerald-950/35 border border-emerald-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2 text-emerald-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
            <span>
              Your restored settings and API keys are now active in this wizard. Click <strong className="text-emerald-100">Continue</strong> to review each step, or jump straight to the final summary.
            </span>
          </div>
          <button
            type="button"
            onClick={onJumpToSummary}
            className="self-start sm:self-center flex-shrink-0 min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5 rounded-md bg-emerald-950/60 hover:bg-emerald-900/75 border border-emerald-700/80 text-emerald-200 hover:text-white font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>Jump to Summary</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        <div className="p-3.5 rounded-lg bg-gunmetal-canvas/40 border border-gunmetal-border text-xs text-gunmetal-muted leading-relaxed">
          Setting up a brand-new instance? Leave this step blank and click <strong className="text-slate-200">Continue</strong> to configure your preferences manually.
        </div>
      )}
    </div>
  );
}