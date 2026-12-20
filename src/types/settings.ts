export type TimeFormat = '12h' | '24h';

export type ScraperRoutingMode =
  | 'us_ca_google_else_kayak'
  | 'google_only'
  | 'kayak_only'
  | 'both';

export type ScraperProvider = 'google' | 'kayak';

/** always_proxy never uses the direct connection; proxy_when_blocked uses proxies only as backups */
export type ConnectionMode = 'always_proxy' | 'proxy_when_blocked';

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
  kayakCircuitBreakerUntil: string | null;
  kayakCircuitBreakerReason: string | null;
  globalPaused: number;
  globalPausedAt: string | null;
  connectionMode: ConnectionMode;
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
  globalPaused: boolean;
  globalPausedAt: string | null;
  connectionMode: ConnectionMode;
  connections: PublicConnection[];
  connectionStatus: ConnectionsStatus;
  updateCheckEnabled: boolean;
  onboardingCompleted: boolean;
  timeFormat: TimeFormat;
  lastUpdateCheckAt: string | null;
  latestVersion: string | null;
  updatedAt: string;
}
/** A saved proxy connection with its address hidden, safe to send to the browser */
export interface PublicConnection {
  id: number;
  kind: 'proxy';
  name: string;
  maskedUrl: string;
  enabled: boolean;
  position: number;
  /** The saved address could not be decrypted with the current encryption key */
  unreadable: boolean;
}

/** Which connection an engine's next search will use. */
export interface EngineConnectionStatus {
  /** ready: a connection is available. all_resting: every one is resting. no_proxy: Always use a proxy is on with none usable. */
  state: 'ready' | 'all_resting' | 'no_proxy';
  /** "Direct" or a proxy name. Null when no connection can be used. */
  connection: string | null;
  /** True when an earlier connection in the order is resting and a later one is in use */
  usingBackup: boolean;
  /** Why the earlier connection is resting, or why none can be used */
  reason: string | null;
  /** When the earlier connection is ready again, or when the first connection is ready again if all are resting */
  retryAfter: string | null;
}

export interface ConnectionStatusItem {
  /** Null for Direct */
  id: number | null;
  kind: 'direct' | 'proxy';
  name: string;
  enabled: boolean;
  /** Turned on with a readable address. Direct is usable only in Use a proxy only when blocked. */
  usable: boolean;
  rests: Array<{ scope: 'google' | 'kayak' | 'offline'; until: string; reason: string | null }>;
}

export interface ConnectionsStatus {
  mode: ConnectionMode;
  google: EngineConnectionStatus;
  kayak: EngineConnectionStatus;
  /** Direct first, then proxies in order */
  connections: ConnectionStatusItem[];
}
