import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import DashboardClient from '@/components/dashboard/DashboardClient';
import { getOverallApiKeyUsage, listApiKeys } from '@/db/apiKeys';
import { getRecentScrapeLogs, getRollingUsageCounts } from '@/db/logs';
import { listPasskeys } from '@/db/passkeys';
import { getPublicSettings } from '@/db/settings';
import { getBrowserSessionStats } from '@/scraper/browserManager';
import { ADMIN_COOKIE_NAME, isAdminSessionValid } from '@/utils/auth';

export const dynamic = 'force-dynamic';

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const token = cookies().get(ADMIN_COOKIE_NAME)?.value;
  if (!isAdminSessionValid(token)) {
    redirect('/login?next=/dashboard');
  }

  const settings = getPublicSettings();
  const browserStats = getBrowserSessionStats();
  const overallUsage = getOverallApiKeyUsage();
  const logs = getRecentScrapeLogs(50);
  const rollingCounts = getRollingUsageCounts();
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
        initialUsage={{
          hourlyUsed: rollingCounts.hourlyUsed,
          hourlyLimit: settings.googleMaxRequestsPerHour,
          dailyUsed: rollingCounts.dailyUsed,
          dailyLimit: settings.googleMaxRequestsPerDay,
        }}
        initialKeys={keys}
        initialPasskeys={passkeys}
        timezone={timezone}
      />
      {children}
    </>
  );
}