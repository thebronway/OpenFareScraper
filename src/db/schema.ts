export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    adminUsername TEXT NOT NULL DEFAULT 'admin',
    adminPasswordHash TEXT,
    sessionSecret TEXT NOT NULL,
    sessionTtlDays INTEGER NOT NULL DEFAULT 30,
    minJitterMs INTEGER NOT NULL DEFAULT 4000,
    maxJitterMs INTEGER NOT NULL DEFAULT 9000,
    settleDelayMs INTEGER NOT NULL DEFAULT 2500,
    maxRequestsPerHour INTEGER NOT NULL DEFAULT 20,
    maxRequestsPerDay INTEGER NOT NULL DEFAULT 150,
    cooldownMinutes INTEGER NOT NULL DEFAULT 60,
    browserRecycleScrapes INTEGER NOT NULL DEFAULT 100,
    circuitBreakerUntil TEXT,
    circuitBreakerReason TEXT,
    globalPaused INTEGER NOT NULL DEFAULT 0,
    globalPausedAt TEXT,
    proxyUrl TEXT,
    updateCheckEnabled INTEGER NOT NULL DEFAULT 1,
    lastUpdateCheckAt TEXT,
    latestVersion TEXT,
    cachedAnnouncements TEXT,
    dismissedUpdateVersion TEXT,
    dismissedUpdateUntil TEXT,
    dismissedAnnouncementIds TEXT,
    updatedAt TEXT NOT NULL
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
    backedUp INTEGER NOT NULL DEFAULT 0,
    transports TEXT,
    createdAt TEXT NOT NULL,
    lastUsedAt TEXT
);

CREATE TABLE IF NOT EXISTS webauthn_challenges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    challenge TEXT NOT NULL UNIQUE,
    type TEXT NOT NULL,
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
    totalRequests INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS scrape_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    apiKeyId INTEGER,
    route TEXT NOT NULL,
    flightNumber TEXT,
    departureDate TEXT NOT NULL,
    cabinClass TEXT NOT NULL,
    fareTier TEXT NOT NULL,
    status TEXT NOT NULL,
    statusCode INTEGER NOT NULL,
    itineraryCount INTEGER NOT NULL DEFAULT 0,
    lowestPrice REAL,
    currency TEXT,
    errorMessage TEXT,
    durationMs INTEGER NOT NULL,
    queriedAt TEXT NOT NULL,
    FOREIGN KEY (apiKeyId) REFERENCES api_keys(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_scrape_logs_queried_at ON scrape_logs(queriedAt DESC);
CREATE INDEX IF NOT EXISTS idx_scrape_logs_api_key_queried_at ON scrape_logs(apiKeyId, queriedAt DESC);
CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(keyHash);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_token_hash ON admin_sessions(tokenHash);
CREATE INDEX IF NOT EXISTS idx_admin_sessions_expires_at ON admin_sessions(expiresAt);
CREATE INDEX IF NOT EXISTS idx_admin_passkeys_credential_id ON admin_passkeys(credentialId);
CREATE INDEX IF NOT EXISTS idx_webauthn_challenges_expires_at ON webauthn_challenges(expiresAt);
`;