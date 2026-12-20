'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { useSyncTimeFormat } from '@/components/common/DateTimeProvider';
import FloatingToast from '@/components/common/FloatingToast';
import { SETTINGS_UPDATED_EVENT } from '@/components/Navbar';
import OnboardingModal from '@/components/onboarding/OnboardingModal';
import { useHeldEvents, useHeldValue } from '@/hooks/useHeldWhileOpen';
import { useToast } from '@/hooks/useToast';
import { useWizardUrlState } from '@/hooks/useWizardUrlState';
import type { AdminPasskeyRecord, AdminSessionRecord, ApiKeyRecord, PublicScraperSettings } from '@/types';
import { fetchLatestPublicSettings } from '@/utils/latestSettings';
import { arePublicSettingsEqual } from '@/utils/telemetryDiff';
import ConnectionsTab from './ConnectionsTab';
import DataTab from './DataTab';
import GeneralTab from './GeneralTab';
import GuardrailsTab from './GuardrailsTab';
import ScrapersTab from './ScrapersTab';
import SecurityTab from './SecurityTab';
import { DEFAULT_SETTINGS_TAB, normalizeSettingsTab, SETTINGS_TABS, type SettingsTabId } from './settingsTabs';

interface SettingsFormProps {
  initialTab?: SettingsTabId;
  initialSettings: PublicScraperSettings;
  initialKeys: ApiKeyRecord[];
  initialSessions: AdminSessionRecord[];
  initialPasskeys: AdminPasskeyRecord[];
  timezone: string;
}

export default function SettingsForm({
  initialTab = DEFAULT_SETTINGS_TAB,
  initialSettings,
  initialKeys,
  initialSessions,
  initialPasskeys,
  timezone,
}: SettingsFormProps) {
  const params = useParams<{ tab?: string }>();
  const resolvedTab = normalizeSettingsTab(params?.tab) ?? initialTab;

  const [settings, setSettings] = useState<PublicScraperSettings>(initialSettings);
  const [keys, setKeys] = useState<ApiKeyRecord[]>(initialKeys);
  const [sessions, setSessions] = useState<AdminSessionRecord[]>(initialSessions);
  const [passkeys, setPasskeys] = useState<AdminPasskeyRecord[]>(initialPasskeys);
  const [activeTab, setActiveTab] = useState<SettingsTabId>(resolvedTab);
  const {
    isOpen: showSetupWizard,
    activeStepId: wizardStepId,
    openWizard,
    setWizardStep,
    closeWizard,
  } = useWizardUrlState();
  const {
    toast,
    showToast,
    dismissToast,
    pauseToastTimer,
    resumeToastTimer,
  } = useToast();
  // While the wizard is open, the tabs behind it keep the settings from before
  // and the Navbar refresh waits, so the page behind does not redraw.
  const tabSettings = useHeldValue(settings, showSetupWizard);
  const dispatchHeldEvent = useHeldEvents(showSetupWizard);
  useSyncTimeFormat(tabSettings.timeFormat);

  useEffect(() => {
    setActiveTab(resolvedTab);
  }, [resolvedTab]);

  // Back and Forward restore this page with the settings from the earlier visit
  useEffect(() => {
    let cancelled = false;
    void fetchLatestPublicSettings().then((result) => {
      if (cancelled || result.kind !== 'ok') return;
      setSettings((prev) =>
        arePublicSettingsEqual(prev, result.settings) ? prev : result.settings
      );
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const segments = window.location.pathname.split('/').filter(Boolean);
      const tabSegment = segments[0] === 'settings' ? segments[1] : null;
      const next = normalizeSettingsTab(tabSegment) ?? DEFAULT_SETTINGS_TAB;
      setActiveTab(next);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleTabChange = (nextTab: SettingsTabId) => {
    if (nextTab === activeTab) return;
    setActiveTab(nextTab);
    if (typeof window !== 'undefined') {
      window.history.pushState(null, '', `/settings/${nextTab}`);
    }
  };

  const handleSettingsUpdated = useCallback(
    (nextSettings: PublicScraperSettings) => {
      setSettings(nextSettings);
      dispatchHeldEvent(SETTINGS_UPDATED_EVENT);
    },
    [dispatchHeldEvent]
  );

  const refreshKeys = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/keys', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.assign('/login?next=/settings/security');
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.keys)) {
          setKeys(data.keys);
        }
      }
    } catch {
      showToast('Failed to refresh API keys.', 'error');
    }
  }, [showToast]);

  const refreshSessions = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/sessions', { cache: 'no-store' });
      if (res.status === 401) {
        window.location.assign('/login?next=/settings/security');
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.sessions)) {
          setSessions(data.sessions);
        }
      }
    } catch {
      showToast('Failed to refresh active sessions.', 'error');
    }
  }, [showToast]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-100">Settings</h1>
        <p className="text-xs text-gunmetal-muted mt-0.5">
          Manage instance preferences, anti-bot scraper guardrails, admin credentials, and API keys.
        </p>
      </div>

      <div className="w-full bg-gunmetal-card p-4 sm:p-6 rounded-lg shadow-sm border border-gunmetal-border space-y-5 sm:space-y-6">
        <div
          role="tablist"
          aria-label="Settings sections"
          className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-0 bg-gunmetal-canvas/70 sm:bg-transparent border border-gunmetal-border sm:border-0 sm:border-b sm:border-gunmetal-border p-1.5 sm:p-0 rounded-lg sm:rounded-none"
        >
          {SETTINGS_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={`min-h-[44px] px-3 sm:px-4 py-2 sm:py-2.5 font-medium text-xs sm:text-sm rounded-md sm:rounded-none transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-gunmetal-border sm:bg-transparent sm:border-b-2 sm:border-slate-300 text-slate-100 font-semibold shadow-sm sm:shadow-none'
                  : 'text-gunmetal-muted hover:text-slate-300 hover:bg-gunmetal-card/60 sm:hover:bg-transparent'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === 'general' && (
          <GeneralTab
            settings={tabSettings}
            timezone={timezone}
            onSettingsUpdated={handleSettingsUpdated}
            onLaunchSetupWizard={() => openWizard('welcome')}
            onNotify={showToast}
          />
        )}

        {activeTab === 'connections' && (
          <ConnectionsTab
            settings={tabSettings}
            onSettingsUpdated={handleSettingsUpdated}
            onNotify={showToast}
          />
        )}

        {activeTab === 'scrapers' && (
          <ScrapersTab
            settings={tabSettings}
            onSettingsUpdated={handleSettingsUpdated}
            onNotify={showToast}
          />
        )}

        {activeTab === 'guardrails' && (
          <GuardrailsTab
            settings={tabSettings}
            onSettingsUpdated={handleSettingsUpdated}
            onNotify={showToast}
          />
        )}

        {activeTab === 'security' && (
          <SecurityTab
            settings={tabSettings}
            keys={keys}
            sessions={sessions}
            passkeys={passkeys}
            onRefreshKeys={refreshKeys}
            onRefreshSessions={refreshSessions}
            onSessionsUpdated={setSessions}
            onPasskeysUpdated={setPasskeys}
            onSettingsUpdated={handleSettingsUpdated}
            onNotify={showToast}
          />
        )}

        {activeTab === 'data' && (
          <DataTab
            settings={tabSettings}
            onImported={(updatedSettings) => {
              handleSettingsUpdated(updatedSettings);
              void refreshKeys();
            }}
            onNotify={showToast}
          />
        )}
      </div>

      <OnboardingModal
        isOpen={showSetupWizard}
        launchContext="settings"
        activeStepId={wizardStepId}
        settings={settings}
        timezone={timezone}
        keys={keys}
        passkeys={passkeys}
        onRefreshKeys={refreshKeys}
        onPasskeysUpdated={setPasskeys}
        onSettingsUpdated={handleSettingsUpdated}
        onStepChange={setWizardStep}
        onNavigateToSettingsTab={(tab) => {
          closeWizard();
          handleTabChange(tab);
        }}
        onDismiss={(updated) => {
          if (updated) handleSettingsUpdated(updated);
          closeWizard();
        }}
        onComplete={(updated) => {
          if (updated) handleSettingsUpdated(updated);
          closeWizard();
        }}
      />

      <FloatingToast
        toast={toast}
        onDismiss={dismissToast}
        onPause={pauseToastTimer}
        onResume={resumeToastTimer}
      />
    </div>
  );
}