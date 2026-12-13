'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { buildKayakUrl } from '@/scraper/kayak/kayakUrlBuilder';
import { buildGoogleFlightsUrl } from '@/scraper/urlBuilder';
import type { CabinClass, FareTier, ScrapeRequest, ScrapeResponse, ScraperProvider } from '@/types';
import type { ScrapeProgressState } from './ScrapeProgressToast';

const IATA_CODE_REGEX = /^[A-Z]{3}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export type TestProviderOption = 'auto' | ScraperProvider;

export function defaultFutureDate(): string {
  const future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  return future.toISOString().slice(0, 10);
}

export function parseAirportList(raw: string): {
  codes: string[];
  invalid: string[];
} {
  const tokens = raw
    .split(',')
    .map((part) => part.trim().toUpperCase())
    .filter(Boolean);
  const unique = Array.from(new Set(tokens));
  const invalid = unique.filter((code) => !IATA_CODE_REGEX.test(code));
  return { codes: unique, invalid };
}

export function normalizeDepartureDates(dates: string[]): string[] {
  const valid = dates
    .map((d) => d.trim())
    .filter((d) => ISO_DATE_REGEX.test(d));
  return Array.from(new Set(valid)).sort().slice(0, 7);
}

export function buildVerificationUrls(params: {
  origin: string;
  destination: string;
  departureDates: string[];
  cabinClass: CabinClass;
  fareTier: FareTier;
  currency: string;
  passengers: number;
  carryOnBags: number;
  checkedBags: number;
  maxStops: string;
}): { googleFlightsUrl: string | null; kayakUrl: string | null } {
  const parsedOrigin = parseAirportList(params.origin);
  const parsedDest = parseAirportList(params.destination);
  const dates = normalizeDepartureDates(params.departureDates);

  if (
    parsedOrigin.codes.length === 0 ||
    parsedOrigin.codes.length > 8 ||
    parsedOrigin.invalid.length > 0 ||
    parsedDest.codes.length === 0 ||
    parsedDest.codes.length > 8 ||
    parsedDest.invalid.length > 0 ||
    dates.length === 0
  ) {
    return { googleFlightsUrl: null, kayakUrl: null };
  }

  const req: ScrapeRequest = {
    origin: parsedOrigin.codes.length === 1 ? parsedOrigin.codes[0] : parsedOrigin.codes,
    destination: parsedDest.codes.length === 1 ? parsedDest.codes[0] : parsedDest.codes,
    departureDate: dates[0],
    departureDates: dates,
    cabinClass: params.cabinClass,
    fareTier: params.fareTier,
    currency: params.currency.trim().toUpperCase() || 'USD',
    passengers: params.passengers,
    carryOnBags: params.carryOnBags,
    checkedBags: params.checkedBags,
    ...(params.maxStops !== '' ? { maxStops: Number(params.maxStops) } : {}),
  };

  return {
    googleFlightsUrl: buildGoogleFlightsUrl(req),
    kayakUrl: buildKayakUrl(req),
  };
}

export function useLiveTestScrape(onScrapeCompleted: () => Promise<void>) {
  const [origin, setOrigin] = useState('DCA');
  const [destination, setDestination] = useState('LAX');
  const [departureDates, setDepartureDates] = useState<string[]>(() => [
    defaultFutureDate(),
  ]);
  const [cabinClass, setCabinClass] = useState<CabinClass>('economy');
  const [fareTier, setFareTier] = useState<FareTier>('Standard');
  const [currency, setCurrency] = useState('USD');
  const [provider, setProvider] = useState<TestProviderOption>('auto');
  const [passengers, setPassengers] = useState(1);
  const [carryOnBags, setCarryOnBags] = useState(0);
  const [checkedBags, setCheckedBags] = useState(0);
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

  const handleDateChange = (index: number, nextDate: string) => {
    setDepartureDates((prev) =>
      prev.map((d, i) => (i === index ? nextDate : d))
    );
  };

  const handleAddDate = () => {
    setDepartureDates((prev) => {
      if (prev.length >= 7) return prev;
      const seedDate = prev[prev.length - 1] || defaultFutureDate();
      return [...prev, seedDate];
    });
  };

  const handleRemoveDate = (index: number) => {
    setDepartureDates((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, i) => i !== index);
    });
  };

  const { googleFlightsUrl, kayakUrl } = useMemo(
    () =>
      buildVerificationUrls({
        origin,
        destination,
        departureDates,
        cabinClass,
        fareTier,
        currency,
        passengers,
        carryOnBags,
        checkedBags,
        maxStops,
      }),
    [
      origin,
      destination,
      departureDates,
      cabinClass,
      fareTier,
      currency,
      passengers,
      carryOnBags,
      checkedBags,
      maxStops,
    ]
  );

  async function handleRunTest(e: React.FormEvent) {
    e.preventDefault();
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }

    const parsedOrigin = parseAirportList(origin);
    const parsedDest = parseAirportList(destination);
    const normalizedDates = normalizeDepartureDates(departureDates);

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
    if (normalizedDates.length === 0 || normalizedDates.length > 7) {
      setError('Please select between 1 and 7 valid departure dates.');
      return;
    }

    const routeLabel = `${parsedOrigin.codes.join(',')} → ${parsedDest.codes.join(',')}`;
    const payload: Record<string, unknown> = {
      origin: parsedOrigin.codes.length === 1 ? parsedOrigin.codes[0] : parsedOrigin.codes,
      destination: parsedDest.codes.length === 1 ? parsedDest.codes[0] : parsedDest.codes,
      departureDate: normalizedDates[0],
      ...(normalizedDates.length > 1 ? { departureDates: normalizedDates } : {}),
      cabinClass,
      fareTier,
      currency: currency.trim().toUpperCase() || 'USD',
      passengers,
      carryOnBags,
      checkedBags,
      includeRaw,
    };

    if (provider !== 'auto') {
      payload.provider = provider;
    }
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

    const dateDesc =
      normalizedDates.length > 1
        ? `${normalizedDates.length} dates (${normalizedDates[0]}..${normalizedDates[normalizedDates.length - 1]})`
        : normalizedDates[0];

    setRunning(true);
    setError(null);
    setResult(null);
    setLastRequestIncludedRaw(includeRaw);
    setProgressToast({
      phase: 'running',
      title: `Scraping ${routeLabel}`,
      detail: `Queued in FIFO worker (${dateDesc} · ${passengers}p · ${cabinClass} · ${fareTier})...`,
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
        const engineTag = scrapeResult.meta.provider
          ? ` via ${scrapeResult.meta.provider.toUpperCase()}`
          : '';
        setProgressToast({
          phase: 'success',
          title: `Scrape complete (${routeLabel}${engineTag})`,
          detail: `${scrapeResult.itineraries.length} itineraries · Lowest ${scrapeResult.currency} ${scrapeResult.price}/pp · ${scrapeResult.meta.durationMs}ms`,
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

  return {
    origin,
    setOrigin,
    destination,
    setDestination,
    departureDates,
    handleDateChange,
    handleAddDate,
    handleRemoveDate,
    cabinClass,
    setCabinClass,
    fareTier,
    setFareTier,
    currency,
    setCurrency,
    provider,
    setProvider,
    passengers,
    setPassengers,
    carryOnBags,
    setCarryOnBags,
    checkedBags,
    setCheckedBags,
    maxStops,
    setMaxStops,
    airline,
    setAirline,
    flightNumber,
    setFlightNumber,
    includeRaw,
    setIncludeRaw,
    lastRequestIncludedRaw,
    running,
    result,
    error,
    progressToast,
    setProgressToast,
    googleFlightsUrl,
    kayakUrl,
    handleRunTest,
  };
}