'use client';

import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { PublicScraperSettings, TimeFormat } from '@/types';
import AppVersionSupportCard from './general/AppVersionSupportCard';
import OutboundProxyCard from './general/OutboundProxyCard';
import SystemTimezoneCard from './general/SystemTimezoneCard';
import SettingsCard from './shared/SettingsCard';
import SettingsIntroBanner from './shared/SettingsIntroBanner';

interface Props {
  settings: PublicScraperSettings;
  timezone: string;
  onSettingsUpdated: (settings: PublicScraperSettings) => void;
  onLaunchSetupWizard: () => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export default function GeneralTab({
  settings,
  timezone,
  onSettingsUpdated,
  onLaunchSetupWizard,
  onNotify,
}: Props) {
  const [savingTimeFormat, setSavingTimeFormat] = useState(false);

  const handleTimeFormatChange = async (nextFormat: TimeFormat) => {
    if (savingTimeFormat || nextFormat === settings.timeFormat) return;
    setSavingTimeFormat(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ timeFormat: nextFormat }),
      });
      if (res.status === 401) {
        window.location.assign('/login?next=/settings/general');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify(data.error || 'Failed to update time display format.', 'error');
        return;
      }
      onSettingsUpdated(data.settings);
      onNotify(
        `Time display format set to ${nextFormat === '24h' ? '24-Hour' : '12-Hour (AM/PM)'}`,
        'success'
      );
    } catch {
      onNotify('Network error updating time display format.', 'error');
    } finally {
      setSavingTimeFormat(false);
    }
  };

  return (
    <div className="space-y-6 pt-2">
      <SettingsIntroBanner
        title="Instance Preferences & Network Routing"
        description="View application build metadata, monitor the configured container timezone, and configure an optional outbound proxy for Chromium scrapes."
      />

      <AppVersionSupportCard
        settings={settings}
        onSettingsUpdated={onSettingsUpdated}
        onNotify={onNotify}
      />

      <SystemTimezoneCard
        timezone={timezone}
        timeFormat={settings.timeFormat}
        timeFormatDisabled={savingTimeFormat}
        onTimeFormatChange={(next) => void handleTimeFormatChange(next)}
      />

      <OutboundProxyCard
        settings={settings}
        onSettingsUpdated={onSettingsUpdated}
        onNotify={onNotify}
      />

      <SettingsCard className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Sparkles className="w-4 h-4 text-sky-400 mt-0.5 flex-shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              Instance Setup Wizard
            </h3>
            <p className="text-xs text-gunmetal-muted mt-0.5 leading-relaxed">
              Re-launch the guided 6-step setup wizard to restore a backup, review anti-bot guardrails, or copy your FlightSentry connection details.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onLaunchSetupWizard}
          className="self-start sm:self-center flex-shrink-0 min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-slate-200 hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 text-sky-400" />
          <span>Launch Setup Wizard</span>
        </button>
      </SettingsCard>
    </div>
  );
}