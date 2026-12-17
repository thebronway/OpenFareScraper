import { db } from '@/db/index';
import { noStoreJson } from '@/services/auth/apiGuard';
import packageInfo from '../../../../package.json';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    db.prepare('SELECT 1 AS ok').get();
    return noStoreJson(
      {
        status: 'ok',
        version: packageInfo.version,
      },
      { status: 200 }
    );
  } catch {
    return noStoreJson(
      {
        status: 'error',
        version: packageInfo.version,
      },
      { status: 503 }
    );
  }
}