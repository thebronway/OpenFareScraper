export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    minJitterMs INTEGER NOT NULL DEFAULT 4000 CHECK (minJitterMs >= 500 AND minJitterMs <= 60000),
    maxJitterMs INTEGER NOT NULL DEFAULT 9000 CHECK (maxJitterMs >= minJitterMs AND maxJitterMs <= 120000),
    settleDelayMs INTEGER NOT NULL DEFAULT 2500 CHECK (settleDelayMs >= 500 AND settleDelayMs <= 30000),
    maxRequestsPerHour INTEGER NOT NULL DEFAULT 20 CHECK (maxRequestsPerHour >= 1 AND maxRequestsPerHour <= 500),
    maxRequestsPerDay INTEGER NOT NULL DEFAULT 150 CHECK (maxRequestsPerDay >= maxRequestsPerHour AND maxRequestsPerDay <= 5000),
    cooldownMinutes INTEGER NOT NULL DEFAULT 60 CHECK (cooldownMinutes >= 1 AND cooldownMinutes <= 1440),
    browserRecycleScrapes INTEGER NOT NULL DEFAULT 100 CHECK (browserRecycleScrapes >= 10 AND browserRecycleScrapes <= 1000),
    circuitBreakerUntil TEXT,
    circuitBreakerReason TEXT,
    globalPaused INTEGER NOT NULL DEFAULT 0 CHECK (globalPaused IN (0, 1)),
    globalPausedAt TEXT,
    proxyUrl TEXT,
    githubSyncEnabled INTEGER NOT NULL DEFAULT 1 CHECK (githubSyncEnabled IN (0, 1)),
    onboardingCompleted INTEGER NOT NULL DEFAULT 0 CHECK (onboardingCompleted IN (0, 1)),
    timeFormat TEXT NOT NULL DEFAULT '12h' CHECK (timeFormat IN ('12h', '24h')),
    updatedAt TEXT NOT NULL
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
    route TEXT NOT NULL,
    flightNumber TEXT,
    departureDate TEXT NOT NULL,
    cabinClass TEXT NOT NULL,
    fareTier TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('Success', 'SoldOut', 'RateLimited', 'Paused', 'Error')),
    statusCode INTEGER NOT NULL,
    itineraryCount INTEGER NOT NULL DEFAULT 0 CHECK (itineraryCount >= 0),
    lowestPrice REAL,
    currency TEXT,
    errorMessage TEXT,
    durationMs INTEGER NOT NULL CHECK (durationMs >= 0),
    queriedAt TEXT NOT NULL,
    FOREIGN KEY (apiKeyId) REFERENCES api_keys(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_scrape_logs_queried_id ON scrape_logs(queriedAt DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_scrape_logs_api_key_queried_at ON scrape_logs(apiKeyId, queriedAt DESC);
CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(keyHash);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_token_hash ON admin_sessions(tokenHash);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires_at ON admin_sessions(expiresAt);
CREATE INDEX IF NOT EXISTS idx_admin_passkeys_credential_id ON admin_passkeys(credentialId);
CREATE INDEX IF NOT EXISTS idx_webauthn_challenges_expires_at ON webauthn_challenges(expiresAt);
CREATE INDEX IF NOT EXISTS idx_auth_login_attempts_last_attempt ON auth_login_attempts(lastAttemptAt);
`;