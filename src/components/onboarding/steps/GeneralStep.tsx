'use client';

import { RefreshCw } from 'lucide-react';
import OutboundProxyCard from '@/components/settings/general/OutboundProxyCard';
import SystemTimezoneCard from '@/components/settings/general/SystemTimezoneCard';
import SettingsCard from '@/components/settings/shared/SettingsCard';
import type { PublicScraperSettings } from '@/types';

interface Props {
  settings: PublicScraperSettings;
  timezone: string;
  onChange: (updated: PublicScraperSettings) => void;
  onSettingsSynced: (updated: PublicScraperSettings) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export default function GeneralStep({
  settings,
  timezone,
  onChange,
  onSettingsSynced,
  onNotify,
}: Props) {
  return (
    <div className="space-y-5">
      <SystemTimezoneCard
        timezone={timezone}
        timeFormat={settings.timeFormat}
        onTimeFormatChange={(next) =>
          onChange({
            ...settings,
            timeFormat: next,
          })
        }
        pauseWhenModalOpen={false}
      />

      <SettingsCard className="space-y-3">
        <div className="flex items-start gap-2.5">
          <RefreshCw className="w-4 h-4 text-sky-400 mt-0.5 flex-shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              Automatic Release &amp; Advisory Sync
            </h3>
            <p className="text-xs text-gunmetal-muted mt-0.5">
              Periodically checks GitHub every 24 hours for new OpenFareScraper releases and important upstream advisories.
            </p>
          </div>
        </div>

        <label className="min-h-[44px] sm:min-h-0 p-3 rounded-md bg-gunmetal-canvas border border-gunmetal-border flex items-start gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={settings.updateCheckEnabled}
            onChange={(e) =>
              onChange({
                ...settings,
                updateCheckEnabled: e.target.checked,
              })
            }
            className="w-4 h-4 mt-0.5 accent-slate-500 rounded cursor-pointer"
          />
          <span className="text-xs">
            <span className="font-semibold text-slate-200 block">
              Check GitHub for updates &amp; announcements every 24 hours
            </span>
            <span className="text-gunmetal-muted block mt-0.5">
              Read-only fetch to GitHub raw metadata. No telemetry or instance data is ever sent.
            </span>
          </span>
        </label>
      </SettingsCard>

      <OutboundProxyCard
        settings={settings}
        onSettingsUpdated={onSettingsSynced}
        onNotify={onNotify}
      />
    </div>
  );
}