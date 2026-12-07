'use client';

import { AlertTriangle, Download, X } from 'lucide-react';
import ModalShell from '@/components/common/ModalShell';

interface Props {
  isOpen: boolean;
  exporting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function PlaintextSecretWarningModal({
  isOpen,
  exporting,
  onConfirm,
  onCancel,
}: Props) {
  if (!isOpen) return null;

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onCancel}
      tier="tier1"
      disableEscape={exporting}
    >
      <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-gunmetal-border flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 text-amber-400 min-w-0">
          <div className="p-2 rounded-lg bg-amber-950/60 border border-amber-800/60 flex-shrink-0">
            <AlertTriangle className="w-5 h-5 text-amber-400" />
          </div>
          <div className="min-w-0">
            <h3 className="font-bold text-base text-slate-100 truncate">
              Unencrypted Credentials Warning
            </h3>
            <p className="text-xs text-gunmetal-muted">
              Portable JSON export includes plaintext proxy credentials
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={exporting}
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
            The downloaded .json file will contain your unencrypted outbound proxy URL.
          </p>
          <p>
            To make this backup portable across fresh containers with a new encryption key, your saved outbound proxy URL (including any embedded username and password) is exported in plaintext.
          </p>
        </div>

        <ul className="space-y-1.5 text-xs text-gunmetal-muted leading-relaxed list-disc pl-4">
          <li>Store the file securely (e.g. encrypted password manager or private local backup).</li>
          <li>Do not commit this file to Git or share it in bug reports or forums.</li>
          <li>When imported, your proxy URL is automatically re-encrypted at rest with the active instance key.</li>
        </ul>

        <div className="pt-2 border-t border-gunmetal-border flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={exporting}
            onClick={onCancel}
            className="min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs sm:text-sm font-semibold bg-gunmetal-canvas hover:bg-gunmetal-border text-slate-300 hover:text-white border border-gunmetal-border rounded-lg transition-colors cursor-pointer disabled:opacity-45"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={onConfirm}
            className="min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs sm:text-sm font-semibold bg-amber-950/60 hover:bg-amber-900/75 text-amber-200 hover:text-white border border-amber-700/80 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-45 disabled:pointer-events-none"
          >
            <Download className="w-4 h-4" />
            <span>{exporting ? 'Exporting...' : 'Download with Secrets'}</span>
          </button>
        </div>
      </div>
    </ModalShell>
  );
}