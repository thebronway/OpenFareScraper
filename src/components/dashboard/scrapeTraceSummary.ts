import type { GoogleAttemptTrace, GoogleScrapeTrace } from '@/scraper/google/googleScrapeTrace';

export interface TraceDaySummary {
  heading: string;
  attempts: string[];
}

function seconds(ms: number | null): string {
  return ms === null ? '—' : `${(ms / 1000).toFixed(1)}s`;
}

const RETRY_LABELS: Record<NonNullable<GoogleAttemptTrace['retryReason']>, string> = {
  no_results: 'no flights found',
  more_flights_failed: 'more flights did not load',
  specific_flight_missing: 'requested flight missing',
};

function expandLabel(expand: GoogleAttemptTrace['expand'], moreButtonsAtEnd: number): string {
  if (expand.skipped === 'nonstop_only') return 'more flights: not needed (nonstop only)';
  if (expand.skipped === 'no_results') return 'more flights: skipped (no flights yet)';
  if (!expand.clicked) {
    return `more flights: no button found${moreButtonsAtEnd > 0 ? ` (${moreButtonsAtEnd} appeared later)` : ''}`;
  }
  if (!expand.requestSent) return `more flights: clicked, no request (${seconds(expand.ms)})`;
  return `more flights: ${expand.newPayloads} new ${expand.newPayloads === 1 ? 'payload' : 'payloads'} (${seconds(expand.ms)})`;
}

/** One line per page load, in plain words, for the scrape log detail view. */
export function summarizeAttempt(a: GoogleAttemptTrace): string {
  const parts = [
    `#${a.number} ${a.kind === 'basic_fallback' ? 'Basic Economy fallback' : a.kind === 'return' ? 'return flights' : a.kind}`,
    seconds(a.totalMs),
    a.freshBrowser ? 'new browser' : 'warm browser',
    `results shown after ${seconds(a.firstResultsMs)}`,
    `page: ${a.pageState}`,
    `cards ${a.cardsInitial} → ${a.cardsFinal}`,
    `flights ${a.counts.initial} → ${a.counts.final}`,
    expandLabel(a.expand, a.moreButtonsAtEnd),
  ];
  if (a.payloads.errors > 0) parts.push(`${a.payloads.errors} Google error responses`);
  if (a.retryReason) parts.push(`retried: ${RETRY_LABELS[a.retryReason]}`);
  return parts.join(' · ');
}

export function summarizeTrace(trace: GoogleScrapeTrace): {
  header: string;
  days: TraceDaySummary[];
} {
  const header = [
    trace.connection ?? 'Unknown connection',
    trace.browser.warm
      ? `browser warm (${trace.browser.scrapesSinceLaunch} earlier ${trace.browser.scrapesSinceLaunch === 1 ? 'search' : 'searches'})`
      : 'browser started for this search',
    `settle delay ${seconds(trace.settleDelayMs)}`,
    ...(trace.truncated ? ['shortened'] : []),
  ].join(' · ');

  const days = trace.days.map((day) => ({
    heading: `${day.date} · ${day.count} ${day.count === 1 ? 'flight' : 'flights'}${
      day.keptAttempt !== null ? ` · used page load #${day.keptAttempt}` : ''
    }${day.domFallback ? ' · read from page' : ''}${day.incomplete ? ' · first results only' : ''}${
      day.returnSearch ? ` · return search ${day.returnSearch.pageLoads} loads` : ''
    }`,
    attempts: [
      ...day.attempts.map(summarizeAttempt),
      ...(day.returnSearch?.attempts ?? []).map(summarizeAttempt),
    ],
  }));

  return { header, days };
}
