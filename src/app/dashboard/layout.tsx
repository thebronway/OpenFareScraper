import type { ReactNode } from 'react';
import DashboardClient from '@/components/dashboard/DashboardClient';
import { apiKeysDb } from '@/db/apiKeys';
import { authDb } from '@/db/auth';
import { logsDb } from '@/db/logs';
import { settingsDb } from '@/db/settings';
import { getBrowserSessionStats } from '@/scraper/browserManager';
import { getUsageStats } from '@/scraper/rateLimiter';
import { requireServerAuth } from '@/services/auth/serverSession';
import { getConfiguredTimezone } from '@/utils/configuredTimezone';

export const dynamic = 'force-dynamic';

export default function DashboardLayout({ children }: { children: ReactNode }) {
  requireServerAuth('/dashboard');

  const settings = settingsDb.getPublic();
  const browserStats = getBrowserSessionStats();
  const overallUsage = apiKeysDb.getOverallUsage();
  const logs = logsDb.getRecent(50);
  const initialEngineUsage = {
    google: getUsageStats('google'),
    kayak: getUsageStats('kayak'),
  };
  const keys = apiKeysDb.list();
  const passkeys = authDb.listPasskeys();
  const timezone = getConfiguredTimezone();

  return (
    <>
      <DashboardClient
        initialSettings={settings}
        initialBrowserStats={browserStats}
        initialOverallUsage={overallUsage}
        initialLogs={logs}
        initialEngineUsage={initialEngineUsage}
        initialKeys={keys}
        initialPasskeys={passkeys}
        timezone={timezone}
      />
      {children}
    </>
  );
}