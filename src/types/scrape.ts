import type { KayakProviderTier, ScraperProvider, ScraperRoutingMode } from './settings';
import type { AnnouncementItem } from './updates';

export type TripType = 'one_way' | 'round_trip';

export type CabinClass = 'economy' | 'premium_economy' | 'business' | 'first';

export type FareTier = 'Basic' | 'Standard';

export type ScrapeStatus = 'Success' | 'SoldOut' | 'RateLimited' | 'Paused' | 'Error' | 'Cancelled';

export interface ScrapeLegInput {
  airline: string;
  bookingAirline?: string | null;
  flightNumber: string;
  origin: string;
  destination: string;
}

export type DepartureFlexDays = 0 | 1 | 2 | 3;

export interface ScrapeRequest {
  origin: string | string[];
  destination: string | string[];
  departureDate: string;
  departureDates?: string[];
  departureFlexDays?: DepartureFlexDays;
  returnDate?: string;
  returnOrigin?: string | string[];
  returnDestination?: string | string[];
  cabinClass: CabinClass;
  fareTier: FareTier;
  currency: string;
  passengers?: number;
  carryOnBags?: number;
  checkedBags?: number;
  provider?: ScraperProvider;
  maxStops?: number;
  includedAirlines?: string[];
  excludedAirlines?: string[];
  airline?: string;
  flightNumber?: string;
  legs?: ScrapeLegInput[];
  returnAirline?: string;
  returnFlightNumber?: string;
  returnLegs?: ScrapeLegInput[];
  includeRaw?: boolean;
}

export interface RouteSegment {
  airline: string;
  flightNumber: string;
  origin: string;
  destination: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
}

export interface ReturnFlightSlice {
  airline: string;
  airlineName: string;
  flightNumber: string;
  origin: string;
  destination: string;
  departureTime: string;
  arrivalTime: string;
  duration: string;
  durationMinutes: number;
  stops: number;
  isNonstop: boolean;
  layoverAirports: string[];
  maxLayoverMinutes?: number | null;
  legs?: RouteSegment[];
  codeshares?: string[];
}

export interface RouteItinerary {
  airline: string;
  airlineName: string;
  flightNumber: string;
  origin: string;
  destination: string;
  price: number;
  totalPrice: number;
  departureTime: string;
  arrivalTime: string;
  duration: string;
  durationMinutes: number;
  stops: number;
  isNonstop: boolean;
  layoverAirports: string[];
  maxLayoverMinutes?: number | null;
  legs?: RouteSegment[];
  returnSlice?: ReturnFlightSlice;
  provider: ScraperProvider;
  bookingProvider?: string;
  bookingProviderTier?: KayakProviderTier;
  codeshares?: string[];
}

export type ScrapeDegradedFilter =
  | 'exclude_basic_economy'
  | 'carry_on_bags'
  | 'checked_bags';

export type ScrapeWarning = 'airline_prices_may_be_missing';

export interface GoogleBaggageCapabilities {
  basicExclusionRequested: boolean;
  basicExclusionActive: boolean;
  bagsChipPresent: boolean;
  carryOnControlAvailable: boolean;
  checkedBagControlAvailable: boolean;
  carryOnApplied: boolean;
  checkedBagApplied: boolean;
  triggeredUiBagUpdate: boolean;
  requiresFailback: boolean;
  failbackReasons: string[];
  degradedFilters: ScrapeDegradedFilter[];
}

export interface ScrapeMeta {
  durationMs: number;
  retryAfter: string | null;
  rawPayload: string | null;
  tripType: TripType;
  provider: ScraperProvider | 'both';
  failbackUsed: boolean;
  failbackReasons: string[];
  degradedFilters: ScrapeDegradedFilter[];
  warnings: ScrapeWarning[];
  jitterMs: number;
  navigationsRun: number;
  passengers: number;
  carryOnBags: number;
  checkedBags: number;
  requestedDates: string[];
  returnDate: string | null;
}

export interface ScrapeResponse {
  status: ScrapeStatus;
  price: number | null;
  totalPrice: number | null;
  currency: string;
  leadingAirline: string | null;
  leadingFlightNumber: string | null;
  itineraries: RouteItinerary[];
  errorMessage: string | null;
  meta: ScrapeMeta;
}

export interface ScrapeExecutionResult {
  httpStatus: number;
  response: ScrapeResponse;
}

export interface ScrapeLogEntry {
  id: number;
  apiKeyId: number | null;
  provider: ScraperProvider;
  route: string;
  flightNumber: string | null;
  departureDate: string;
  returnDate: string | null;
  cabinClass: string;
  fareTier: string;
  passengers: number;
  carryOnBags: number;
  checkedBags: number;
  status: ScrapeStatus;
  statusCode: number;
  itineraryCount: number;
  lowestPrice: number | null;
  currency: string | null;
  errorMessage: string | null;
  durationMs: number;
  /** Pages the search loaded. Null for searches logged before v0.7.12. */
  pageLoads: number | null;
  queriedAt: string;
}

export interface UsageQuotaStats {
  hourlyUsed: number;
  hourlyLimit: number;
  dailyUsed: number;
  dailyLimit: number;
}

export interface DualEngineUsageStats {
  google: UsageQuotaStats;
  kayak: UsageQuotaStats;
}

export interface EnginePacingTelemetry {
  minJitterMs: number;
  maxJitterMs: number;
  settleDelayMs: number;
}

export interface EngineHealthTelemetry {
  state: 'ready' | 'rate_limited' | 'cooldown' | 'paused';
  circuitBreakerActive: boolean;
  rateLimited: boolean;
  consecutiveErrors: number;
  degraded: boolean;
  statusReason: string | null;
  retryAfter: string | null;
  usage: UsageQuotaStats;
}

export interface HealthResponse {
  status: 'ok' | 'rate_limited' | 'cooldown' | 'paused';
  state: 'ready' | 'rate_limited' | 'cooldown' | 'paused';
  version: string;
  apiVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  announcements: AnnouncementItem[];
  paused: boolean;
  statusReason: string | null;
  retryAfter: string | null;
  queueDepth: number;
  routingMode: ScraperRoutingMode;
  googleFailbackToKayak: boolean;
  pacing: {
    google: EnginePacingTelemetry;
    kayak: EnginePacingTelemetry;
  };
  engines: {
    google: EngineHealthTelemetry;
    kayak: EngineHealthTelemetry;
  };
}