'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ExternalLink, Loader2, Plane, Play } from 'lucide-react';
import RawPayloadAccordion from '@/components/dashboard/RawPayloadAccordion';
import ScrapeProgressToast, { type ScrapeProgressState } from '@/components/dashboard/ScrapeProgressToast';
import SettingsSelect from '@/components/settings/shared/SettingsSelect';
import { buildGoogleFlightsUrl } from '@/scraper/urlBuilder';
import type { CabinClass, FareTier, ScrapeRequest, ScrapeResponse } from '@/types';

interface LiveTestScrapeCardProps {
  globalPaused: boolean;
  onScrapeCompleted: () => Promise<void>;
}

const IATA_CODE_REGEX = /^[A-Z]{3}$/;

function defaultFutureDate(): string {
  const future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  return future.toISOString().slice(0, 10);
}

function parseAirportList(raw: string): { codes: string[]; invalid: string[] } {
  const tokens = raw
    .split(',')
    .map((part) => part.trim().toUpperCase())
    .filter(Boolean);
  const unique = Array.from(new Set(tokens));
  const invalid = unique.filter((code) => !IATA_CODE_REGEX.test(code));
  return { codes: unique, invalid };
}

export function LiveTestScrapeCard({
  globalPaused,
  onScrapeCompleted,
}: LiveTestScrapeCardProps) {
  const [origin, setOrigin] = useState('DCA');
  const [destination, setDestination] = useState('LAX');
  const [departureDate, setDepartureDate] = useState(defaultFutureDate);
  const [cabinClass, setCabinClass] = useState<CabinClass>('economy');
  const [fareTier, setFareTier] = useState<FareTier>('Standard');
  const [currency, setCurrency] = useState('USD');
  const [maxStops, setMaxStops] = useState<string>('');
  const [airline, setAirline] = useState('');
  const [flightNumber, setFlightNumber] = useState('');
  const [includeRaw, setIncludeRaw] = useState(false);
  const [lastRequestIncludedRaw, setLastRequestIncludedRaw] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ScrapeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progressToast, setProgressToast] = useState<ScrapeProgressState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const scheduleToastClear = (ms: number) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setProgressToast(null);
    }, ms);
  };

  const googleFlightsUrl = useMemo(() => {
    const parsedOrigin = parseAirportList(origin);
    const parsedDest = parseAirportList(destination);
    if (
      parsedOrigin.codes.length === 0 ||
      parsedOrigin.codes.length > 8 ||
      parsedOrigin.invalid.length > 0 ||
      parsedDest.codes.length === 0 ||
      parsedDest.codes.length > 8 ||
      parsedDest.invalid.length > 0 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(departureDate)
    ) {
      return null;
    }

    const req: ScrapeRequest = {
      origin: parsedOrigin.codes.length === 1 ? parsedOrigin.codes[0] : parsedOrigin.codes,
      destination: parsedDest.codes.length === 1 ? parsedDest.codes[0] : parsedDest.codes,
      departureDate,
      cabinClass,
      fareTier,
      currency: currency.trim().toUpperCase() || 'USD',
    };
    return buildGoogleFlightsUrl(req);
  }, [origin, destination, departureDate, cabinClass, fareTier, currency]);

  async function handleRunTest(e: React.FormEvent) {
    e.preventDefault();
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }

    const parsedOrigin = parseAirportList(origin);
    const parsedDest = parseAirportList(destination);

    if (parsedOrigin.codes.length === 0 || parsedOrigin.invalid.length > 0) {
      setError('Origin must be 1–8 comma-separated 3-letter IATA codes (e.g. DCA or DCA, IAD, BWI).');
      return;
    }
    if (parsedOrigin.codes.length > 8) {
      setError('Origin supports at most 8 unique IATA airport codes.');
      return;
    }
    if (parsedDest.codes.length === 0 || parsedDest.invalid.length > 0) {
      setError('Destination must be 1–8 comma-separated 3-letter IATA codes (e.g. LAX).');
      return;
    }
    if (parsedDest.codes.length > 8) {
      setError('Destination supports at most 8 unique IATA airport codes.');
      return;
    }

    const routeLabel = `${parsedOrigin.codes.join(',')} → ${parsedDest.codes.join(',')}`;
    const payload: Record<string, unknown> = {
      origin: parsedOrigin.codes.length === 1 ? parsedOrigin.codes[0] : parsedOrigin.codes,
      destination: parsedDest.codes.length === 1 ? parsedDest.codes[0] : parsedDest.codes,
      departureDate,
      cabinClass,
      fareTier,
      currency: currency.trim().toUpperCase() || 'USD',
      includeRaw,
    };

    if (maxStops !== '') {
      payload.maxStops = Number(maxStops);
    }
    const cleanCarrier = airline.trim().toUpperCase();
    if (cleanCarrier) {
      payload.airline = cleanCarrier;
    }
    const cleanFlight = flightNumber.trim().toUpperCase().replace(/\s+/g, '');
    if (cleanFlight) {
      payload.flightNumber = cleanFlight;
    }

    setRunning(true);
    setError(null);
    setResult(null);
    setLastRequestIncludedRaw(includeRaw);
    setProgressToast({
      phase: 'running',
      title: `Scraping ${routeLabel}`,
      detail: `Queued in serial Chromium FIFO worker (${departureDate} · ${cabinClass} · ${fareTier})...`,
    });

    try {
      const res = await fetch('/api/admin/test-scrape', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok && !data.status) {
        const msg = data.error ?? 'Test scrape failed.';
        setError(msg);
        setProgressToast({
          phase: 'error',
          title: `Scrape failed (${routeLabel})`,
          detail: msg,
        });
        scheduleToastClear(8000);
        return;
      }

      const scrapeResult = data as ScrapeResponse;
      setResult(scrapeResult);
      await onScrapeCompleted();

      if (scrapeResult.status === 'Success') {
        setProgressToast({
          phase: 'success',
          title: `Scrape complete (${routeLabel})`,
          detail: `${scrapeResult.itineraries.length} itineraries · Lowest ${scrapeResult.currency} ${scrapeResult.price} · ${scrapeResult.meta.durationMs}ms`,
        });
        scheduleToastClear(5000);
      } else if (scrapeResult.status === 'SoldOut') {
        setProgressToast({
          phase: 'warning',
          title: `No matching flights (${routeLabel})`,
          detail: `Completed in ${scrapeResult.meta.durationMs}ms with 0 matching itineraries.`,
        });
        scheduleToastClear(5000);
      } else {
        setProgressToast({
          phase: 'error',
          title: `Scrape ${scrapeResult.status} (${routeLabel})`,
          detail: scrapeResult.errorMessage || `Completed in ${scrapeResult.meta.durationMs}ms.`,
        });
        scheduleToastClear(8000);
      }
    } catch {
      const msg = 'Network error running test scrape.';
      setError(msg);
      setProgressToast({
        phase: 'error',
        title: `Scrape failed (${routeLabel})`,
        detail: msg,
      });
      scheduleToastClear(8000);
    } finally {
      setRunning(false);
    }
  }

  return (
    <section className="bg-gunmetal-card border border-gunmetal-border rounded-lg shadow-sm p-4 sm:p-5 transition-colors">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Plane className="h-4 w-4 text-slate-300" />
          <h2 className="text-sm font-bold text-slate-200">
            Live Test Scrape
          </h2>
        </div>
        <span className="text-xs text-gunmetal-muted">
          Headless Chromium Verification
        </span>
      </div>

      <form onSubmit={handleRunTest} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Origin (1–8 IATA)
            </label>
            <input
              type="text"
              required
              value={origin}
              onChange={(e) => setOrigin(e.target.value.toUpperCase())}
              placeholder="DCA, IAD, BWI"
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm uppercase focus:outline-none focus:border-slate-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Destination (1–8 IATA)
            </label>
            <input
              type="text"
              required
              value={destination}
              onChange={(e) => setDestination(e.target.value.toUpperCase())}
              placeholder="LAX, BUR, SNA"
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm uppercase focus:outline-none focus:border-slate-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Date
            </label>
            <input
              type="date"
              required
              value={departureDate}
              onChange={(e) => setDepartureDate(e.target.value)}
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm focus:outline-none focus:border-slate-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Cabin
            </label>
            <SettingsSelect
              compactDesktop
              value={cabinClass}
              onChange={(e) => setCabinClass(e.target.value as CabinClass)}
            >
              <option value="economy">Economy</option>
              <option value="premium_economy">Premium Econ</option>
              <option value="business">Business</option>
              <option value="first">First</option>
            </SettingsSelect>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Fare Tier
            </label>
            <SettingsSelect
              compactDesktop
              value={fareTier}
              onChange={(e) => setFareTier(e.target.value as FareTier)}
            >
              <option value="Standard">Standard</option>
              <option value="Basic">Basic</option>
            </SettingsSelect>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Currency
            </label>
            <input
              type="text"
              maxLength={3}
              required
              value={currency}
              onChange={(e) => setCurrency(e.target.value.toUpperCase())}
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm uppercase focus:outline-none focus:border-slate-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Max Stops (Optional)
            </label>
            <SettingsSelect
              compactDesktop
              value={maxStops}
              onChange={(e) => setMaxStops(e.target.value)}
            >
              <option value="">Any stops</option>
              <option value="0">Nonstop (0)</option>
              <option value="1">Up to 1 stop</option>
              <option value="2">Up to 2 stops</option>
              <option value="3">Up to 3 stops</option>
            </SettingsSelect>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Carrier (Optional)
            </label>
            <input
              type="text"
              maxLength={2}
              value={airline}
              onChange={(e) => setAirline(e.target.value.toUpperCase())}
              placeholder="e.g. UA"
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm uppercase focus:outline-none focus:border-slate-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Flight # (Optional)
            </label>
            <input
              type="text"
              value={flightNumber}
              onChange={(e) => setFlightNumber(e.target.value.toUpperCase())}
              placeholder="e.g. 687 or UA219,UA1283"
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm uppercase focus:outline-none focus:border-slate-500"
            />
          </div>

          <label className="min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeRaw}
              onChange={(e) => setIncludeRaw(e.target.checked)}
              className="w-4 h-4 accent-slate-500 rounded cursor-pointer flex-shrink-0"
            />
            <span className="text-xs font-semibold text-slate-200 truncate">
              Include Raw Payload (50 KB)
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={running || globalPaused}
            className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 bg-slate-800/75 hover:bg-slate-700/85 border border-slate-500/80 hover:border-slate-400 text-slate-100 hover:text-white font-semibold shadow-sm transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
          >
            {running ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            <span>{running ? 'Scraping Google Flights...' : 'Run Live Scrape'}</span>
          </button>

          {googleFlightsUrl && (
            <a
              href={googleFlightsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 bg-gunmetal-canvas border border-gunmetal-border text-slate-300 hover:text-[#4285F4] hover:bg-[#4285F4]/15 hover:border-[#4285F4]/40 font-semibold transition-colors"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Verify on Google Flights</span>
            </a>
          )}

          {globalPaused && (
            <span className="text-xs text-amber-300">
              Scraper is globally paused. Resume the engine above to run a live
              test scrape.
            </span>
          )}
        </div>
      </form>

      {error && (
        <div className="mt-4 text-xs text-rose-200 bg-rose-950/45 border border-rose-700/70 rounded-md px-3 py-2">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-4 p-3.5 rounded-lg bg-gunmetal-canvas border border-gunmetal-border text-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-100">
                Status: {result.status}
              </span>
              {result.price !== null && (
                <span className="text-emerald-300 font-semibold">
                  Lowest: {result.currency} {result.price}
                </span>
              )}
            </div>
            <span className="text-gunmetal-muted">
              {result.itineraries.length} itineraries • {result.meta.durationMs}ms
            </span>
          </div>

          {result.errorMessage && (
            <p className="text-rose-300">{result.errorMessage}</p>
          )}

          {result.itineraries.length > 0 && (
            <div className="max-h-64 overflow-y-auto divide-y divide-gunmetal-border/70 border border-gunmetal-border rounded-lg">
              {result.itineraries.slice(0, 10).map((itin, idx) => (
                <div
                  key={`${itin.airline}-${itin.flightNumber}-${idx}`}
                  className="px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-slate-100">
                      {itin.airline} {itin.flightNumber}
                    </span>{' '}
                    <span className="text-gunmetal-muted">
                      ({itin.origin} → {itin.destination})
                    </span>
                    <div className="text-gunmetal-muted mt-0.5">
                      {itin.departureTime} → {itin.arrivalTime} • {itin.duration} •{' '}
                      {itin.isNonstop
                        ? 'Nonstop'
                        : `${itin.stops} stop${itin.stops > 1 ? 's' : ''}${
                            itin.layoverAirports.length > 0
                              ? ` via ${itin.layoverAirports.join(', ')}`
                              : ''
                          }`}
                    </div>
                  </div>
                  <div className="font-semibold text-emerald-300 shrink-0">
                    {result.currency} {itin.price}
                  </div>
                </div>
              ))}
            </div>
          )}

          {(lastRequestIncludedRaw || result.meta.rawPayload !== null) && (
            <RawPayloadAccordion rawPayload={result.meta.rawPayload} />
          )}
        </div>
      )}

      <ScrapeProgressToast
        state={progressToast}
        onDismiss={() => setProgressToast(null)}
      />
    </section>
  );
}