'use client';

import { useState } from 'react';
import { RefreshCw, Terminal } from 'lucide-react';
import { useFormatDateTime } from '@/components/common/DateTimeProvider';
import ScrapeLogDetailModal from '@/components/dashboard/ScrapeLogDetailModal';
import type { ScrapeLogEntry, ScrapeStatus, TimeFormat } from '@/types';
import { TIME_FIELDS } from '@/utils/formatDateTime';

interface ScrapeLogsCardProps {
  logs: ScrapeLogEntry[];
  timeFormat?: TimeFormat;
  onRefresh: () => Promise<void>;
  onLoadIntoTestScrape?: (log: ScrapeLogEntry) => void;
}

function badgeStyle(status: ScrapeStatus): string {
  switch (status) {
    case 'Success':
      return 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60';
    case 'RateLimited':
      return 'bg-amber-950/60 text-amber-300 border-amber-800/60';
    case 'Paused':
      return 'bg-amber-950/60 text-amber-300 border-amber-800/60';
    case 'SoldOut':
    case 'Cancelled':
      return 'bg-slate-800/70 text-slate-300 border-slate-700';
    case 'Error':
      return 'bg-rose-950/60 text-rose-300 border-rose-800/60';
  }
}

export function ScrapeLogsCard({
  logs,
  timeFormat = '12h',
  onRefresh,
  onLoadIntoTestScrape,
}: ScrapeLogsCardProps) {
  const formatDate = useFormatDateTime();
  const [selectedLog, setSelectedLog] = useState<ScrapeLogEntry | null>(null);

  return (
    <section className="bg-gunmetal-card border border-gunmetal-border rounded-lg shadow-sm p-4 sm:p-5 transition-colors">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4 text-slate-300" />
          <h2 className="text-sm font-bold text-slate-200">
            Recent Scrape Logs
          </h2>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md text-xs inline-flex items-center justify-center gap-1.5 bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-slate-300 hover:text-white font-semibold transition-colors cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {logs.length === 0 ? (
        <p className="text-xs text-gunmetal-muted py-6 text-center border border-dashed border-gunmetal-border rounded-lg">
          No scrape requests logged yet.
        </p>
      ) : (
        <div className="max-h-80 overflow-y-auto overflow-x-auto lg:overflow-x-hidden border border-gunmetal-border rounded-lg">
          <table className="w-full text-left text-xs lg:table-fixed">
            <thead className="bg-gunmetal-canvas/95 sticky top-0 z-10 border-b border-gunmetal-border text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2.5 px-2.5 lg:w-[104px] whitespace-nowrap">Time</th>
                <th className="py-2.5 px-2.5 lg:w-[76px] whitespace-nowrap">Engine</th>
                <th className="py-2.5 px-2.5 lg:w-[112px] whitespace-nowrap">Connection</th>
                <th className="py-2.5 px-2.5 lg:w-[16%] whitespace-nowrap">Route</th>
                <th className="py-2.5 px-2.5 lg:w-[27%] whitespace-nowrap">Date / Cabin</th>
                <th className="py-2.5 px-2.5 lg:w-[108px] whitespace-nowrap">Status</th>
                <th className="py-2.5 px-2.5 whitespace-nowrap">Result</th>
                <th className="py-2.5 px-2.5 lg:w-[82px] text-right whitespace-nowrap">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gunmetal-border/60">
              {logs.map((log) => {
                const isKayak = log.provider === 'kayak';
                const paxCount = log.passengers;
                const carryOn = log.carryOnBags;
                const checked = log.checkedBags;
                const datesList = log.departureDate.split(',').filter(Boolean);
                const depLabel =
                  datesList.length > 1
                    ? `${datesList[0]} (+${datesList.length - 1}d)`
                    : log.departureDate;
                const dateLabel = log.returnDate
                  ? `${depLabel} ↔ ${log.returnDate}`
                  : depLabel;
                const metaSuffix = [
                  paxCount > 1 ? `${paxCount}p` : null,
                  carryOn > 0 ? `${carryOn}c` : null,
                  checked > 0 ? `${checked}b` : null,
                ]
                  .filter(Boolean)
                  .join('/');

                const resultPreview =
                  log.status === 'Success' && log.lowestPrice !== null
                    ? `${log.currency ?? ''} ${log.lowestPrice} (${log.itineraryCount} flights)`
                    : log.errorMessage || `${log.itineraryCount} flights`;

                return (
                  <tr
                    key={log.id}
                    tabIndex={0}
                    role="button"
                    onClick={() => setSelectedLog(log)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedLog(log);
                      }
                    }}
                    title="Click to inspect full scrape log details"
                    className="hover:bg-gunmetal-canvas/60 focus-visible:bg-gunmetal-canvas/80 focus-visible:outline-none cursor-pointer transition-colors"
                  >
                    <td className="py-2 px-2.5 text-gunmetal-muted whitespace-nowrap">
                      {formatDate(log.queriedAt, { ...TIME_FIELDS, timeFormat })}
                    </td>
                    <td className="py-2 px-2.5 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[10px] font-semibold uppercase ${
                          isKayak
                            ? 'bg-amber-950/60 text-amber-300 border-amber-800/60'
                            : 'bg-sky-950/60 text-sky-300 border-sky-800/60'
                        }`}
                      >
                        {isKayak ? 'KAYAK' : 'Google'}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 text-slate-300 whitespace-nowrap">
                      <div
                        className="truncate max-w-[112px]"
                        title={log.connectionName ?? 'Not recorded (before v0.7.13)'}
                      >
                        {log.connectionName ?? '—'}
                      </div>
                    </td>
                    <td className="py-2 px-2.5 font-medium text-slate-100 whitespace-nowrap">
                      <div
                        className="truncate"
                        title={`${log.route}${log.flightNumber ? ` (${log.flightNumber})` : ''}`}
                      >
                        {log.route}
                        {log.flightNumber ? ` (${log.flightNumber})` : ''}
                      </div>
                    </td>
                    <td className="py-2 px-2.5 text-gunmetal-muted whitespace-nowrap">
                      <div
                        className="truncate"
                        title={`${dateLabel} • ${log.cabinClass} (${log.fareTier})${metaSuffix ? ` • ${metaSuffix}` : ''}`}
                      >
                        {dateLabel} • {log.cabinClass} ({log.fareTier})
                        {metaSuffix ? ` • ${metaSuffix}` : ''}
                      </div>
                    </td>
                    <td className="py-2 px-2.5 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-medium ${badgeStyle(
                          log.status
                        )}`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 text-slate-300 max-w-[220px] lg:max-w-none">
                      <div className="truncate" title={resultPreview}>
                        {resultPreview}
                      </div>
                    </td>
                    <td className="py-2 px-2.5 text-right text-gunmetal-muted whitespace-nowrap">
                      {log.durationMs}ms
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ScrapeLogDetailModal
        log={selectedLog}
        timeFormat={timeFormat}
        onClose={() => setSelectedLog(null)}
        onLoadIntoTestScrape={onLoadIntoTestScrape}
      />
    </section>
  );
}