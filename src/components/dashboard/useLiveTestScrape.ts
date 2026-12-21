'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { buildGoogleFlightsUrl } from '@/scraper/google/googleUrlBuilder';
import { addDaysToIsoDate, buildKayakUrl, diffCalendarDays } from '@/scraper/kayak/kayakUrlBuilder';
import type { CabinClass, FareTier, RouteItinerary, ScrapeLogEntry, ScrapeRequest, ScrapeResponse, ScraperProvider, TripType } from '@/types';
import { hasDifferentReturnAirports, resolveReturnAirports } from '@/utils/tripAirports';
import { applyLiveScrapeEvent, formatTravelDates, INITIAL_LIVE_PROGRESS, liveProgressContext } from './liveScrapeProgress';
import { readScrapeStream } from './readScrapeStream';
import type { ScrapeProgressState } from './ScrapeProgressToast';

const IATA_CODE_REGEX = /^[A-Z]{3}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export type TestProviderOption = 'auto' | ScraperProvider;

export type DateFlexibilityOption =
  | 'exact'
  | 'pm1'
  | 'pm2'
  | 'pm3'
  | 'before1'
  | 'before2'
  | 'before3'
  | 'after1'
  | 'after2'
  | 'after3';

export function expandDepartureDatesByFlexibility(
  anchorDate: string,
  flexibility: DateFlexibilityOption,
  tripType: TripType = 'one_way'
): string[] {
  const cleanAnchor = anchorDate.trim();
  if (!ISO_DATE_REGEX.test(cleanAnchor)) {
    return [];
  }
  if (tripType === 'round_trip' || flexibility === 'exact') {
    return [cleanAnchor];
  }

  let minOffset = 0;
  let maxOffset = 0;
  switch (flexibility) {
    case 'pm1':
      minOffset = -1;
      maxOffset = 1;
      break;
    case 'pm2':
      minOffset = -2;
      maxOffset = 2;
      break;
    case 'pm3':
      minOffset = -3;
      maxOffset = 3;
      break;
    case 'after1':
      minOffset = 0;
      maxOffset = 1;
      break;
    case 'after2':
      minOffset = 0;
      maxOffset = 2;
      break;
    case 'before1':
      minOffset = -1;
      maxOffset = 0;
      break;
    case 'before2':
      minOffset = -2;
      maxOffset = 0;
      break;
    case 'before3':
      minOffset = -3;
      maxOffset = 0;
      break;
    case 'after3':
      minOffset = 0;
      maxOffset = 3;
      break;
  }

  const out: string[] = [];
  for (let offset = minOffset; offset <= maxOffset; offset++) {
    out.push(addDaysToIsoDate(cleanAnchor, offset));
  }
  return out;
}

export function defaultFutureDate(daysAhead = 30): string {
  const future = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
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

function toAirportValue(codes: string[]): string | string[] {
  return codes.length === 1 ? codes[0] : codes;
}

function getAirportListError(label: string, raw: string, example: string): string | null {
  const { codes, invalid } = parseAirportList(raw);
  if (codes.length === 0 || invalid.length > 0) {
    return `${label} must be 1–8 comma-separated 3-letter IATA codes (e.g. ${example}).`;
  }
  if (codes.length > 8) {
    return `${label} supports at most 8 unique IATA airport codes.`;
  }
  return null;
}

/** Optional return airports for a round-trip request; blank fields are left out. */
export function buildReturnAirportFields(
  returnOrigin: string,
  returnDestination: string
): Pick<ScrapeRequest, 'returnOrigin' | 'returnDestination'> {
  const from = parseAirportList(returnOrigin).codes;
  const to = parseAirportList(returnDestination).codes;
  return {
    ...(from.length > 0 ? { returnOrigin: toAirportValue(from) } : {}),
    ...(to.length > 0 ? { returnDestination: toAirportValue(to) } : {}),
  };
}

export function normalizeDepartureDates(dates: string[]): string[] {
  const valid = dates
    .map((d) => d.trim())
    .filter((d) => ISO_DATE_REGEX.test(d));
  return Array.from(new Set(valid)).sort().slice(0, 7);
}

function cleanFlightField(raw: string | undefined): string | undefined {
  return (raw ?? '').trim().toUpperCase().replace(/\s+/g, '') || undefined;
}

export function buildVerificationUrls(params: {
  origin: string;
  destination: string;
  tripType?: TripType;
  departureDates: string[];
  returnDate?: string;
  returnOrigin?: string;
  returnDestination?: string;
  airline?: string;
  flightNumber?: string;
  returnAirline?: string;
  returnFlightNumber?: string;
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
  const isRoundTrip = params.tripType === 'round_trip';
  const dates = normalizeDepartureDates(params.departureDates);
  const cleanReturn = (params.returnDate ?? '').trim();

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

  if (isRoundTrip) {
    if (dates.length !== 1 || !ISO_DATE_REGEX.test(cleanReturn)) {
      return { googleFlightsUrl: null, kayakUrl: null };
    }
    if (cleanReturn < dates[0]) {
      return { googleFlightsUrl: null, kayakUrl: null };
    }
    const hasInvalidReturnAirports = [params.returnOrigin, params.returnDestination].some(
      (raw) => raw?.trim() && getAirportListError('', raw, '') !== null
    );
    if (hasInvalidReturnAirports) {
      return { googleFlightsUrl: null, kayakUrl: null };
    }
  } else if (
    dates.length > 1 &&
    diffCalendarDays(dates[0], dates[dates.length - 1]) > 6
  ) {
    return { googleFlightsUrl: null, kayakUrl: null };
  }

  const req: ScrapeRequest = {
    origin: parsedOrigin.codes.length === 1 ? parsedOrigin.codes[0] : parsedOrigin.codes,
    destination: parsedDest.codes.length === 1 ? parsedDest.codes[0] : parsedDest.codes,
    departureDate: dates[0],
    departureDates: dates,
    ...(isRoundTrip
      ? {
          returnDate: cleanReturn,
          ...buildReturnAirportFields(params.returnOrigin ?? '', params.returnDestination ?? ''),
          airline: cleanFlightField(params.airline),
          flightNumber: cleanFlightField(params.flightNumber),
          returnAirline: cleanFlightField(params.returnAirline),
          returnFlightNumber: cleanFlightField(params.returnFlightNumber),
        }
      : {}),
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

export interface LiveTestScrapePreset {
  tripType: TripType;
  origin: string;
  destination: string;
  departureDate: string;
  dateFlexibility: DateFlexibilityOption;
  returnDate: string;
  returnOrigin: string;
  returnDestination: string;
  cabinClass: CabinClass;
  fareTier: FareTier;
  currency: string;
  provider: TestProviderOption;
  passengers: number;
  carryOnBags: number;
  checkedBags: number;
  airline: string;
  flightNumber: string;
  returnAirline: string;
  returnFlightNumber: string;
}

const VALID_CABIN_CLASSES = new Set<CabinClass>([
  'economy',
  'premium_economy',
  'business',
  'first',
]);

function inferDateAndFlexibility(
  rawDepartureDate: string,
  tripType: TripType
): { departureDate: string; dateFlexibility: DateFlexibilityOption } {
  const dates = normalizeDepartureDates(rawDepartureDate.split(','));
  if (dates.length === 0) {
    return { departureDate: defaultFutureDate(30), dateFlexibility: 'exact' };
  }
  if (tripType === 'round_trip' || dates.length === 1) {
    return { departureDate: dates[0], dateFlexibility: 'exact' };
  }

  const span = diffCalendarDays(dates[0], dates[dates.length - 1]);
  if (dates.length === 3 && span === 2) {
    return { departureDate: dates[1], dateFlexibility: 'pm1' };
  }
  if (dates.length === 5 && span === 4) {
    return { departureDate: dates[2], dateFlexibility: 'pm2' };
  }
  if (dates.length === 7 && span === 6) {
    return { departureDate: dates[3], dateFlexibility: 'pm3' };
  }
  if (dates.length === 2 && span === 1) {
    return { departureDate: dates[0], dateFlexibility: 'after1' };
  }
  if (dates.length === 4 && span === 3) {
    return { departureDate: dates[0], dateFlexibility: 'after3' };
  }
  return { departureDate: dates[0], dateFlexibility: 'exact' };
}

function splitCarrierOrFlightToken(raw: string | undefined): {
  airline: string;
  flightNumber: string;
} {
  const cleaned = (raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/\//g, ',');
  if (!cleaned) return { airline: '', flightNumber: '' };
  if (/^[A-Z0-9]{2}$/.test(cleaned)) {
    return { airline: cleaned, flightNumber: '' };
  }
  return { airline: '', flightNumber: cleaned };
}

export function parseScrapeLogToFormPreset(
  log: ScrapeLogEntry
): LiveTestScrapePreset {
  // Trips with different return airports are logged as "LHR -> FLR / FLR -> LCY"
  const [outboundRoute, returnRoute] = log.route.split(/\s+\/\s+/);
  const routeParts = outboundRoute.split(/\s*(?:<->|->|↔|→)\s*/);
  const returnParts = (returnRoute ?? '').split(/\s*(?:->|→)\s*/);
  const origin = (routeParts[0] ?? 'DCA').trim().toUpperCase();
  const destination = (routeParts[1] ?? 'LAX').trim().toUpperCase();
  const loggedReturnOrigin = (returnParts[0] ?? '').trim().toUpperCase();
  const loggedReturnDestination = (returnParts[1] ?? '').trim().toUpperCase();
  const tripType: TripType = log.returnDate ? 'round_trip' : 'one_way';

  const { departureDate, dateFlexibility } = inferDateAndFlexibility(
    log.departureDate,
    tripType
  );
  const returnDate =
    log.returnDate && ISO_DATE_REGEX.test(log.returnDate.trim())
      ? log.returnDate.trim()
      : addDaysToIsoDate(departureDate, 7);

  const cabinClass: CabinClass = VALID_CABIN_CLASSES.has(
    log.cabinClass as CabinClass
  )
    ? (log.cabinClass as CabinClass)
    : 'economy';
  const fareTier: FareTier = log.fareTier === 'Basic' ? 'Basic' : 'Standard';
  const currency = (log.currency || 'USD').trim().toUpperCase();
  const provider: TestProviderOption =
    log.provider === 'google' || log.provider === 'kayak'
      ? log.provider
      : 'auto';

  const passengers = Math.max(1, Math.min(9, Math.round(log.passengers)));
  const carryOnBags = Math.max(0, Math.min(1, Math.round(log.carryOnBags)));
  const checkedBags = Math.max(0, Math.min(2, Math.round(log.checkedBags)));

  const flightParts = (log.flightNumber ?? '').split(/\s*(?:<->|↔)\s*/);
  const outboundFlight = splitCarrierOrFlightToken(flightParts[0]);
  const returnFlight =
    tripType === 'round_trip'
      ? splitCarrierOrFlightToken(flightParts[1])
      : { airline: '', flightNumber: '' };

  return {
    tripType,
    origin,
    destination,
    departureDate,
    dateFlexibility,
    returnDate,
    returnOrigin: loggedReturnOrigin === destination ? '' : loggedReturnOrigin,
    returnDestination: loggedReturnDestination === origin ? '' : loggedReturnDestination,
    cabinClass,
    fareTier,
    currency,
    provider,
    passengers,
    carryOnBags,
    checkedBags,
    airline: outboundFlight.airline,
    flightNumber: outboundFlight.flightNumber,
    returnAirline: returnFlight.airline,
    returnFlightNumber: returnFlight.flightNumber,
  };
}

export function useLiveTestScrape(
  onScrapeCompleted: () => Promise<void>,
  preset?: { id: number; data: LiveTestScrapePreset } | null
) {
  const [tripType, setTripTypeState] = useState<TripType>('one_way');
  const [origin, setOrigin] = useState('DCA');
  const [destination, setDestination] = useState('LAX');
  const [departureDate, setDepartureDate] = useState<string>(() =>
    defaultFutureDate(30)
  );
  const [dateFlexibility, setDateFlexibility] =
    useState<DateFlexibilityOption>('exact');
  const [returnDate, setReturnDate] = useState<string>(() =>
    defaultFutureDate(37)
  );
  const [returnOrigin, setReturnOrigin] = useState('');
  const [returnDestination, setReturnDestination] = useState('');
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
  const [returnAirline, setReturnAirline] = useState('');
  const [returnFlightNumber, setReturnFlightNumber] = useState('');
  const [includeRaw, setIncludeRaw] = useState(false);
  const [lastRequestIncludedRaw, setLastRequestIncludedRaw] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ScrapeResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progressToast, setProgressToast] = useState<ScrapeProgressState | null>(null);
  const [activeScrapeId, setActiveScrapeId] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [partialItineraries, setPartialItineraries] = useState<RouteItinerary[]>([]);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!preset) return;
    const { data } = preset;
    setTripTypeState(data.tripType);
    setOrigin(data.origin);
    setDestination(data.destination);
    setDepartureDate(data.departureDate);
    setDateFlexibility(data.dateFlexibility);
    setReturnDate(data.returnDate);
    setReturnOrigin(data.returnOrigin);
    setReturnDestination(data.returnDestination);
    setCabinClass(data.cabinClass);
    setFareTier(data.fareTier);
    setCurrency(data.currency);
    setProvider(data.provider);
    setPassengers(data.passengers);
    setCarryOnBags(data.carryOnBags);
    setCheckedBags(data.checkedBags);
    setMaxStops('');
    setAirline(data.airline);
    setFlightNumber(data.flightNumber);
    setReturnAirline(data.returnAirline);
    setReturnFlightNumber(data.returnFlightNumber);
    setError(null);
    setResult(null);
  }, [preset]);

  const scheduleToastClear = (ms: number) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setProgressToast(null);
    }, ms);
  };

  const setTripType = (next: TripType) => {
    setTripTypeState(next);
  };

  const resolvedDepartureDates = useMemo(
    () =>
      expandDepartureDatesByFlexibility(
        departureDate,
        dateFlexibility,
        tripType
      ),
    [departureDate, dateFlexibility, tripType]
  );

  const { googleFlightsUrl, kayakUrl } = useMemo(
    () =>
      buildVerificationUrls({
        origin,
        destination,
        tripType,
        departureDates: resolvedDepartureDates,
        returnDate,
        returnOrigin,
        returnDestination,
        airline,
        flightNumber,
        returnAirline,
        returnFlightNumber,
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
      tripType,
      resolvedDepartureDates,
      returnDate,
      returnOrigin,
      returnDestination,
      airline,
      flightNumber,
      returnAirline,
      returnFlightNumber,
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
    const normalizedDates = normalizeDepartureDates(resolvedDepartureDates);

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
    if (normalizedDates.length === 0) {
      setError('Please select a valid YYYY-MM-DD departure date.');
      return;
    }

    const cleanReturnDate = returnDate.trim();
    if (tripType === 'round_trip') {
      if (!ISO_DATE_REGEX.test(cleanReturnDate)) {
        setError('Please select a valid YYYY-MM-DD return date.');
        return;
      }
      const latestDep = normalizedDates[normalizedDates.length - 1];
      if (cleanReturnDate < latestDep) {
        setError(
          `Return date (${cleanReturnDate}) must be on or after departure date (${latestDep}).`
        );
        return;
      }
      const returnAirportError =
        (returnOrigin.trim() && getAirportListError('Return From', returnOrigin, 'FLR')) ||
        (returnDestination.trim() && getAirportListError('Return To', returnDestination, 'LCY'));
      if (returnAirportError) {
        setError(returnAirportError);
        return;
      }
    }

    const arrow = tripType === 'round_trip' ? '↔' : '→';
    const returnAirports =
      tripType === 'round_trip'
        ? buildReturnAirportFields(returnOrigin, returnDestination)
        : {};
    const trip = {
      origin: toAirportValue(parsedOrigin.codes),
      destination: toAirportValue(parsedDest.codes),
      ...(tripType === 'round_trip' ? { returnDate: cleanReturnDate } : {}),
      ...returnAirports,
    };
    const resolvedReturn = resolveReturnAirports(trip);
    const routeLabel = hasDifferentReturnAirports(trip)
      ? `${parsedOrigin.codes.join(',')} → ${parsedDest.codes.join(',')} / ${[resolvedReturn.returnOrigin].flat().join(',')} → ${[resolvedReturn.returnDestination].flat().join(',')}`
      : `${parsedOrigin.codes.join(',')} ${arrow} ${parsedDest.codes.join(',')}`;
    const payload: Record<string, unknown> = {
      origin: parsedOrigin.codes.length === 1 ? parsedOrigin.codes[0] : parsedOrigin.codes,
      destination: parsedDest.codes.length === 1 ? parsedDest.codes[0] : parsedDest.codes,
      departureDate: normalizedDates[0],
      ...(normalizedDates.length > 1 ? { departureDates: normalizedDates } : {}),
      ...(tripType === 'round_trip' ? { returnDate: cleanReturnDate } : {}),
      ...returnAirports,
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
    if (tripType === 'round_trip') {
      const cleanRetCarrier = returnAirline.trim().toUpperCase();
      if (cleanRetCarrier) {
        payload.returnAirline = cleanRetCarrier;
      }
      const cleanRetFlight = returnFlightNumber
        .trim()
        .toUpperCase()
        .replace(/\s+/g, '');
      if (cleanRetFlight) {
        payload.returnFlightNumber = cleanRetFlight;
      }
    }

    const tripDates =
      tripType === 'round_trip'
        ? `${formatTravelDates(normalizedDates)} ↔ ${formatTravelDates([cleanReturnDate])}`
        : formatTravelDates(normalizedDates);
    const tripSummary = `${tripDates} · ${passengers} ${passengers === 1 ? 'adult' : 'adults'} · ${cabinClass} (${fareTier})`;

    setRunning(true);
    setError(null);
    setResult(null);
    setPartialItineraries([]);
    setCancelling(false);
    setActiveScrapeId(null);
    setLastRequestIncludedRaw(includeRaw);
    setProgressToast({
      phase: 'running',
      title: `Scraping ${routeLabel}`,
      detail: 'Waiting in the queue...',
      context: tripSummary,
    });

    try {
      const res = await fetch('/api/admin/test-scrape', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/x-ndjson',
        },
        body: JSON.stringify(payload),
      });

      let data: Partial<ScrapeResponse> & { error?: string } = {};
      let partial: RouteItinerary[] = [];
      const isStream = (res.headers.get('content-type') ?? '').includes(
        'application/x-ndjson'
      );
      if (res.ok && res.body && isStream) {
        let progress = INITIAL_LIVE_PROGRESS;
        let streamError: string | null = null;
        let finalResponse: ScrapeResponse | null = null;
        await readScrapeStream(res.body, (event) => {
          if (event.type === 'accepted') {
            setActiveScrapeId(event.scrapeId);
            return;
          }
          if (event.type === 'result') {
            finalResponse = event.response;
            return;
          }
          if (event.type === 'error') {
            streamError = event.message;
            return;
          }
          const next = applyLiveScrapeEvent(progress, event);
          if (next === progress) return;
          progress = next;
          setPartialItineraries(next.partialItineraries);
          setProgressToast((current) =>
            current?.phase === 'running'
              ? {
                  ...current,
                  // Once cancelling, the line keeps saying so until the search stops
                  detail: current.cancelling ? current.detail : next.detail,
                  context: liveProgressContext(next) ?? current.context,
                  progress: next.segment ?? undefined,
                }
              : current
          );
        });
        partial = progress.partialItineraries;
        data = finalResponse ?? {
          error: streamError ?? 'The search ended without a result.',
        };
      } else {
        data = await res.json();
      }
      setActiveScrapeId(null);

      if (!data.status) {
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
      const partialNote =
        scrapeResult.itineraries.length === 0 && partial.length > 0
          ? ` Showing ${partial.length} ${partial.length === 1 ? 'itinerary' : 'itineraries'} from the steps that finished.`
          : '';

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
      } else if (scrapeResult.status === 'Cancelled') {
        setProgressToast({
          phase: 'warning',
          title: `Search cancelled (${routeLabel})`,
          detail: `${scrapeResult.errorMessage ?? 'Search cancelled.'}${partialNote}`,
        });
        scheduleToastClear(6000);
      } else {
        setProgressToast({
          phase: 'error',
          title: `Scrape ${scrapeResult.status} (${routeLabel})`,
          detail: `${scrapeResult.errorMessage || `Completed in ${scrapeResult.meta.durationMs}ms.`}${partialNote}`,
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
      setCancelling(false);
      setActiveScrapeId(null);
    }
  }

  async function handleCancelTest() {
    if (!activeScrapeId || cancelling) return;
    setCancelling(true);
    setProgressToast((current) =>
      current?.phase === 'running'
        ? {
            ...current,
            cancelling: true,
            title: current.title.replace(/^Scraping/, 'Cancelling'),
            detail: 'Stopping after the current page finishes...',
          }
        : current
    );
    try {
      // The stream's result line confirms the cancellation
      await fetch(
        `/api/admin/test-scrape/${encodeURIComponent(activeScrapeId)}/cancel`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
        }
      );
    } catch {
      // If the request fails, the search finishes normally and reports its result
    }
  }

  return {
    tripType,
    setTripType,
    origin,
    setOrigin,
    destination,
    setDestination,
    departureDate,
    setDepartureDate,
    dateFlexibility,
    setDateFlexibility,
    resolvedDepartureDates,
    returnDate,
    setReturnDate,
    returnOrigin,
    setReturnOrigin,
    returnDestination,
    setReturnDestination,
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
    returnAirline,
    setReturnAirline,
    returnFlightNumber,
    setReturnFlightNumber,
    includeRaw,
    setIncludeRaw,
    lastRequestIncludedRaw,
    running,
    canCancel: running && activeScrapeId !== null,
    cancelling,
    handleCancelTest,
    partialItineraries,
    result,
    error,
    progressToast,
    setProgressToast,
    googleFlightsUrl,
    kayakUrl,
    handleRunTest,
  };
}