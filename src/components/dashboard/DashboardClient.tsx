'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, usePathname } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { ApiUsageCard } from '@/components/ApiUsageCard';
import { isAnyModalOpen } from '@/components/common/modalState';
import { EngineStatusCard } from '@/components/EngineStatusCard';
import { LiveTestScrapeCard } from '@/components/LiveTestScrapeCard';
import { parseScrapeLogToFormPreset, type LiveTestScrapePreset } from '@/components/dashboard/useLiveTestScrape';
import { SETTINGS_UPDATED_EVENT } from '@/components/Navbar';
import OnboardingModal from '@/components/onboarding/OnboardingModal';
import { UPDATES_CHANGED_EVENT } from '@/components/SystemBanners';
import { normalizeOnboardingStep, type OnboardingStepId } from '@/components/onboarding/types';
import { ScrapeLogsCard } from '@/components/ScrapeLogsCard';
import type { AdminPasskeyRecord, ApiKeyRecord, DualEngineUsageStats, OverallApiKeyUsage, PublicScraperSettings, ScrapeLogEntry } from '@/types';
import { areApiKeyListsEqual, areBrowserStatsEqual, areDualEngineUsageEqual, areOverallUsageEqual, arePublicSettingsEqual, areScrapeLogsEqual } from '@/utils/telemetryDiff';

interface DashboardClientProps {
  initialSettings: PublicScraperSettings;
  initialBrowserStats: {
    active: boolean;
    scrapesSinceLaunch: number;
  };
  initialOverallUsage: OverallApiKeyUsage;
  initialLogs: ScrapeLogEntry[];
  initialEngineUsage: DualEngineUsageStats;
  initialKeys: ApiKeyRecord[];
  initialPasskeys: AdminPasskeyRecord[];
  timezone: string;
}

export default function DashboardClient({
  initialSettings,
  initialBrowserStats,
  initialOverallUsage,
  initialLogs,
  initialEngineUsage,
  initialKeys,
  initialPasskeys,
  timezone,
}: DashboardClientProps) {
  const pathname = usePathname();
  const params = useParams<{ step?: string }>();
  const isOnboardingRoute = pathname.startsWith('/dashboard/onboarding');
  const routeStep = normalizeOnboardingStep(params?.step) ?? 'welcome';

  const [settings, setSettings] = useState<PublicScraperSettings>(initialSettings);
  const [browserStats, setBrowserStats] = useState(initialBrowserStats);
  const [overallUsage, setOverallUsage] = useState<OverallApiKeyUsage>(initialOverallUsage);
  const [logs, setLogs] = useState<ScrapeLogEntry[]>(initialLogs);
  const settingsRef = useRef<PublicScraperSettings>(initialSettings);
  const logsRef = useRef<ScrapeLogEntry[]>(initialLogs);
  const [engineUsage, setEngineUsage] = useState<DualEngineUsageStats>(
    initialEngineUsage
  );
  const [keys, setKeys] = useState<ApiKeyRecord[]>(initialKeys);
  const [passkeys, setPasskeys] = useState<AdminPasskeyRecord[]>(initialPasskeys);
  const [onboardingOpen, setOnboardingOpen] = useState(isOnboardingRoute);
  const [activeOnboardingStep, setActiveOnboardingStep] =
    useState<OnboardingStepId>(routeStep);
  const [refreshing, setRefreshing] = useState(false);
  const testScrapeRef = useRef<HTMLElement>(null);
  const [testScrapePreset, setTestScrapePreset] = useState<{
    id: number;
    data: LiveTestScrapePreset;
  } | null>(null);

  const handleLoadLogIntoTestScrape = useCallback((log: ScrapeLogEntry) => {
    setTestScrapePreset({
      id: Date.now(),
      data: parseScrapeLogToFormPreset(log),
    });
    requestAnimationFrame(() => {
      testScrapeRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  }, []);

  useEffect(() => {
    setOnboardingOpen(isOnboardingRoute);
    if (isOnboardingRoute) {
      setActiveOnboardingStep(routeStep);
    }
  }, [isOnboardingRoute, routeStep]);

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      if (path.startsWith('/dashboard/onboarding')) {
        const segments = path.split('/').filter(Boolean);
        const stepSegment = segments[2] ?? null;
        setActiveOnboardingStep(normalizeOnboardingStep(stepSegment) ?? 'welcome');
        setOnboardingOpen(true);
      } else {
        setOnboardingOpen(false);
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const refreshDashboardData = useCallback(async (silent = false) => {
    if (!silent) {
      setRefreshing(true);
    }
    let telemetryChanged = false;
    try {
      const [settingsRes, keysRes, logsRes] = await Promise.all([
        fetch('/api/admin/settings', { cache: 'no-store' }),
        fetch('/api/admin/keys', { cache: 'no-store' }),
        fetch('/api/admin/logs?limit=50', { cache: 'no-store' }),
      ]);

      if (
        settingsRes.status === 401 ||
        keysRes.status === 401 ||
        logsRes.status === 401
      ) {
        window.location.assign('/login?next=/dashboard');
        return;
      }

      if (settingsRes.ok) {
        const settingsData = await settingsRes.json();
        if (settingsData.settings) {
          if (!arePublicSettingsEqual(settingsRef.current, settingsData.settings)) {
            settingsRef.current = settingsData.settings;
            telemetryChanged = true;
            setSettings(settingsData.settings);
          }
        }
        if (settingsData.browserStats) {
          setBrowserStats((prev) =>
            areBrowserStatsEqual(prev, settingsData.browserStats)
              ? prev
              : settingsData.browserStats
          );
        }
      }
      if (keysRes.ok) {
        const keysData = await keysRes.json();
        if (Array.isArray(keysData.keys)) {
          setKeys((prev) =>
            areApiKeyListsEqual(prev, keysData.keys) ? prev : keysData.keys
          );
        }
        if (keysData.overallUsage) {
          setOverallUsage((prev) =>
            areOverallUsageEqual(prev, keysData.overallUsage)
              ? prev
              : keysData.overallUsage
          );
        }
      }
      if (logsRes.ok) {
        const logsData = await logsRes.json();
        if (Array.isArray(logsData.logs)) {
          if (!areScrapeLogsEqual(logsRef.current, logsData.logs)) {
            logsRef.current = logsData.logs;
            telemetryChanged = true;
            setLogs(logsData.logs);
          }
        }
        if (logsData.engineUsage) {
          setEngineUsage((prev) =>
            areDualEngineUsageEqual(prev, logsData.engineUsage)
              ? prev
              : logsData.engineUsage
          );
        }
      }

      if (!silent || telemetryChanged) {
        window.dispatchEvent(new Event(UPDATES_CHANGED_EVENT));
      }
    } catch {
      // Ignore transient background poll errors
    } finally {
      if (!silent) {
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const syncIfActive = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        !isAnyModalOpen()
      ) {
        void refreshDashboardData(true);
      }
    };

    window.addEventListener('focus', syncIfActive);
    document.addEventListener('visibilitychange', syncIfActive);
    const timer = setInterval(syncIfActive, 15000);

    return () => {
      window.removeEventListener('focus', syncIfActive);
      document.removeEventListener('visibilitychange', syncIfActive);
      clearInterval(timer);
    };
  }, [refreshDashboardData]);

  const handleSettingsUpdated = useCallback((nextSettings: PublicScraperSettings) => {
    settingsRef.current = nextSettings;
    setSettings(nextSettings);
    window.dispatchEvent(new Event(SETTINGS_UPDATED_EVENT));
    window.dispatchEvent(new Event(UPDATES_CHANGED_EVENT));
  }, []);

  const refreshKeys = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/keys', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.assign('/login?next=/dashboard');
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.keys)) {
          setKeys(data.keys);
        }
        if (data.overallUsage) {
          setOverallUsage(data.overallUsage);
        }
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const handleOnboardingStepChange = useCallback((stepId: OnboardingStepId) => {
    setActiveOnboardingStep(stepId);
    if (typeof window !== 'undefined') {
      window.history.pushState(null, '', `/dashboard/onboarding/${stepId}`);
    }
  }, []);

  const handleOnboardingFinish = useCallback(
    async (updatedSettings?: PublicScraperSettings) => {
      if (updatedSettings) {
        handleSettingsUpdated(updatedSettings);
      }
      setOnboardingOpen(false);
      if (
        typeof window !== 'undefined' &&
        window.location.pathname.startsWith('/dashboard/onboarding')
      ) {
        window.history.pushState(null, '', '/dashboard');
      }
      await refreshDashboardData();
    },
    [handleSettingsUpdated, refreshDashboardData]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-100">Dashboard</h1>
          <p className="text-xs text-gunmetal-muted mt-0.5">
            Headless Chromium engine health, rolling quota telemetry, API key usage, and live scrape verification.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refreshDashboardData()}
          disabled={refreshing}
          className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-slate-300 hover:text-white font-semibold transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh Telemetry'}</span>
        </button>
      </div>

      <EngineStatusCard
        settings={settings}
        engineUsage={{
          google: {
            ...engineUsage.google,
            hourlyLimit: settings.googleMaxRequestsPerHour,
            dailyLimit: settings.googleMaxRequestsPerDay,
          },
          kayak: {
            ...engineUsage.kayak,
            hourlyLimit: settings.kayakMaxRequestsPerHour,
            dailyLimit: settings.kayakMaxRequestsPerDay,
          },
        }}
        browserStats={browserStats}
        onSettingsUpdated={handleSettingsUpdated}
      />

      <ApiUsageCard usage={overallUsage} />

      <LiveTestScrapeCard
        globalPaused={settings.globalPaused}
        onScrapeCompleted={refreshDashboardData}
        preset={testScrapePreset}
        sectionRef={testScrapeRef}
      />

      <ScrapeLogsCard
        logs={logs}
        timeFormat={settings.timeFormat}
        onRefresh={refreshDashboardData}
        onLoadIntoTestScrape={handleLoadLogIntoTestScrape}
      />

      <OnboardingModal
        isOpen={onboardingOpen}
        launchContext="dashboard"
        activeStepId={activeOnboardingStep}
        settings={settings}
        timezone={timezone}
        keys={keys}
        passkeys={passkeys}
        onRefreshKeys={refreshKeys}
        onPasskeysUpdated={setPasskeys}
        onSettingsUpdated={handleSettingsUpdated}
        onStepChange={handleOnboardingStepChange}
        onDismiss={handleOnboardingFinish}
        onComplete={handleOnboardingFinish}
      />
    </div>
  );
}