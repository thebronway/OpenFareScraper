import { db } from './index';
import type { AdminPasskeyRecord, AdminSessionRecord } from '@/types';

export interface AuthConfigRow {
  id: number;
  username: string;
  passwordHash: string | null;
  passwordSalt: string | null;
  sessionDurationDays: number;
  updatedAt: string;
}

interface AdminSessionRow {
  id: number;
  tokenHash: string;
  username: string;
  deviceLabel: string;
  ipAddress: string;
  userAgent: string | null;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
}

export interface StoredPasskeyRow {
  id: number;
  credentialId: string;
  publicKey: string;
  counter: number;
  name: string;
  deviceType: string;
  backedUp: number;
  transports: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

interface LoginAttemptRow {
  ipAddress: string;
  failedCount: number;
  lockedUntil: string | null;
  lastAttemptAt: string;
}

const FREE_ATTEMPTS = 4;
const BASE_LOCKOUT_SECONDS = 30;
const MAX_LOCKOUT_SECONDS = 15 * 60; // 15 minutes
const LOGIN_ATTEMPT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function parseTransports(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

function toPublicPasskey(row: StoredPasskeyRow): AdminPasskeyRecord {
  return {
    id: row.id,
    credentialId: row.credentialId,
    name: row.name,
    deviceType: row.deviceType,
    backedUp: Boolean(row.backedUp),
    transports: parseTransports(row.transports),
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
  };
}

function pruneStaleLoginAttempts(): void {
  const cutoffIso = new Date(Date.now() - LOGIN_ATTEMPT_RETENTION_MS).toISOString();
  db.prepare('DELETE FROM auth_login_attempts WHERE lastAttemptAt < ?').run(
    cutoffIso
  );
}

export const authDb = {
  // ── Auth Config ──────────────────────────────────────────────────────────
  getConfig(): AuthConfigRow {
    return db
      .prepare('SELECT * FROM auth_config WHERE id = 1')
      .get() as AuthConfigRow;
  },

  setInitialCredentials(
    username: string,
    passwordHash: string,
    passwordSalt: string
  ): boolean {
    const now = new Date().toISOString();
    const result = db
      .prepare(
        `UPDATE auth_config
         SET username = ?, passwordHash = ?, passwordSalt = ?, updatedAt = ?
         WHERE id = 1 AND passwordHash IS NULL`
      )
      .run(username, passwordHash, passwordSalt, now);

    return result.changes === 1;
  },

  updateCredentials(
    passwordHash: string,
    passwordSalt: string,
    username?: string
  ): void {
    const now = new Date().toISOString();
    if (username) {
      db.prepare(
        `UPDATE auth_config
         SET username = ?, passwordHash = ?, passwordSalt = ?, updatedAt = ?
         WHERE id = 1`
      ).run(username, passwordHash, passwordSalt, now);
    } else {
      db.prepare(
        `UPDATE auth_config
         SET passwordHash = ?, passwordSalt = ?, updatedAt = ?
         WHERE id = 1`
      ).run(passwordHash, passwordSalt, now);
    }
  },

  updateUsername(username: string): void {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE auth_config
       SET username = ?, updatedAt = ?
       WHERE id = 1`
    ).run(username, now);
  },

  updateSessionDurationDays(days: number): void {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE auth_config
       SET sessionDurationDays = ?, updatedAt = ?
       WHERE id = 1`
    ).run(days, now);
  },

  // ── Admin Sessions ───────────────────────────────────────────────────────
  pruneExpiredSessions(): void {
    const now = new Date().toISOString();
    db.prepare('DELETE FROM admin_sessions WHERE expiresAt <= ?').run(now);
  },

  createSession(input: {
    tokenHash: string;
    username: string;
    deviceLabel: string;
    ipAddress: string;
    userAgent: string | null;
    ttlDays: number;
  }): { id: number; expiresAt: string } {
    this.pruneExpiredSessions();
    const nowMs = Date.now();
    const createdAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(
      nowMs + Math.max(1, input.ttlDays) * 24 * 60 * 60 * 1000
    ).toISOString();

    const result = db
      .prepare(
        `INSERT INTO admin_sessions (
          tokenHash,
          username,
          deviceLabel,
          ipAddress,
          userAgent,
          createdAt,
          lastActiveAt,
          expiresAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.tokenHash,
        input.username,
        input.deviceLabel,
        input.ipAddress,
        input.userAgent,
        createdAt,
        createdAt,
        expiresAt
      );

    return { id: Number(result.lastInsertRowid), expiresAt };
  },

  findActiveSessionByHash(tokenHash: string): AdminSessionRow | null {
    const now = new Date().toISOString();
    const row = db
      .prepare(
        `SELECT *
         FROM admin_sessions
         WHERE tokenHash = ? AND expiresAt > ?`
      )
      .get(tokenHash, now) as AdminSessionRow | undefined;

    return row ?? null;
  },

  touchSession(id: number): void {
    const now = new Date().toISOString();
    db.prepare('UPDATE admin_sessions SET lastActiveAt = ? WHERE id = ?').run(
      now,
      id
    );
  },

  listSessions(currentSessionId: number | null): AdminSessionRecord[] {
    this.pruneExpiredSessions();
    const rows = db
      .prepare(
        `SELECT *
         FROM admin_sessions
         ORDER BY lastActiveAt DESC, id DESC`
      )
      .all() as AdminSessionRow[];

    return rows.map((row) => ({
      id: row.id,
      username: row.username,
      deviceLabel: row.deviceLabel,
      ipAddress: row.ipAddress,
      userAgent: row.userAgent,
      createdAt: row.createdAt,
      lastActiveAt: row.lastActiveAt,
      expiresAt: row.expiresAt,
      isCurrent: currentSessionId !== null && row.id === currentSessionId,
    }));
  },

  revokeSessionById(id: number): boolean {
    const result = db
      .prepare('DELETE FROM admin_sessions WHERE id = ?')
      .run(id);
    return result.changes === 1;
  },

  revokeSessionByHash(tokenHash: string): boolean {
    const result = db
      .prepare('DELETE FROM admin_sessions WHERE tokenHash = ?')
      .run(tokenHash);
    return result.changes === 1;
  },

  revokeOtherSessions(currentSessionId: number): number {
    const result = db
      .prepare('DELETE FROM admin_sessions WHERE id != ?')
      .run(currentSessionId);
    return result.changes;
  },

  revokeAllSessions(): number {
    const result = db.prepare('DELETE FROM admin_sessions').run();
    return result.changes;
  },

  // ── WebAuthn Passkeys & Challenges ───────────────────────────────────────
  listPasskeys(): AdminPasskeyRecord[] {
    const rows = db
      .prepare(
        `SELECT *
         FROM admin_passkeys
         ORDER BY createdAt DESC, id DESC`
      )
      .all() as StoredPasskeyRow[];

    return rows.map(toPublicPasskey);
  },

  listStoredPasskeys(): StoredPasskeyRow[] {
    return db
      .prepare(
        `SELECT *
         FROM admin_passkeys
         ORDER BY createdAt DESC, id DESC`
      )
      .all() as StoredPasskeyRow[];
  },

  countPasskeys(): number {
    const row = db
      .prepare('SELECT COUNT(*) AS count FROM admin_passkeys')
      .get() as { count: number };
    return row.count;
  },

  findPasskeyByCredentialId(credentialId: string): StoredPasskeyRow | null {
    const row = db
      .prepare('SELECT * FROM admin_passkeys WHERE credentialId = ?')
      .get(credentialId) as StoredPasskeyRow | undefined;
    return row ?? null;
  },

  createPasskey(input: {
    credentialId: string;
    publicKey: string;
    counter: number;
    name: string;
    deviceType: string;
    backedUp: boolean;
    transports: string[];
  }): AdminPasskeyRecord {
    const createdAt = new Date().toISOString();
    const transportsJson = JSON.stringify(input.transports);
    const result = db
      .prepare(
        `INSERT INTO admin_passkeys (
          credentialId,
          publicKey,
          counter,
          name,
          deviceType,
          backedUp,
          transports,
          createdAt,
          lastUsedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)`
      )
      .run(
        input.credentialId,
        input.publicKey,
        input.counter,
        input.name,
        input.deviceType,
        input.backedUp ? 1 : 0,
        transportsJson,
        createdAt
      );

    return {
      id: Number(result.lastInsertRowid),
      credentialId: input.credentialId,
      name: input.name,
      deviceType: input.deviceType,
      backedUp: input.backedUp,
      transports: input.transports,
      createdAt,
      lastUsedAt: null,
    };
  },

  updatePasskeyUsage(id: number, counter: number, backedUp: boolean): void {
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE admin_passkeys
       SET counter = ?, backedUp = ?, lastUsedAt = ?
       WHERE id = ?`
    ).run(counter, backedUp ? 1 : 0, now, id);
  },

  renamePasskey(id: number, name: string): boolean {
    const result = db
      .prepare('UPDATE admin_passkeys SET name = ? WHERE id = ?')
      .run(name, id);
    return result.changes === 1;
  },

  deletePasskey(id: number): boolean {
    const result = db
      .prepare('DELETE FROM admin_passkeys WHERE id = ?')
      .run(id);
    return result.changes === 1;
  },

  saveWebAuthnChallenge(
    challenge: string,
    type: 'registration' | 'authentication',
    ttlMs = 5 * 60 * 1000
  ): void {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expiresIso = new Date(nowMs + ttlMs).toISOString();

    db.prepare('DELETE FROM webauthn_challenges WHERE expiresAt <= ?').run(
      nowIso
    );

    db.prepare(
      `INSERT INTO webauthn_challenges (challenge, type, expiresAt, createdAt)
       VALUES (?, ?, ?, ?)`
    ).run(challenge, type, expiresIso, nowIso);

    db.prepare(
      `DELETE FROM webauthn_challenges
       WHERE id NOT IN (
         SELECT id FROM webauthn_challenges ORDER BY id DESC LIMIT 25
       )`
    ).run();
  },

  consumeWebAuthnChallenge(
    challenge: string,
    type: 'registration' | 'authentication'
  ): boolean {
    const nowIso = new Date().toISOString();
    const row = db
      .prepare(
        `SELECT id
         FROM webauthn_challenges
         WHERE challenge = ? AND type = ? AND expiresAt > ?`
      )
      .get(challenge, type, nowIso) as { id: number } | undefined;

    if (!row) return false;

    db.prepare('DELETE FROM webauthn_challenges WHERE id = ?').run(row.id);
    return true;
  },

  // ── Login Lockouts ───────────────────────────────────────────────────────
  checkLoginLockout(ipAddress: string): {
    allowed: boolean;
    retryAfterSeconds: number;
  } {
    pruneStaleLoginAttempts();
    const row = db
      .prepare('SELECT * FROM auth_login_attempts WHERE ipAddress = ?')
      .get(ipAddress) as LoginAttemptRow | undefined;

    if (!row || !row.lockedUntil) {
      return { allowed: true, retryAfterSeconds: 0 };
    }

    const lockedUntilMs = Date.parse(row.lockedUntil);
    const nowMs = Date.now();
    if (Number.isNaN(lockedUntilMs) || nowMs >= lockedUntilMs) {
      return { allowed: true, retryAfterSeconds: 0 };
    }

    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((lockedUntilMs - nowMs) / 1000)),
    };
  },

  recordLoginFailure(ipAddress: string): {
    failedCount: number;
    lockedUntil: string | null;
  } {
    pruneStaleLoginAttempts();
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const existing = db
      .prepare('SELECT * FROM auth_login_attempts WHERE ipAddress = ?')
      .get(ipAddress) as LoginAttemptRow | undefined;

    const nextCount = (existing?.failedCount ?? 0) + 1;
    let lockedUntil: string | null = null;

    if (nextCount > FREE_ATTEMPTS) {
      const exponent = nextCount - FREE_ATTEMPTS - 1;
      const lockoutSeconds = Math.min(
        MAX_LOCKOUT_SECONDS,
        BASE_LOCKOUT_SECONDS * Math.pow(2, exponent)
      );
      lockedUntil = new Date(nowMs + lockoutSeconds * 1000).toISOString();
    }

    db.prepare(
      `INSERT INTO auth_login_attempts (ipAddress, failedCount, lockedUntil, lastAttemptAt)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(ipAddress) DO UPDATE SET
         failedCount = excluded.failedCount,
         lockedUntil = excluded.lockedUntil,
         lastAttemptAt = excluded.lastAttemptAt`
    ).run(ipAddress, nextCount, lockedUntil, nowIso);

    return { failedCount: nextCount, lockedUntil };
  },

  clearLoginFailures(ipAddress: string): void {
    db.prepare('DELETE FROM auth_login_attempts WHERE ipAddress = ?').run(
      ipAddress
    );
  },
};