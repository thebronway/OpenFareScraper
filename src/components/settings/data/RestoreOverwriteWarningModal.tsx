'use client';

import { AlertTriangle, Upload, X } from 'lucide-react';
import ModalShell from '@/components/common/ModalShell';

interface Props {
  isOpen: boolean;
  importing: boolean;
  impactedItems: string[];
  onConfirm: () => void;
  onCancel: () => void;
}

export default function RestoreOverwriteWarningModal({
  isOpen,
  importing,
  impactedItems,
  onConfirm,
  onCancel,
}: Props) {
  if (!isOpen) return null;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onCancel}
      tier="tier1"
      zIndexClass="z-[60]"
      disableEscape={importing}
    >
      <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-gunmetal-border flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 text-amber-400 min-w-0">
          <div className="p-2 rounded-lg bg-amber-950/60 border border-amber-800/60 flex-shrink-0">
            <AlertTriangle className="w-5 h-5 text-amber-400" />
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-base text-slate-100 truncate">
              Overwrite Existing Settings?
            </h3>
            <p className="text-xs text-gunmetal-muted">
              This backup will replace customized settings on this instance
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={importing}
          onClick={onCancel}
          aria-label="Close modal"
          className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] flex items-center justify-center text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-canvas rounded-lg transition-colors flex-shrink-0 cursor-pointer disabled:opacity-45"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
        <div className="bg-amber-950/25 border border-amber-800/60 rounded-lg p-3.5 space-y-2 text-xs text-amber-200/95 leading-relaxed">
          <p className="font-semibold text-amber-100">
            Restoring this backup will overwrite your {impactedItems.join(', ')}.
          </p>
          <p>
            Existing API keys will be kept, and any keys from the backup will be merged without duplicates. Admin credentials, sessions, and passkeys are untouched.
          </p>
        </div>

        <div className="pt-2 border-t border-gunmetal-border flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={importing}
            onClick={onCancel}
            className="min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs sm:text-sm font-semibold bg-gunmetal-canvas hover:bg-gunmetal-border text-slate-300 hover:text-white border border-gunmetal-border rounded-lg transition-colors cursor-pointer disabled:opacity-45"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={importing}
            onClick={onConfirm}
            className="min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs sm:text-sm font-semibold bg-amber-950/60 hover:bg-amber-900/75 text-amber-200 hover:text-white border border-amber-700/80 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-45 disabled:pointer-events-none"
          >
            <Upload className="w-4 h-4" />
            <span>{importing ? 'Restoring...' : 'Overwrite & Restore'}</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
}