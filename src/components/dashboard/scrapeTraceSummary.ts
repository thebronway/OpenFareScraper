import type { GoogleDropSample } from '@/scraper/google/googleParseStats';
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
  results_cleared: 'Google cleared the results after an error',
  specific_flight_missing: 'requested flight missing',
};

function expandLabel(expand: GoogleAttemptTrace['expand'], moreButtonsAtEnd: number): string {
  if (expand.skipped === 'nonstop_only') return 'more flights: not needed (nonstop only)';
  if (expand.skipped === 'no_results') return 'more flights: skipped (no flights yet)';
  if (expand.skipped === 'full_list_shown' && moreButtonsAtEnd === 0) {
    return 'more flights: not needed (Google showed its full list)';
  }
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
    `cards ${a.cardsInitial} → ${a.cardsFinal}${
      a.cardsWithoutPrice ? ` (${a.cardsWithoutPrice} without a price)` : ''
    }`,
    `flights ${a.counts.initial} → ${a.counts.final}`,
    expandLabel(a.expand, a.moreButtonsAtEnd),
  ];
  if (a.payloads.errors > 0) parts.push(`${a.payloads.errors} Google error responses`);
  if (a.retryReason) parts.push(`retried: ${RETRY_LABELS[a.retryReason]}`);
  return parts.join(' · ');
}

function reasonLabel(reason: string): string {
  return reason.replace(/_/g, ' ');
}

function countsLabel(counts: Partial<Record<string, number>>): string {
  return Object.entries(counts)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([reason, n]) => `${reasonLabel(reason)} ${n}`)
    .join(', ');
}

function sampleLabel(s: GoogleDropSample): string {
  const stage =
    s.stage === 'duplicate' ? 'duplicate in one response' : `${s.stage === 'skipped' ? 'skipped' : 'failed'}: ${reasonLabel(s.reason)}`;
  const flight = [s.airline, s.flightNumber].filter(Boolean).join(' ') || 'unknown flight';
  const route = `${s.origin ?? '?'}→${s.destination ?? '?'}`;
  const times = s.departureTime ? `${s.departureTime} → ${s.arrivalTime ?? '?'}` : 'no date';
  const stops = s.stops === null ? null : s.stops === 0 ? 'nonstop' : `${s.stops} ${s.stops === 1 ? 'stop' : 'stops'}`;
  const price = s.price === null ? 'no price' : `price ${s.price}`;
  const legs = s.legs && s.legs.length > 0 ? [`legs: ${s.legs.join(' | ')}`] : [];
  return ['↳ example', stage, flight, route, times, ...(stops ? [stops] : []), price, ...legs].join(' · ');
}

/** When each Google flight-data request was sent and answered, and when the click happened. */
export function summarizeRequests(a: GoogleAttemptTrace): string[] {
  const requests = a.shoppingRequests;
  if (!requests || requests.length === 0) return [];
  const parts = requests.map((r) => {
    const check = !r.details
      ? ''
      : r.details.bgrLength === null
        ? ', no browser check'
        : `, browser check ${r.details.bgrLength} chars`;
    return `sent ${seconds(r.sentMs)} → ${r.doneMs === null ? 'no answer' : `answered ${seconds(r.doneMs)}`} ${r.result} (${
      r.beforeClick ? "page's own" : 'after click'
    }${check}${r.details ? `, body ${r.details.bodyBytes} bytes` : ''})`;
  });
  if (a.expand.clickMs != null) parts.push(`more flights step at ${seconds(a.expand.clickMs)}`);
  return [`↳ Google data requests: ${parts.join(' · ')}`];
}

/** What happened to the flights Google sent, then up to 3 examples of each kind of drop. */
export function summarizeDrops(a: GoogleAttemptTrace): string[] {
  const d = a.drops;
  if (!d) return [];
  const parts = [`↳ read ${d.read} from Google`, `kept ${d.kept}`];
  const skipped = countsLabel(d.skipped);
  if (skipped) parts.push(`skipped: ${skipped}`);
  if (d.duplicates.samePayload > 0 || d.duplicates.otherPayload > 0) {
    parts.push(`duplicates: ${d.duplicates.samePayload} in one response, ${d.duplicates.otherPayload} across responses`);
  }
  const rejected = countsLabel(d.rejected);
  if (rejected) parts.push(`failed checks: ${rejected}`);
  return [parts.join(' · '), ...d.samples.map(sampleLabel)];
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
      ...day.attempts.flatMap((a) => [summarizeAttempt(a), ...summarizeRequests(a), ...summarizeDrops(a)]),
      ...(day.returnSearch?.attempts ?? []).flatMap((a) => [summarizeAttempt(a), ...summarizeRequests(a), ...summarizeDrops(a)]),
    ],
  }));

  return { header, days };
}
