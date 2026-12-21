'use client';

import { Activity, Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { GoogleScrapeTrace } from '@/scraper/google/googleScrapeTrace';
import { summarizeTrace } from './scrapeTraceSummary';

interface ScrapeLogTracePanelProps {
  logId: number;
}

type LoadState =
  | { phase: 'loading' }
  | { phase: 'error'; message: string }
  | { phase: 'ready'; trace: GoogleScrapeTrace | null };

/** What the search did, page load by page load. Loaded only when the log entry is opened. */
export default function ScrapeLogTracePanel({ logId }: ScrapeLogTracePanelProps) {
  const [state, setState] = useState<LoadState>({ phase: 'loading' });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setState({ phase: 'loading' });
    (async () => {
      try {
        const res = await fetch(`/api/admin/logs/${logId}/diagnostics`, { cache: 'no-store' });
        const data = (await res.json()) as { diagnostics?: GoogleScrapeTrace | null; error?: string };
        if (!active) return;
        if (!res.ok) {
          setState({ phase: 'error', message: data.error ?? 'Could not load the search trace.' });
          return;
        }
        setState({ phase: 'ready', trace: data.diagnostics ?? null });
      } catch {
        if (active) setState({ phase: 'error', message: 'Could not load the search trace.' });
      }
    })();
    return () => {
      active = false;
    };
  }, [logId]);

  const handleCopy = async () => {
    if (state.phase !== 'ready' || !state.trace || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(state.trace, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const summary = state.phase === 'ready' && state.trace ? summarizeTrace(state.trace) : null;

  return (
    <div className="rounded-lg border border-gunmetal-border bg-gunmetal-canvas overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-gunmetal-border flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          <Activity className="w-4 h-4 text-sky-400 flex-shrink-0" />
          <span>Search Trace</span>
        </span>
        {summary && (
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded text-xs font-semibold bg-gunmetal-card border border-gunmetal-border text-slate-300 hover:text-white hover:bg-gunmetal-border inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-400" />
                <span>Copy JSON</span>
              </>
            )}
          </button>
        )}
      </div>
      <div className="p-3.5 text-xs font-mono text-slate-300 leading-relaxed space-y-3">
        {state.phase === 'loading' && <p className="text-gunmetal-muted">Loading...</p>}
        {state.phase === 'error' && <p className="text-rose-300">{state.message}</p>}
        {state.phase === 'ready' && !summary && (
          <p className="text-gunmetal-muted">No trace was recorded for this search.</p>
        )}
        {summary && (
          <>
            <p className="text-gunmetal-muted break-words">{summary.header}</p>
            {summary.days.map((day, i) => (
              <div key={`${day.heading}-${i}`} className="space-y-1">
                <p className="font-semibold text-slate-100 break-words">{day.heading}</p>
                <ul className="space-y-1">
                  {day.attempts.map((line, j) => (
                    <li key={j} className="break-words pl-3 border-l border-gunmetal-border">
                      {line}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
