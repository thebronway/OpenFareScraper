export type TimeFormat = '12h' | '24h';

export type ScraperRoutingMode =
  | 'us_ca_google_else_kayak'
  | 'google_only'
  | 'kayak_only'
  | 'both';

export type ScraperProvider = 'google' | 'kayak';

export type KayakProviderTier = 'airlines' | 'major_otas' | 'other_otas';

export interface ScraperSettings {
  id: number;
  googleMinJitterMs: number;
  googleMaxJitterMs: number;
  googleSettleDelayMs: number;
  googleMaxRequestsPerHour: number;
  googleMaxRequestsPerDay: number;
  googleCooldownMinutes: number;
  browserRecycleScrapes: number;
  googleCircuitBreakerUntil: string | null;
  googleCircuitBreakerReason: string | null;
  scraperRoutingMode: ScraperRoutingMode;
  googleFailbackToKayak: boolean;
  kayakAllowMajorOtas: boolean;
  kayakAllowOtherOtas: boolean;
  kayakMinJitterMs: number;
  kayakMaxJitterMs: number;
  kayakSettleDelayMs: number;
  kayakMaxRequestsPerHour: number;
  kayakMaxRequestsPerDay: number;
  kayakCooldownMinutes: number;
  kayakCircuitBreakerActive: boolean;
  kayakCircuitBreakerUntil: string | null;
  kayakCircuitBreakerReason: string | null;
  globalPaused: number;
  globalPausedAt: string | null;
  proxyUrl: string | null;
  githubSyncEnabled: number;
  onboardingCompleted: number;
  timeFormat: TimeFormat;
  updatedAt: string;
}

export interface PublicScraperSettings {
  adminUsername: string;
  hasAdminPassword: boolean;
  sessionTtlDays: number;
  googleMinJitterMs: number;
  googleMaxJitterMs: number;
  googleSettleDelayMs: number;
  googleMaxRequestsPerHour: number;
  googleMaxRequestsPerDay: number;
  googleCooldownMinutes: number;
  browserRecycleScrapes: number;
  googleCircuitBreakerActive: boolean;
  googleCircuitBreakerUntil: string | null;
  googleCircuitBreakerReason: string | null;
  scraperRoutingMode?: ScraperRoutingMode;
  googleFailbackToKayak?: boolean;
  kayakAllowMajorOtas?: boolean;
  kayakAllowOtherOtas?: boolean;
  kayakMinJitterMs?: number;
  kayakMaxJitterMs?: number;
  kayakSettleDelayMs?: number;
  kayakMaxRequestsPerHour?: number;
  kayakMaxRequestsPerDay?: number;
  kayakCooldownMinutes?: number;
  kayakCircuitBreakerActive?: boolean;
  kayakCircuitBreakerUntil?: string | null;
  kayakCircuitBreakerReason?: string | null;
  globalPaused: boolean;
  globalPausedAt: string | null;
  hasProxy: boolean;
  maskedProxyUrl: string | null;
  updateCheckEnabled: boolean;
  onboardingCompleted: boolean;
  timeFormat: TimeFormat;
  lastUpdateCheckAt: string | null;
  latestVersion: string | null;
  updatedAt: string;
}