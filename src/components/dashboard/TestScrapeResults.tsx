'use client';

import { AlertTriangle, ArrowRightLeft, Info } from 'lucide-react';
import type { RouteItinerary, ScrapeDegradedFilter, ScrapeResponse, ScrapeWarning } from '@/types';
import RawPayloadAccordion from './RawPayloadAccordion';

const DEGRADED_FILTER_LABELS: Record<ScrapeDegradedFilter, string> = {
  exclude_basic_economy: 'Exclude Basic Economy',
  carry_on_bags: 'Carry-On Bag Filter',
  checked_bags: 'Checked Bag Filter',
};

const WARNING_MESSAGES: Record<ScrapeWarning, { title: string; detail: string }> = {
  airline_prices_may_be_missing: {
    title: 'Some Airline Prices May Be Missing:',
    detail:
      "KAYAK can leave out airlines' own prices when the return flight uses different airports. To find one airline's own prices, name that airline for both flights. If you already have, use fewer airports.",
  },
  matching_trips_may_be_missing: {
    title: 'Some Matching Trips May Be Missing:',
    detail:
      "KAYAK returns a limited list that mixes every combination of this trip's airports, so some trips using the airports you asked for may not be listed. Finding none does not mean the trip is sold out.",
  },
  google_results_incomplete: {
    title: 'Only the First Results Loaded:',
    detail:
      'Google Flights would not load its full flight list, even after retries, so only its first results are shown. The lowest price is usually still right, but a specific flight may be missing. Search again later for the full list.',
  },
};

interface TestScrapeResultsProps {
  result: ScrapeResponse;
  lastRequestIncludedRaw: boolean;
  /** Results from finished steps of a streamed search, shown if the final result has none. */
  partialItineraries?: RouteItinerary[];
}

function providerBadgeMeta(provider?: 'google' | 'kayak' | 'both'): {
  label: string;
  classes: string;
} {
  if (provider === 'kayak') {
    return {
      label: 'KAYAK',
      classes: 'bg-amber-950/60 text-amber-300 border-amber-800/60',
    };
  }
  if (provider === 'both') {
    return {
      label: 'Google + KAYAK',
      classes: 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60',
    };
  }
  return {
    label: 'Google Flights',
    classes: 'bg-sky-950/60 text-sky-300 border-sky-800/60',
  };
}

export default function TestScrapeResults({
  result,
  lastRequestIncludedRaw,
  partialItineraries = [],
}: TestScrapeResultsProps) {
  const providerBadge = providerBadgeMeta(result.meta.provider);
  const passengers = result.meta.passengers ?? 1;
  const failbackReasons = result.meta.failbackReasons ?? [];
  const degradedFilters = result.meta.degradedFilters ?? [];
  const warnings = result.meta.warnings ?? [];
  const showingPartial =
    result.itineraries.length === 0 && partialItineraries.length > 0;
  const itineraries = showingPartial ? partialItineraries : result.itineraries;

  return (
    <div className="mt-4 p-3.5 rounded-lg bg-gunmetal-canvas border border-gunmetal-border text-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-slate-100">
            Status: {result.status}
          </span>
          {result.meta.tripType === 'round_trip' && (
            <span className="px-2 py-0.5 rounded border text-[11px] font-semibold bg-gunmetal-card text-slate-200 border-gunmetal-border">
              Round-Trip
            </span>
          )}
          <span
            className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${providerBadge.classes}`}
          >
            {providerBadge.label}
          </span>
          {result.meta.failbackUsed && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold bg-amber-950/60 text-amber-300 border-amber-800/60">
              <ArrowRightLeft className="w-3 h-3" />
              <span>Failback Used</span>
            </span>
          )}
          {result.price !== null && (
            <span className="text-emerald-300 font-semibold font-mono">
              Lowest: {result.currency} {result.price}/pp
              {passengers > 1 && result.totalPrice !== null && result.totalPrice !== undefined
                ? ` (${result.currency} ${result.totalPrice} total)`
                : ''}
            </span>
          )}
        </div>

        <span className="text-gunmetal-muted font-mono">
          {showingPartial
            ? `${itineraries.length} partial`
            : result.itineraries.length}{' '}
          itineraries · {result.meta.durationMs}ms
          {typeof result.meta.navigationsRun === 'number'
            ? ` · ${result.meta.navigationsRun} nav`
            : ''}
          {typeof result.meta.jitterMs === 'number' && result.meta.jitterMs > 0
            ? ` · ${result.meta.jitterMs}ms jitter`
            : ''}
        </span>
      </div>

      {degradedFilters.length > 0 && (
        <div className="p-2.5 rounded-md bg-amber-950/30 border border-amber-800/60 text-amber-200 text-[11px] flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-amber-100">
              Unapplied Filters:{' '}
            </span>
            <span>
              {degradedFilters
                .map((f) => DEGRADED_FILTER_LABELS[f] ?? f)
                .join(', ')}
            </span>
            <span className="text-amber-200/80">
              {' '}
              — returned prices may include unfiltered fares for these options.
            </span>
          </div>
        </div>
      )}

      {warnings.map((warning) => (
        <div
          key={warning}
          className="p-2.5 rounded-md bg-amber-950/30 border border-amber-800/60 text-amber-200 text-[11px] flex items-start gap-2"
        >
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-amber-100">
              {WARNING_MESSAGES[warning]?.title ?? 'Warning:'}{' '}
            </span>
            <span>{WARNING_MESSAGES[warning]?.detail ?? warning}</span>
          </div>
        </div>
      ))}

      {failbackReasons.length > 0 && (
        <div className="p-2.5 rounded-md bg-amber-950/30 border border-amber-800/60 text-amber-200 text-[11px] space-y-1">
          <span className="font-semibold text-amber-100 block">
            {result.meta.failbackUsed
              ? 'Automatic Failback Reasons:'
              : 'Capability Notices:'}
          </span>
          <ul className="list-disc pl-4 space-y-0.5">
            {failbackReasons.map((reason, idx) => (
              <li key={idx}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      {result.errorMessage && (
        <p className={result.status === 'Cancelled' ? 'text-slate-300' : 'text-rose-300'}>
          {result.errorMessage}
        </p>
      )}

      {showingPartial && (
        <div className="p-2.5 rounded-md bg-sky-950/30 border border-sky-800/60 text-sky-200 text-[11px] flex items-start gap-2">
          <Info className="w-3.5 h-3.5 text-sky-400 flex-shrink-0 mt-0.5" />
          <span>
            Showing {itineraries.length}{' '}
            {itineraries.length === 1 ? 'itinerary' : 'itineraries'} from the steps
            that finished before the search stopped. Later steps did not finish.
          </span>
        </div>
      )}

      {itineraries.length > 0 && (
        <div className="max-h-72 overflow-y-auto divide-y divide-gunmetal-border/70 border border-gunmetal-border rounded-lg">
          {itineraries.slice(0, 15).map((itin, idx) => {
            const itinProvider = providerBadgeMeta(itin.provider);
            return (
              <div
                key={`${itin.airline}-${itin.flightNumber}-${itin.departureTime}-${idx}`}
                className="px-3 py-2.5 flex items-start justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-100">
                      {itin.airline} {itin.flightNumber}
                    </span>
                    <span className="text-gunmetal-muted">
                      ({itin.origin} → {itin.destination})
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${itinProvider.classes}`}
                    >
                      {itinProvider.label}
                    </span>
                    {itin.bookingProvider && (
                      <span className="px-1.5 py-0.5 rounded border border-gunmetal-border bg-gunmetal-card text-[10px] text-slate-300">
                        {itin.bookingProvider}
                        {itin.bookingProviderTier ? ` (${itin.bookingProviderTier})` : ''}
                      </span>
                    )}
                  </div>
                  <div className="text-gunmetal-muted">
                    {itin.departureTime} → {itin.arrivalTime} • {itin.duration} •{' '}
                    {itin.isNonstop
                      ? 'Nonstop'
                      : `${itin.stops} stop${itin.stops > 1 ? 's' : ''}${
                          itin.layoverAirports.length > 0
                            ? ` via ${itin.layoverAirports.join(', ')}`
                            : ''
                        }`}
                  </div>
                  {itin.airportChanges && itin.airportChanges.length > 0 && (
                    <div className="text-[11px] font-semibold text-amber-300">
                      Change airports: {itin.airportChanges.map((c) => `${c.arrive} → ${c.depart}`).join(', ')}
                    </div>
                  )}
                  {itin.codeshares && itin.codeshares.length > 0 && (
                    <div className="text-[11px] font-mono text-slate-400">
                      Codeshares: {itin.codeshares.join(', ')}
                    </div>
                  )}
                  {itin.returnSlice && (
                    <div className="pt-1 mt-1 border-t border-gunmetal-border/60 text-slate-300 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                          Return:
                        </span>
                        <span className="font-semibold text-slate-100">
                          {itin.returnSlice.airline} {itin.returnSlice.flightNumber}
                        </span>
                        <span className="text-gunmetal-muted">
                          ({itin.returnSlice.origin} → {itin.returnSlice.destination})
                        </span>
                      </div>
                      <div className="text-gunmetal-muted">
                        {itin.returnSlice.departureTime} →{' '}
                        {itin.returnSlice.arrivalTime} • {itin.returnSlice.duration} •{' '}
                        {itin.returnSlice.isNonstop
                          ? 'Nonstop'
                          : `${itin.returnSlice.stops} stop${
                              itin.returnSlice.stops > 1 ? 's' : ''
                            }${
                              itin.returnSlice.layoverAirports.length > 0
                                ? ` via ${itin.returnSlice.layoverAirports.join(', ')}`
                                : ''
                            }`}
                      </div>
                      {itin.returnSlice.airportChanges &&
                        itin.returnSlice.airportChanges.length > 0 && (
                          <div className="text-[11px] font-semibold text-amber-300">
                            Return change airports:{' '}
                            {itin.returnSlice.airportChanges
                              .map((c) => `${c.arrive} → ${c.depart}`)
                              .join(', ')}
                          </div>
                        )}
                      {itin.returnSlice.codeshares &&
                        itin.returnSlice.codeshares.length > 0 && (
                          <div className="text-[11px] font-mono text-slate-400">
                            Return Codeshares:{' '}
                            {itin.returnSlice.codeshares.join(', ')}
                          </div>
                        )}
                    </div>
                  )}
                </div>

                <div className="text-right shrink-0 font-mono">
                  <div className="font-semibold text-emerald-300">
                    {result.currency} {itin.price}
                    {passengers > 1 ? '/pp' : ''}
                  </div>
                  {passengers > 1 && itin.totalPrice !== undefined && (
                    <div className="text-[10px] text-gunmetal-muted">
                      {result.currency} {itin.totalPrice} total
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {(lastRequestIncludedRaw || result.meta.rawPayload !== null) && (
        <RawPayloadAccordion rawPayload={result.meta.rawPayload} />
      )}
    </div>
  );
}