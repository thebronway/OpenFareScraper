'use client';

import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { isAnyModalOpen, subscribeModalState } from '@/components/common/modalState';
import SettingsCard from '../shared/SettingsCard';

interface Props {
  timezone: string;
  pauseWhenModalOpen?: boolean;
}

function formatConfiguredClock(timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(new Date());
  } catch {
    return new Date().toUTCString();
  }
}

export default function SystemTimezoneCard({
  timezone,
  pauseWhenModalOpen = true,
}: Props) {
  const [currentTime, setCurrentTime] = useState<string>(() =>
    formatConfiguredClock(timezone)
  );

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;

    const tick = () => {
      setCurrentTime(formatConfiguredClock(timezone));
    };

    const syncTimer = (modalOpen: boolean) => {
      if (pauseWhenModalOpen && modalOpen) {
        if (interval) {
          clearInterval(interval);
          interval = null;
        }
        return;
      }

      tick();
      if (!interval) {
        interval = setInterval(tick, 1000);
      }
    };

    syncTimer(isAnyModalOpen());
    const unsubscribe = subscribeModalState(syncTimer);

    return () => {
      unsubscribe();
      if (interval) clearInterval(interval);
    };
  }, [timezone, pauseWhenModalOpen]);

  return (
    <SettingsCard className="space-y-3">
      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
        <Clock className="w-4 h-4 text-slate-400" />
        <span>Application Timezone &amp; Environment Time</span>
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
        <div className="p-3 rounded-md bg-gunmetal-canvas border border-gunmetal-border">
          <span className="text-[11px] font-semibold text-gunmetal-muted block uppercase tracking-wider">
            Configured Timezone
          </span>
          <span className="text-sm font-bold text-slate-100 font-mono mt-0.5 block">
            {timezone}
          </span>
          <span className="text-[10px] text-gunmetal-muted block mt-1">
            Set via Docker container <code className="text-slate-300">TZ</code> environment variable.
          </span>
        </div>

        <div className="p-3 rounded-md bg-gunmetal-canvas border border-gunmetal-border">
          <span className="text-[11px] font-semibold text-gunmetal-muted block uppercase tracking-wider">
            Current Configured Time
          </span>
          <span
            suppressHydrationWarning
            className="text-sm font-bold text-sky-400 font-mono mt-0.5 block"
          >
            {currentTime}
          </span>
          <span className="text-[10px] text-gunmetal-muted block mt-1">
            Synchronized reference time used for Chromium browser context and logs.
          </span>
        </div>
      </div>
    </SettingsCard>
  );
}