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