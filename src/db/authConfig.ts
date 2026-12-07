import { db } from './index';

export interface AuthConfigRow {
  id: number;
  username: string;
  passwordHash: string | null;
  passwordSalt: string | null;
  sessionDurationDays: number;
  updatedAt: string;
}

export function getAuthConfig(): AuthConfigRow {
  return db
    .prepare('SELECT * FROM auth_config WHERE id = 1')
    .get() as AuthConfigRow;
}

export function setInitialAdminCredentials(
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
}

export function updateAdminCredentials(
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
}

export function updateAdminUsername(username: string): void {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE auth_config
     SET username = ?, updatedAt = ?
     WHERE id = 1`
  ).run(username, now);
}

export function updateSessionDurationDays(days: number): void {
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE auth_config
     SET sessionDurationDays = ?, updatedAt = ?
     WHERE id = 1`
  ).run(days, now);
}