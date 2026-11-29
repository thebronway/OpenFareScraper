import { db } from './index';
import type { AdminSessionRecord } from '@/types';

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

export function pruneExpiredSessions(): void {
  const now = new Date().toISOString();
  db.prepare('DELETE FROM admin_sessions WHERE expiresAt <= ?').run(now);
}

export function createAdminSession(input: {
  tokenHash: string;
  username: string;
  deviceLabel: string;
  ipAddress: string;
  userAgent: string | null;
  ttlDays: number;
}): { id: number; expiresAt: string } {
  pruneExpiredSessions();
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
}

export function findActiveSessionByHash(
  tokenHash: string
): AdminSessionRow | null {
  const now = new Date().toISOString();
  const row = db
    .prepare(
      `SELECT *
       FROM admin_sessions
       WHERE tokenHash = ? AND expiresAt > ?`
    )
    .get(tokenHash, now) as AdminSessionRow | undefined;

  return row ?? null;
}

export function touchAdminSession(id: number): void {
  const now = new Date().toISOString();
  db.prepare('UPDATE admin_sessions SET lastActiveAt = ? WHERE id = ?').run(
    now,
    id
  );
}

export function listAdminSessions(
  currentSessionId: number | null
): AdminSessionRecord[] {
  pruneExpiredSessions();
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
}

export function revokeAdminSessionById(id: number): boolean {
  const result = db
    .prepare('DELETE FROM admin_sessions WHERE id = ?')
    .run(id);
  return result.changes === 1;
}

export function revokeAdminSessionByHash(tokenHash: string): boolean {
  const result = db
    .prepare('DELETE FROM admin_sessions WHERE tokenHash = ?')
    .run(tokenHash);
  return result.changes === 1;
}

export function revokeOtherAdminSessions(currentSessionId: number): number {
  const result = db
    .prepare('DELETE FROM admin_sessions WHERE id != ?')
    .run(currentSessionId);
  return result.changes;
}

export function revokeAllAdminSessions(): number {
  const result = db.prepare('DELETE FROM admin_sessions').run();
  return result.changes;
}