import { db } from './index';
import type { AdminPasskeyRecord } from '@/types';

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

function toPublicRecord(row: StoredPasskeyRow): AdminPasskeyRecord {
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

export function listPasskeys(): AdminPasskeyRecord[] {
  const rows = db
    .prepare(
      `SELECT *
       FROM admin_passkeys
       ORDER BY createdAt DESC, id DESC`
    )
    .all() as StoredPasskeyRow[];

  return rows.map(toPublicRecord);
}

export function listStoredPasskeys(): StoredPasskeyRow[] {
  return db
    .prepare(
      `SELECT *
       FROM admin_passkeys
       ORDER BY createdAt DESC, id DESC`
    )
    .all() as StoredPasskeyRow[];
}

export function countPasskeys(): number {
  const row = db
    .prepare('SELECT COUNT(*) AS count FROM admin_passkeys')
    .get() as { count: number };
  return row.count;
}

export function findPasskeyByCredentialId(
  credentialId: string
): StoredPasskeyRow | null {
  const row = db
    .prepare('SELECT * FROM admin_passkeys WHERE credentialId = ?')
    .get(credentialId) as StoredPasskeyRow | undefined;
  return row ?? null;
}

export function createPasskey(input: {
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
}

export function updatePasskeyUsage(
  id: number,
  counter: number,
  backedUp: boolean
): void {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE admin_passkeys
     SET counter = ?, backedUp = ?, lastUsedAt = ?
     WHERE id = ?`
  ).run(counter, backedUp ? 1 : 0, now, id);
}

export function renamePasskey(id: number, name: string): boolean {
  const result = db
    .prepare('UPDATE admin_passkeys SET name = ? WHERE id = ?')
    .run(name, id);
  return result.changes === 1;
}

export function deletePasskey(id: number): boolean {
  const result = db
    .prepare('DELETE FROM admin_passkeys WHERE id = ?')
    .run(id);
  return result.changes === 1;
}

export function saveWebAuthnChallenge(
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
}

export function consumeWebAuthnChallenge(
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
}