import fs from 'fs';
import path from 'path';

export function getDataDir(): string {
  if (process.env.DATABASE_PATH) {
    return path.dirname(process.env.DATABASE_PATH);
  }
  if (process.env.NODE_ENV === 'production' || fs.existsSync('/app/data')) {
    return '/app/data';
  }
  return path.join(process.cwd(), 'data');
}

export function getDataFilePath(filename: string): string {
  return path.join(getDataDir(), filename);
}

export function ensureParentDir(filePath: string): void {
  const parentDir = path.dirname(filePath);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }
}

export function resolveDatabasePath(): string {
  if (process.env.DATABASE_PATH) {
    return process.env.DATABASE_PATH;
  }
  return getDataFilePath('openfarescraper.db');
}