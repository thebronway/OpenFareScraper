export type CabinClass = 'economy' | 'premium_economy' | 'business' | 'first';

export type FareTier = 'Basic' | 'Standard';

export type ScrapeStatus = 'Success' | 'SoldOut' | 'RateLimited' | 'Paused' | 'Error';
export interface ScrapeLegInput {
  airline: string;
  bookingAirline?: string | null;
  flightNumber: string;
  origin: string;
  destination: string;
}

export interface ScrapeRequest {
  origin: string | string[];
  destination: string | string[];
  departureDate: string;
  cabinClass: CabinClass;
  fareTier: FareTier;
  currency: string;
  maxStops?: number;
  includedAirlines?: string[];
  excludedAirlines?: string[];
  airline?: string;
  flightNumber?: string;
  legs?: ScrapeLegInput[];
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

export interface RouteItinerary {
  airline: string;
  airlineName: string;
  flightNumber: string;
  origin: string;
  destination: string;
  price: number;
  departureTime: string;
  arrivalTime: string;
  duration: string;
  durationMinutes: number;
  stops: number;
  isNonstop: boolean;
  layoverAirports: string[];
  maxLayoverMinutes?: number | null;
  legs?: RouteSegment[];
}

export interface ScrapeMeta {
  durationMs: number;
  retryAfter: string | null;
  rawPayload: string | null;
}

export interface ScrapeResponse {
  status: ScrapeStatus;
  price: number | null;
  currency: string;
  leadingAirline: string | null;
  leadingFlightNumber: string | null;
  itineraries: RouteItinerary[];
  errorMessage: string | null;
  meta: ScrapeMeta;
}

export interface ScraperSettings {
  id: number;
  adminUsername: string;
  adminPasswordHash: string | null;
  sessionSecret: string;
  sessionTtlDays: number;
  minJitterMs: number;
  maxJitterMs: number;
  settleDelayMs: number;
  maxRequestsPerHour: number;
  maxRequestsPerDay: number;
  cooldownMinutes: number;
  browserRecycleScrapes: number;
  circuitBreakerUntil: string | null;
  circuitBreakerReason: string | null;
  globalPaused: number;
  globalPausedAt: string | null;
  proxyUrl: string | null;
  updateCheckEnabled: number;
  lastUpdateCheckAt: string | null;
  latestVersion: string | null;
  cachedAnnouncements: string | null;
  dismissedUpdateVersion: string | null;
  dismissedUpdateUntil: string | null;
  dismissedAnnouncementIds: string | null;
  updatedAt: string;
}

export interface PublicScraperSettings {
  adminUsername: string;
  hasAdminPassword: boolean;
  sessionTtlDays: number;
  minJitterMs: number;
  maxJitterMs: number;
  settleDelayMs: number;
  maxRequestsPerHour: number;
  maxRequestsPerDay: number;
  cooldownMinutes: number;
  browserRecycleScrapes: number;
  circuitBreakerActive: boolean;
  circuitBreakerUntil: string | null;
  circuitBreakerReason: string | null;
  globalPaused: boolean;
  globalPausedAt: string | null;
  hasProxy: boolean;
  maskedProxyUrl: string | null;
  updateCheckEnabled: boolean;
  lastUpdateCheckAt: string | null;
  latestVersion: string | null;
  updatedAt: string;
}

export interface AnnouncementItem {
  id: string;
  active: boolean;
  severity: 'info' | 'warning';
  title: string;
  message: string;
  linkUrl?: string | null;
  linkText?: string | null;
  maxVersion?: string | null;
  expiresAt?: string | null;
}

export interface UpdateBannerStatus {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  showUpdateBanner: boolean;
  updateCheckEnabled: boolean;
  lastCheckedAt: string | null;
  announcements: AnnouncementItem[];
}

export interface AdminSessionRecord {
  id: number;
  username: string;
  deviceLabel: string;
  ipAddress: string;
  userAgent: string | null;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface AdminPasskeyRecord {
  id: number;
  credentialId: string;
  name: string;
  deviceType: string;
  backedUp: boolean;
  transports: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

export interface ApiKeyUsageStats {
  last1h: number;
  last24h: number;
  total: number;
}

export interface ApiKeyRecord {
  id: number;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  usage: ApiKeyUsageStats;
}

export interface OverallApiKeyUsage {
  last1h: number;
  last24h: number;
  total: number;
  activeKeys: number;
  revokedKeys: number;
}

export interface CreatedApiKeyResponse {
  record: ApiKeyRecord;
  rawKey: string;
}

export interface ScrapeLogEntry {
  id: number;
  apiKeyId: number | null;
  route: string;
  flightNumber: string | null;
  departureDate: string;
  cabinClass: string;
  fareTier: string;
  status: ScrapeStatus;
  statusCode: number;
  itineraryCount: number;
  lowestPrice: number | null;
  currency: string | null;
  errorMessage: string | null;
  durationMs: number;
  queriedAt: string;
}

export interface UsageQuotaStats {
  hourlyUsed: number;
  hourlyLimit: number;
  dailyUsed: number;
  dailyLimit: number;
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
  circuitBreakerActive: boolean;
  rateLimited: boolean;
  statusReason: string | null;
  retryAfter: string | null;
  queueDepth: number;
  usage: UsageQuotaStats;
}