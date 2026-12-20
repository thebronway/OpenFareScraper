'use client';

import { createPortal } from 'react-dom';
import { AlertCircle, AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';

export interface ScrapeProgressState {
  phase: 'running' | 'success' | 'warning' | 'error';
  title: string;
  detail: string;
  /** Current step of a streamed search, shown as a progress bar while running. */
  progress?: { step: number; total: number };
}

interface ScrapeProgressToastProps {
  state: ScrapeProgressState | null;
  onDismiss: () => void;
}

export default function ScrapeProgressToast({
  state,
  onDismiss,
}: ScrapeProgressToastProps) {
  if (!state || typeof document === 'undefined') return null;

  const borderStyle =
    state.phase === 'running'
      ? 'border-sky-500/80 ring-1 ring-sky-500/40'
      : state.phase === 'success'
        ? 'border-emerald-500/80 ring-1 ring-emerald-500/40'
        : state.phase === 'warning'
          ? 'border-amber-500/80 ring-1 ring-amber-500/40'
          : 'border-rose-500/80 ring-1 ring-rose-500/40';

  return createPortal(
    <div
      role={state.phase === 'error' ? 'alert' : 'status'}
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 z-[70]"
    >
      <div
        className={`flex items-start gap-3 px-4 py-3 rounded-xl border shadow-2xl shadow-black/80 bg-gunmetal-card text-slate-100 max-w-full sm:max-w-md ${borderStyle}`}
      >
        {state.phase === 'running' ? (
          <Loader2 className="w-5 h-5 text-sky-400 animate-spin flex-shrink-0 mt-0.5" />
        ) : state.phase === 'success' ? (
          <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" />
        ) : state.phase === 'warning' ? (
          <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
        ) : (
          <AlertCircle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
        )}

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-100 leading-snug">
            {state.title}
          </p>
          <p className="text-xs text-gunmetal-muted mt-0.5 break-words leading-relaxed">
            {state.detail}
          </p>
          {state.phase === 'running' && state.progress && (
            <div
              className="mt-2 h-1.5 rounded-full bg-gunmetal-canvas overflow-hidden"
              role="progressbar"
              aria-label="Search progress"
              aria-valuemin={0}
              aria-valuemax={state.progress.total}
              aria-valuenow={state.progress.step}
            >
              <div
                className="h-full rounded-full bg-sky-500/80 transition-[width] duration-500"
                style={{
                  width: `${Math.min(100, Math.round((state.progress.step / Math.max(1, state.progress.total)) * 100))}%`,
                }}
              />
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss scrape status"
          className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] -mr-1.5 -my-1.5 inline-flex items-center justify-center rounded-lg text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-canvas transition-colors flex-shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>,
    document.body
  );
}