import type { ReactNode } from 'react';
import DashboardClient from '@/components/dashboard/DashboardClient';
import { getOverallApiKeyUsage, listApiKeys } from '@/db/apiKeys';
import { getRecentScrapeLogs } from '@/db/logs';
import { listPasskeys } from '@/db/passkeys';
import { getPublicSettings } from '@/db/settings';
import { getBrowserSessionStats } from '@/scraper/browserManager';
import { getUsageStats } from '@/scraper/rateLimiter';
import { requireServerAuth } from '@/services/auth/serverSession';

export const dynamic = 'force-dynamic';

export default function DashboardLayout({ children }: { children: ReactNode }) {
  requireServerAuth('/dashboard');

  const settings = getPublicSettings();
  const browserStats = getBrowserSessionStats();
  const overallUsage = getOverallApiKeyUsage();
  const logs = getRecentScrapeLogs(50);
  const initialEngineUsage = {
    google: getUsageStats('google'),
    kayak: getUsageStats('kayak'),
  };
  const keys = listApiKeys();
  const passkeys = listPasskeys();
  const timezone =
    process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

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