export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    googleMinJitterMs INTEGER NOT NULL DEFAULT 4000 CHECK (googleMinJitterMs >= 500 AND googleMinJitterMs <= 60000),
    googleMaxJitterMs INTEGER NOT NULL DEFAULT 9000 CHECK (googleMaxJitterMs >= googleMinJitterMs AND googleMaxJitterMs <= 120000),
    googleSettleDelayMs INTEGER NOT NULL DEFAULT 2500 CHECK (googleSettleDelayMs >= 500 AND googleSettleDelayMs <= 30000),
    googleMaxRequestsPerHour INTEGER NOT NULL DEFAULT 20 CHECK (googleMaxRequestsPerHour >= 1 AND googleMaxRequestsPerHour <= 500),
    googleMaxRequestsPerDay INTEGER NOT NULL DEFAULT 150 CHECK (googleMaxRequestsPerDay >= googleMaxRequestsPerHour AND googleMaxRequestsPerDay <= 5000),
    googleCooldownMinutes INTEGER NOT NULL DEFAULT 60 CHECK (googleCooldownMinutes >= 1 AND googleCooldownMinutes <= 1440),
    browserRecycleScrapes INTEGER NOT NULL DEFAULT 100 CHECK (browserRecycleScrapes >= 10 AND browserRecycleScrapes <= 1000),
    googleCircuitBreakerUntil TEXT,
    googleCircuitBreakerReason TEXT,
    scraperRoutingMode TEXT NOT NULL DEFAULT 'us_ca_google_else_kayak' CHECK (scraperRoutingMode IN ('us_ca_google_else_kayak', 'google_only', 'kayak_only', 'both')),
    googleFailbackToKayak INTEGER NOT NULL DEFAULT 1 CHECK (googleFailbackToKayak IN (0, 1)),
    kayakAllowMajorOtas INTEGER NOT NULL DEFAULT 0 CHECK (kayakAllowMajorOtas IN (0, 1)),
    kayakAllowOtherOtas INTEGER NOT NULL DEFAULT 0 CHECK (kayakAllowOtherOtas IN (0, 1)),
    kayakMinJitterMs INTEGER NOT NULL DEFAULT 5000 CHECK (kayakMinJitterMs >= 500 AND kayakMinJitterMs <= 60000),
    kayakMaxJitterMs INTEGER NOT NULL DEFAULT 12000 CHECK (kayakMaxJitterMs >= kayakMinJitterMs AND kayakMaxJitterMs <= 120000),
    kayakSettleDelayMs INTEGER NOT NULL DEFAULT 3500 CHECK (kayakSettleDelayMs >= 500 AND kayakSettleDelayMs <= 30000),
    kayakMaxRequestsPerHour INTEGER NOT NULL DEFAULT 15 CHECK (kayakMaxRequestsPerHour >= 1 AND kayakMaxRequestsPerHour <= 500),
    kayakMaxRequestsPerDay INTEGER NOT NULL DEFAULT 100 CHECK (kayakMaxRequestsPerDay >= kayakMaxRequestsPerHour AND kayakMaxRequestsPerDay <= 5000),
    kayakCooldownMinutes INTEGER NOT NULL DEFAULT 90 CHECK (kayakCooldownMinutes >= 1 AND kayakCooldownMinutes <= 1440),
    kayakCircuitBreakerUntil TEXT,
    kayakCircuitBreakerReason TEXT,
    globalPaused INTEGER NOT NULL DEFAULT 0 CHECK (globalPaused IN (0, 1)),
    globalPausedAt TEXT,
    connectionMode TEXT NOT NULL DEFAULT 'proxy_when_blocked' CHECK (connectionMode IN ('always_proxy', 'proxy_when_blocked')),
    githubSyncEnabled INTEGER NOT NULL DEFAULT 1 CHECK (githubSyncEnabled IN (0, 1)),
    onboardingCompleted INTEGER NOT NULL DEFAULT 0 CHECK (onboardingCompleted IN (0, 1)),
    timeFormat TEXT NOT NULL DEFAULT '12h' CHECK (timeFormat IN ('12h', '24h')),
    updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS connections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL DEFAULT 'proxy' CHECK (kind IN ('proxy')),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
    proxyUrl TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    position INTEGER NOT NULL CHECK (position >= 0),
    createdAt TEXT NOT NULL,
    updatedAt TEXT NOT NULL
);

-- Rests after a block (scope = engine) or an offline connection (scope = offline). connectionId 0 is Direct.
CREATE TABLE IF NOT EXISTS connection_cooldowns (
    connectionId INTEGER NOT NULL CHECK (connectionId >= 0),
    scope TEXT NOT NULL CHECK (scope IN ('google', 'kayak', 'offline')),
    until TEXT NOT NULL,
    reason TEXT,
    createdAt TEXT NOT NULL,
    PRIMARY KEY (connectionId, scope)
);

CREATE TABLE IF NOT EXISTS auth_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    username TEXT NOT NULL DEFAULT 'admin',
    passwordHash TEXT,
    passwordSalt TEXT,
    sessionDurationDays INTEGER NOT NULL DEFAULT 30 CHECK (sessionDurationDays BETWEEN 1 AND 365),
    updatedAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS release_sync_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    latestVersion TEXT,
    announcementsJson TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(announcementsJson)),
    lastCheckedAt TEXT,
    lastSyncStatus TEXT NOT NULL DEFAULT 'never' CHECK (lastSyncStatus IN ('never', 'ok', 'offline', 'error')),
    dismissedUpdateVersion TEXT,
    dismissedUpdateUntil TEXT,
    dismissedAnnouncementIds TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(dismissedAnnouncementIds))
);

CREATE TABLE IF NOT EXISTS auth_login_attempts (
    ipAddress TEXT PRIMARY KEY,
    failedCount INTEGER NOT NULL DEFAULT 0 CHECK (failedCount >= 0),
    lockedUntil TEXT,
    lastAttemptAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tokenHash TEXT NOT NULL UNIQUE,
    username TEXT NOT NULL,
    deviceLabel TEXT NOT NULL,
    ipAddress TEXT NOT NULL,
    userAgent TEXT,
    createdAt TEXT NOT NULL,
    lastActiveAt TEXT NOT NULL,
    expiresAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_passkeys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    credentialId TEXT NOT NULL UNIQUE,
    publicKey TEXT NOT NULL,
    counter INTEGER NOT NULL DEFAULT 0,
    name TEXT NOT NULL,
    deviceType TEXT NOT NULL DEFAULT 'singleDevice',
    backedUp INTEGER NOT NULL DEFAULT 0 CHECK (backedUp IN (0, 1)),
    transports TEXT,
    createdAt TEXT NOT NULL,
    lastUsedAt TEXT
);

CREATE TABLE IF NOT EXISTS webauthn_challenges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    challenge TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL CHECK (type IN ('registration', 'authentication')),
    expiresAt TEXT NOT NULL,
    createdAt TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_keys (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    keyPrefix TEXT NOT NULL,
    keyHash TEXT NOT NULL UNIQUE,
    createdAt TEXT NOT NULL,
    lastUsedAt TEXT,
    revokedAt TEXT,
    totalRequests INTEGER NOT NULL DEFAULT 0 CHECK (totalRequests >= 0)
);

CREATE TABLE IF NOT EXISTS scrape_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    apiKeyId INTEGER,
    provider TEXT NOT NULL DEFAULT 'google' CHECK (provider IN ('google', 'kayak')),
    route TEXT NOT NULL,
    flightNumber TEXT,
    departureDate TEXT NOT NULL,
    returnDate TEXT,
    cabinClass TEXT NOT NULL,
    fareTier TEXT NOT NULL,
    passengers INTEGER NOT NULL DEFAULT 1 CHECK (passengers >= 1 AND passengers <= 9),
    carryOnBags INTEGER NOT NULL DEFAULT 0 CHECK (carryOnBags >= 0 AND carryOnBags <= 1),
    checkedBags INTEGER NOT NULL DEFAULT 0 CHECK (checkedBags >= 0 AND checkedBags <= 2),
    status TEXT NOT NULL CHECK (status IN ('Success', 'SoldOut', 'RateLimited', 'Paused', 'Error', 'Cancelled')),
    statusCode INTEGER NOT NULL,
    itineraryCount INTEGER NOT NULL DEFAULT 0 CHECK (itineraryCount >= 0),
    lowestPrice REAL,
    currency TEXT,
    errorMessage TEXT,
    durationMs INTEGER NOT NULL CHECK (durationMs >= 0),
    pageLoads INTEGER CHECK (pageLoads IS NULL OR pageLoads >= 0),
    connectionName TEXT,
    diagnostics TEXT,
    queriedAt TEXT NOT NULL,
    FOREIGN KEY (apiKeyId) REFERENCES api_keys(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_connections_position ON connections(position, id);
CREATE INDEX IF NOT EXISTS idx_scrape_logs_queried_id ON scrape_logs(queriedAt DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_scrape_logs_api_key_queried_at ON scrape_logs(apiKeyId, queriedAt DESC);
CREATE INDEX IF NOT EXISTS idx_scrape_logs_provider_queried ON scrape_logs(provider, queriedAt DESC);
CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(keyHash);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_token_hash ON admin_sessions(tokenHash);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires_at ON admin_sessions(expiresAt);
CREATE INDEX IF NOT EXISTS idx_admin_passkeys_credential_id ON admin_passkeys(credentialId);
CREATE INDEX IF NOT EXISTS idx_webauthn_challenges_expires_at ON webauthn_challenges(expiresAt);
CREATE INDEX IF NOT EXISTS idx_auth_login_attempts_last_attempt ON auth_login_attempts(lastAttemptAt);
`;