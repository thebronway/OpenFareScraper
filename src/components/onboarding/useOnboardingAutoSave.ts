'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { PublicScraperSettings } from '@/types';

interface UseOnboardingAutoSaveParams {
  isOpen: boolean;
  settings: PublicScraperSettings | null;
  onSettingsUpdated: (updated: PublicScraperSettings) => void;
  showFeedback: (message: string, type?: 'success' | 'error') => void;
}

const AUTO_SAVE_KEYS = [
  'googleMinJitterMs',
  'googleMaxJitterMs',
  'googleSettleDelayMs',
  'googleMaxRequestsPerHour',
  'googleMaxRequestsPerDay',
  'googleCooldownMinutes',
  'kayakMinJitterMs',
  'kayakMaxJitterMs',
  'kayakSettleDelayMs',
  'kayakMaxRequestsPerHour',
  'kayakMaxRequestsPerDay',
  'kayakCooldownMinutes',
  'scraperRoutingMode',
  'googleFailbackToKayak',
  'kayakAllowMajorOtas',
  'kayakAllowOtherOtas',
  'browserRecycleScrapes',
  'updateCheckEnabled',
  'onboardingCompleted',
  'timeFormat',
] as const;

type AutoSaveKey = (typeof AUTO_SAVE_KEYS)[number];
type SettingsPatch = Partial<Pick<PublicScraperSettings, AutoSaveKey>>;

function diffAutoSavePatch(
  prev: PublicScraperSettings | null,
  next: PublicScraperSettings
): SettingsPatch {
  const patch: SettingsPatch = {};
  for (const key of AUTO_SAVE_KEYS) {
    if (!prev || prev[key] !== next[key]) {
      (patch as Record<string, unknown>)[key] = next[key];
    }
  }
  return patch;
}

function areAutoSaveFieldsEqual(
  a: PublicScraperSettings | null,
  b: PublicScraperSettings | null
): boolean {
  if (!a || !b) return a === b;
  return AUTO_SAVE_KEYS.every((key) => a[key] === b[key]);
}

export function useOnboardingAutoSave({
  isOpen,
  settings,
  onSettingsUpdated,
  showFeedback,
}: UseOnboardingAutoSaveParams) {
  const [draftSettings, setDraftSettings] = useState<PublicScraperSettings | null>(
    settings
  );
  const [isNavigating, setIsNavigating] = useState(false);

  const isAutoSavingRef = useRef(false);
  const lastPersistedSettingsRef = useRef<PublicScraperSettings | null>(settings);
  const lastServerSettingsRef = useRef<PublicScraperSettings | null>(settings);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncFromSettings = useCallback((nextSettings: PublicScraperSettings | null) => {
    if (!nextSettings) return;
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    setDraftSettings(nextSettings);
    lastPersistedSettingsRef.current = nextSettings;
    lastServerSettingsRef.current = nextSettings;
  }, []);

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, []);

  const persistSettings = useCallback(
    async (
      updated: PublicScraperSettings,
      options?: { mode?: 'background' | 'navigation'; toastMessage?: string }
    ): Promise<boolean> => {
      const mode = options?.mode ?? 'background';
      const prev = lastPersistedSettingsRef.current;
      const patch = diffAutoSavePatch(prev, updated);

      if (prev && Object.keys(patch).length === 0) {
        if (mode === 'navigation' && lastServerSettingsRef.current) {
          onSettingsUpdated(lastServerSettingsRef.current);
        }
        return true;
      }

      if (mode === 'navigation') {
        setIsNavigating(true);
      } else {
        isAutoSavingRef.current = true;
      }

      try {
        const res = await fetch('/api/admin/settings', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });

        if (res.status === 401) {
          window.location.assign('/login?next=%2Fdashboard%3Fwizard%3Dwelcome');
          return false;
        }

        const data = await res.json().catch(() => ({}));
        if (res.ok && data.settings) {
          const savedServer = data.settings as PublicScraperSettings;
          lastServerSettingsRef.current = savedServer;
          lastPersistedSettingsRef.current = {
            ...updated,
            connectionMode: savedServer.connectionMode,
            connections: savedServer.connections,
            updatedAt: savedServer.updatedAt,
          };

          if (mode === 'navigation') {
            onSettingsUpdated(savedServer);
          }
          if (options?.toastMessage) {
            showFeedback(options.toastMessage, 'success');
          }
          return true;
        }

        const errMsg = data.error || 'Failed to save settings.';
        showFeedback(errMsg, 'error');
        return false;
      } catch (err) {
        showFeedback(
          err instanceof Error ? err.message : 'Network error saving settings.',
          'error'
        );
        return false;
      } finally {
        if (mode === 'navigation') {
          setIsNavigating(false);
        } else {
          isAutoSavingRef.current = false;
        }
      }
    },
    [onSettingsUpdated, showFeedback]
  );

  // Debounced background auto-save for modified wizard fields
  useEffect(() => {
    if (!isOpen || !draftSettings) return;
    if (areAutoSaveFieldsEqual(draftSettings, lastPersistedSettingsRef.current)) return;

    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = setTimeout(() => {
      void persistSettings(draftSettings, { mode: 'background' });
    }, 500);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [isOpen, draftSettings, persistSettings]);

  const flushPendingChanges = useCallback(async (): Promise<boolean> => {
    if (!draftSettings) return true;
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (areAutoSaveFieldsEqual(draftSettings, lastPersistedSettingsRef.current)) {
      if (lastServerSettingsRef.current) {
        onSettingsUpdated(lastServerSettingsRef.current);
      }
      return true;
    }
    return persistSettings(draftSettings, { mode: 'navigation' });
  }, [draftSettings, onSettingsUpdated, persistSettings]);

  const markOnboardingCompleted = useCallback(async (): Promise<
    PublicScraperSettings | undefined
  > => {
    if (!draftSettings) return undefined;
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const finalized: PublicScraperSettings = {
      ...draftSettings,
      onboardingCompleted: true,
    };
    const ok = await persistSettings(finalized, { mode: 'navigation' });
    return ok ? lastServerSettingsRef.current ?? finalized : draftSettings;
  }, [draftSettings, persistSettings]);

  return {
    draftSettings,
    setDraftSettings,
    isNavigating,
    lastPersistedSettingsRef: lastServerSettingsRef,
    syncFromSettings,
    flushPendingChanges,
    markOnboardingCompleted,
  };
}