'use client';

import { AlertCircle, Check, Copy, RotateCcw, Terminal, X } from 'lucide-react';
import { useState } from 'react';
import { useFormatDateTime } from '@/components/common/DateTimeProvider';
import ModalShell from '@/components/common/ModalShell';
import type { ScrapeLogEntry, ScrapeStatus, TimeFormat } from '@/types';
import ScrapeLogTracePanel from './ScrapeLogTracePanel';

interface ScrapeLogDetailModalProps {
  log: ScrapeLogEntry | null;
  timeFormat?: TimeFormat;
  onClose: () => void;
  onLoadIntoTestScrape?: (log: ScrapeLogEntry) => void;
}

function statusBadgeStyle(status: ScrapeStatus): string {
  switch (status) {
    case 'Success':
      return 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60';
    case 'RateLimited':
    case 'Paused':
      return 'bg-amber-950/60 text-amber-300 border-amber-800/60';
    case 'SoldOut':
    case 'Cancelled':
      return 'bg-slate-800/70 text-slate-300 border-slate-700';
    case 'Error':
      return 'bg-rose-950/60 text-rose-300 border-rose-800/60';
  }
}

export default function ScrapeLogDetailModal({
  log,
  timeFormat = '12h',
  onClose,
  onLoadIntoTestScrape,
}: ScrapeLogDetailModalProps) {
  const formatDate = useFormatDateTime();
  const [copiedError, setCopiedError] = useState(false);

  if (!log) return null;

  const handleCopyError = async () => {
    if (!log.errorMessage || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(log.errorMessage);
      setCopiedError(true);
      setTimeout(() => setCopiedError(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <ModalShell
      isOpen={Boolean(log)}
      onClose={onClose}
      tier="tier2"
      ariaLabelledBy="scrape-log-detail-title"
    >
      <div className="px-4 sm:px-6 py-4 border-b border-gunmetal-border flex items-center justify-between gap-2 flex-shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-lg bg-gunmetal-canvas border border-gunmetal-border flex-shrink-0">
            <Terminal className="w-4 h-4 text-sky-400" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="scrape-log-detail-title"
                className="font-bold text-base sm:text-lg text-slate-100 truncate"
              >
                {log.route}
              </h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold bg-gunmetal-canvas text-slate-300 border-gunmetal-border">
                {log.returnDate ? 'Round-Trip' : 'One-Way'}
              </span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${
                  log.provider === 'kayak'
                    ? 'bg-amber-950/60 text-amber-300 border-amber-800/60'
                    : 'bg-sky-950/60 text-sky-300 border-sky-800/60'
                }`}
              >
                {log.provider === 'kayak' ? 'KAYAK' : 'Google Flights'}
              </span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${statusBadgeStyle(
                  log.status
                )}`}
              >
                {log.status}
              </span>
            </div>
            <p className="text-xs text-gunmetal-muted">
              Scrape Log #{log.id} ·{' '}
              {formatDate(log.queriedAt, { timeFormat })}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close scrape log details"
          className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-lg text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-canvas transition-colors flex-shrink-0 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 p-4 sm:p-6 overflow-y-auto [overflow-anchor:none] space-y-5 min-h-0">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-gunmetal-canvas border border-gunmetal-border space-y-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gunmetal-muted block">
              Route &amp; Flight Filter
            </span>
            <span className="text-sm font-semibold text-slate-100 block break-words">
              {log.route}
              {log.flightNumber ? ` (${log.flightNumber})` : ''}
            </span>
          </div>

          <div className="p-3 rounded-lg bg-gunmetal-canvas border border-gunmetal-border space-y-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gunmetal-muted block">
              {log.returnDate ? 'Travel Dates (Round-Trip)' : 'Departure Date(s)'}
            </span>
            <span className="text-sm font-semibold text-slate-100 font-mono block break-words">
              {log.departureDate.split(',').join(', ')}
              {log.returnDate ? ` ↔ ${log.returnDate}` : ''}
            </span>
          </div>

          <div className="p-3 rounded-lg bg-gunmetal-canvas border border-gunmetal-border space-y-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gunmetal-muted block">
              Cabin, Tier &amp; Passengers
            </span>
            <span className="text-sm font-semibold text-slate-100 block">
              {log.cabinClass} ({log.fareTier}) · {log.passengers}{' '}
              {log.passengers === 1 ? 'adult' : 'adults'} ·{' '}
              {log.carryOnBags} carry-on · {log.checkedBags} checked
            </span>
          </div>

          <div className="p-3 rounded-lg bg-gunmetal-canvas border border-gunmetal-border space-y-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gunmetal-muted block">
              HTTP Status, Duration &amp; Page Loads
            </span>
            <span className="text-sm font-semibold text-slate-100 font-mono block">
              HTTP {log.statusCode} · {log.durationMs}ms
              {log.pageLoads !== null
                ? ` · ${log.pageLoads} ${log.pageLoads === 1 ? 'page' : 'pages'}`
                : ''}
            </span>
          </div>

          {log.connectionName && (
            <div className="p-3 rounded-lg bg-gunmetal-canvas border border-gunmetal-border space-y-0.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-gunmetal-muted block">
                Connection
              </span>
              <span className="text-sm font-semibold text-slate-100 block">{log.connectionName}</span>
            </div>
          )}

          <div className="p-3 rounded-lg bg-gunmetal-canvas border border-gunmetal-border space-y-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gunmetal-muted block">
              Outcome Summary
            </span>
            <span className="text-sm font-semibold text-slate-100 block">
              {log.lowestPrice !== null
                ? `${log.currency ?? ''} ${log.lowestPrice} (${log.itineraryCount} itineraries)`
                : `${log.itineraryCount} itineraries`}
            </span>
          </div>

          <div className="p-3 rounded-lg bg-gunmetal-canvas border border-gunmetal-border space-y-0.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-gunmetal-muted block">
              Request Source
            </span>
            <span className="text-sm font-semibold text-slate-100 font-mono block">
              {log.apiKeyId !== null ? `API Key #${log.apiKeyId}` : 'Admin Live Test'}
            </span>
          </div>
        </div>

        {log.errorMessage && (
          <div className="rounded-lg border border-rose-700/70 bg-rose-950/30 overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-rose-800/50 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
                <span>Diagnostic / Error Message</span>
              </span>
              <button
                type="button"
                onClick={() => void handleCopyError()}
                className="min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded text-xs font-semibold bg-gunmetal-card border border-gunmetal-border text-slate-300 hover:text-white hover:bg-gunmetal-border inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedError ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-slate-400" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-3.5 text-xs font-mono text-rose-100 whitespace-pre-wrap break-words leading-relaxed max-h-60 overflow-y-auto">
              {log.errorMessage}
            </pre>
          </div>
        )}

        {log.hasDiagnostics && <ScrapeLogTracePanel logId={log.id} />}
      </div>

      <div className="px-4 sm:px-6 py-3.5 border-t border-gunmetal-border bg-gunmetal-card flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 flex-shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          Close
        </button>
        {onLoadIntoTestScrape && (
          <button
            type="button"
            onClick={() => {
              onLoadIntoTestScrape(log);
              onClose();
            }}
            className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 bg-slate-800/75 hover:bg-slate-700/85 border border-slate-500/80 hover:border-slate-400 text-slate-100 hover:text-white font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Load into Test Scrape</span>
          </button>
        )}
      </div>
    </ModalShell>
  );
}