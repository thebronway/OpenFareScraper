'use client';

import { Trash2, X } from 'lucide-react';
import ModalShell from '@/components/common/ModalShell';

interface Props {
  name: string | null;
  deleting: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function DeleteConnectionModal({ name, deleting, onConfirm, onCancel }: Props) {
  if (!name) return null;

  return (
    <ModalShell isOpen onClose={onCancel} tier="tier1" zIndexClass="z-[60]" disableEscape={deleting}>
      <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-gunmetal-border flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-bold text-base text-slate-100 truncate">Delete {name}?</h3>
          <p className="text-xs text-gunmetal-muted">Its saved address and login are removed from this instance.</p>
        </div>
        <button
          type="button"
          disabled={deleting}
          onClick={onCancel}
          aria-label="Close modal"
          className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] flex items-center justify-center text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-canvas rounded-lg transition-colors flex-shrink-0 cursor-pointer disabled:opacity-45"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="p-4 sm:p-5 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
        <button
          type="button"
          disabled={deleting}
          onClick={onCancel}
          className="min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs sm:text-sm font-semibold bg-gunmetal-canvas hover:bg-gunmetal-border text-slate-300 hover:text-white border border-gunmetal-border rounded-lg transition-colors cursor-pointer disabled:opacity-45"
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={deleting}
          onClick={onConfirm}
          className="min-h-[44px] sm:min-h-[38px] px-4 py-2 text-xs sm:text-sm font-semibold bg-rose-950/60 hover:bg-rose-900/80 border border-rose-700/80 text-rose-200 hover:text-white rounded-lg shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:pointer-events-none"
        >
          <Trash2 className="w-4 h-4" />
          <span>{deleting ? 'Deleting…' : 'Delete Proxy'}</span>
        </button>
      </div>
    </ModalShell>
  );
}
