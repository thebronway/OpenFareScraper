'use client';

import { createPortal } from 'react-dom';
import { AlertCircle, AlertTriangle, CheckCircle2, Search, Timer, X } from 'lucide-react';
import SearchProgressBar from './SearchProgressBar';
import type { ProgressSegment } from './searchProgressBarModel';

export interface ScrapeProgressState {
  phase: 'running' | 'success' | 'warning' | 'error';
  title: string;
  detail: string;
  /** A quieter second line: the dates being searched and what has been found so far. */
  context?: string | null;
  /**
   * The current card of a streamed search: a pause or a search, each with its own bar. A new card
   * (new id) replaces the previous one.
   */
  progress?: ProgressSegment;
  /** Cancel was pressed: the search stops after the current page finishes. */
  cancelling?: boolean;
}

interface ScrapeProgressToastProps {
  state: ScrapeProgressState | null;
  onDismiss: () => void;
  /** Stops the running search: the ✕ does this while a search runs, and closes the toast after. */
  onCancel?: () => void;
  /** False until the server has accepted the search, so there is something to cancel. */
  canCancel?: boolean;
}

export default function ScrapeProgressToast({
  state,
  onDismiss,
  onCancel,
  canCancel = false,
}: ScrapeProgressToastProps) {
  if (!state || typeof document === 'undefined') return null;

  const running = state.phase === 'running';
  // Waiting (queue or pause) shows a timer; a running search a magnifier: the bar shows it is working
  const StatusIcon =
    state.phase === 'success'
      ? CheckCircle2
      : state.phase === 'warning'
        ? AlertTriangle
        : state.phase === 'error'
          ? AlertCircle
          : state.progress?.kind === 'search'
            ? Search
            : Timer;
  const iconColor =
    state.phase === 'success'
      ? 'text-emerald-400'
      : state.phase === 'warning'
        ? 'text-amber-400'
        : state.phase === 'error'
          ? 'text-rose-400'
          : 'text-sky-400';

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
        // Each pause or search is its own card: a new key shows it arriving in place of the last
        key={state.phase === 'running' && state.progress ? `card-${state.progress.id}` : state.phase}
        className={`flex items-center gap-3 pl-3 pr-2 py-3 rounded-xl border shadow-2xl shadow-black/80 bg-gunmetal-card text-slate-100 w-full sm:w-96 animate-toast-card-in motion-reduce:animate-none ${borderStyle}`}
      >
        <div className="p-2 rounded-lg bg-gunmetal-canvas border border-gunmetal-border flex-shrink-0">
          <StatusIcon className={`w-5 h-5 ${iconColor}`} aria-hidden="true" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-100 leading-snug">
            {state.title}
          </p>
          <p className="text-xs text-slate-300 mt-0.5 break-words leading-relaxed">
            {state.detail}
          </p>
          {state.context && (
            <p className="text-[11px] text-gunmetal-muted mt-0.5 leading-relaxed tabular-nums">
              {state.context}
            </p>
          )}
          {state.phase === 'running' && state.progress && (
            <SearchProgressBar segment={state.progress} />
          )}

        </div>

        {running && state.cancelling ? (
          // Nothing left to press while the search stops; the space keeps the text from shifting
          <span className="self-start min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] flex-shrink-0" aria-hidden="true" />
        ) : running && onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            disabled={!canCancel}
            aria-label="Cancel search"
            title="Cancel search"
            className="self-start min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] -my-1 inline-flex items-center justify-center rounded-lg bg-rose-950/60 hover:bg-rose-900/80 border border-rose-700/80 hover:border-rose-500 text-rose-300 hover:text-white shadow-sm transition-colors flex-shrink-0 cursor-pointer disabled:opacity-45 disabled:pointer-events-none"
          >
            <X className="w-4 h-4" strokeWidth={2.75} />
          </button>
        ) : (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close"
            title="Close"
            className="self-start min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] -my-1 inline-flex items-center justify-center rounded-lg text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-canvas transition-colors flex-shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>,
    document.body
  );
}