import crypto from 'crypto';
import fs from 'fs';
import { ensureParentDir, getDataFilePath } from '../utils/dataDir';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const KEY_LENGTH = 32;
const KEY_SALT = 'openfarescraper-secrets-v1';
const MIN_ENV_SECRET_LENGTH = 16;
const ENCRYPTED_PAYLOAD_REGEX = /^v1:[a-f0-9]{24}:[a-f0-9]{32}:[a-f0-9]*$/i;

let cachedKey: Buffer | null = null;
let decryptionMismatchDetected = false;

export function hasEncryptionKeyMismatch(): boolean {
  return decryptionMismatchDetected;
}

export function resetEncryptionKeyMismatchFlag(): void {
  decryptionMismatchDetected = false;
}

function getKeyFilePath(): string {
  return getDataFilePath('.encryption_key');
}

function getEncryptionKey(): Buffer {
  if (cachedKey) return cachedKey;

  const envSecret = (process.env.ENCRYPTION_SECRET || '').trim();
  if (envSecret.length > 0) {
    if (envSecret.length < MIN_ENV_SECRET_LENGTH) {
      throw new Error(
        `ENCRYPTION_SECRET must be at least ${MIN_ENV_SECRET_LENGTH} characters long for adequate entropy.`
      );
    }
    cachedKey = crypto.scryptSync(envSecret, KEY_SALT, KEY_LENGTH);
    return cachedKey;
  }

  const keyPath = getKeyFilePath();
  ensureParentDir(keyPath);

  if (fs.existsSync(keyPath)) {
    const hex = fs.readFileSync(keyPath, 'utf8').trim();
    if (/^[a-f0-9]{64}$/i.test(hex)) {
      cachedKey = Buffer.from(hex, 'hex');
      return cachedKey;
    }
  }

  const generated = crypto.randomBytes(KEY_LENGTH);
  fs.writeFileSync(keyPath, generated.toString('hex'), { mode: 0o600 });
  try {
    fs.chmodSync(keyPath, 0o600);
  } catch {
    // Ignore chmod failures on non-POSIX volumes
  }
  cachedKey = generated;
  return cachedKey;
}

export function isEncryptedPayload(value?: string | null): value is string {
  return typeof value === 'string' && ENCRYPTED_PAYLOAD_REGEX.test(value);
}

export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(ciphertext: string): string {
  const parts = (ciphertext || '').split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Invalid encrypted credential payload format');
  }
  const key = getEncryptionKey();
  const iv = Buffer.from(parts[1], 'hex');
  const authTag = Buffer.from(parts[2], 'hex');
  const encrypted = Buffer.from(parts[3], 'hex');

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

export function encryptIfPlaintext(value?: string | null): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (isEncryptedPayload(trimmed)) return trimmed;
  return encryptSecret(trimmed);
}

export function decryptIfEncrypted(value?: string | null): string | null {
  if (value === undefined || value === null) return null;
  if (!value) return null;
  if (!isEncryptedPayload(value)) return value;
  try {
    return decryptSecret(value);
  } catch (err) {
    decryptionMismatchDetected = true;
    console.error('[Crypto] Failed to decrypt stored credential:', err);
    return null;
  }
}