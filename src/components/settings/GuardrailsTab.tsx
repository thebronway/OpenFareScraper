'use client';

import { useEffect, useState } from 'react';
import { Loader2, RotateCcw } from 'lucide-react';
import { DEFAULT_GUARDRAILS, type GuardrailValues } from './guardrails/guardrailsConfig';
import type { PublicScraperSettings } from '@/types';
import CircuitLifecycleCard from './guardrails/CircuitLifecycleCard';
import PacingDelaysCard from './guardrails/PacingDelaysCard';
import RateLimitsCard from './guardrails/RateLimitsCard';
import SettingsCard from './shared/SettingsCard';
import SettingsIntroBanner from './shared/SettingsIntroBanner';

interface Props {
  settings: PublicScraperSettings;
  onSettingsUpdated: (settings: PublicScraperSettings) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

function extractGuardrails(settings: PublicScraperSettings): GuardrailValues {
  return {
    googleMinJitterMs: settings.googleMinJitterMs,
    googleMaxJitterMs: settings.googleMaxJitterMs,
    googleSettleDelayMs: settings.googleSettleDelayMs,
    googleMaxRequestsPerHour: settings.googleMaxRequestsPerHour,
    googleMaxRequestsPerDay: settings.googleMaxRequestsPerDay,
    googleCooldownMinutes: settings.googleCooldownMinutes,
    kayakMinJitterMs: settings.kayakMinJitterMs ?? DEFAULT_GUARDRAILS.kayakMinJitterMs,
    kayakMaxJitterMs: settings.kayakMaxJitterMs ?? DEFAULT_GUARDRAILS.kayakMaxJitterMs,
    kayakSettleDelayMs: settings.kayakSettleDelayMs ?? DEFAULT_GUARDRAILS.kayakSettleDelayMs,
    kayakMaxRequestsPerHour:
      settings.kayakMaxRequestsPerHour ?? DEFAULT_GUARDRAILS.kayakMaxRequestsPerHour,
    kayakMaxRequestsPerDay:
      settings.kayakMaxRequestsPerDay ?? DEFAULT_GUARDRAILS.kayakMaxRequestsPerDay,
    kayakCooldownMinutes:
      settings.kayakCooldownMinutes ?? DEFAULT_GUARDRAILS.kayakCooldownMinutes,
    browserRecycleScrapes: settings.browserRecycleScrapes,
  };
}

const GUARDRAIL_TOAST_FORMATTERS: Record<
  keyof GuardrailValues,
  (value: number) => string
> = {
  googleMinJitterMs: (v) => `Google min jitter updated to ${v}ms`,
  googleMaxJitterMs: (v) => `Google max jitter updated to ${v}ms`,
  googleSettleDelayMs: (v) => `Google settle delay updated to ${v}ms`,
  googleMaxRequestsPerHour: (v) => `Google hourly request cap updated to ${v} / hr`,
  googleMaxRequestsPerDay: (v) => `Google daily request cap updated to ${v} / day`,
  googleCooldownMinutes: (v) => `Google circuit breaker cooldown updated to ${v} min`,
  kayakMinJitterMs: (v) => `KAYAK min jitter updated to ${v}ms`,
  kayakMaxJitterMs: (v) => `KAYAK max jitter updated to ${v}ms`,
  kayakSettleDelayMs: (v) => `KAYAK settle delay updated to ${v}ms`,
  kayakMaxRequestsPerHour: (v) => `KAYAK hourly request cap updated to ${v} / hr`,
  kayakMaxRequestsPerDay: (v) => `KAYAK daily request cap updated to ${v} / day`,
  kayakCooldownMinutes: (v) => `KAYAK circuit breaker cooldown updated to ${v} min`,
  browserRecycleScrapes: (v) => `Browser recycle threshold updated to ${v} scrapes`,
};

function diffSettingsPatch(
  current: GuardrailValues,
  next: Partial<GuardrailValues>
): Partial<GuardrailValues> {
  const patch: Partial<GuardrailValues> = {};
  for (const key of Object.keys(next) as Array<keyof GuardrailValues>) {
    const val = next[key];
    if (val !== undefined && Number(val) !== Number(current[key])) {
      patch[key] = Number(val);
    }
  }
  return patch;
}

export default function GuardrailsTab({
  settings,
  onSettingsUpdated,
  onNotify,
}: Props) {
  const [values, setValues] = useState<GuardrailValues>(() =>
    extractGuardrails(settings)
  );
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setValues(extractGuardrails(settings));
  }, [settings]);

  const savedGuardrails = extractGuardrails(settings);
  const isAlreadyDefault = (
    Object.keys(DEFAULT_GUARDRAILS) as Array<keyof GuardrailValues>
  ).every((key) => Number(values[key]) === DEFAULT_GUARDRAILS[key]);

  function handleFieldChange(key: keyof GuardrailValues, nextValue: number) {
    setValues((prev) => ({ ...prev, [key]: nextValue }));
  }

  async function patchGuardrails(
    patch: Partial<GuardrailValues>,
    successMessage: string
  ) {
    if (saving || Object.keys(patch).length === 0) return;
    setSaving(true);

    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });

      if (res.status === 401) {
        window.location.assign('/login?next=/settings/guardrails');
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setValues(extractGuardrails(settings));
        onNotify(data.error ?? 'Failed to save guardrail limits.', 'error');
        return;
      }

      onSettingsUpdated(data.settings);
      onNotify(successMessage, 'success');
    } catch {
      setValues(extractGuardrails(settings));
      onNotify('Network error saving guardrails.', 'error');
    } finally {
      setSaving(false);
    }
  }

  function handleFieldCommit(key: keyof GuardrailValues) {
    const nextVal = Number(values[key]);
    if (!Number.isFinite(nextVal)) {
      setValues((prev) => ({ ...prev, [key]: savedGuardrails[key] }));
      return;
    }
    const patch = diffSettingsPatch(savedGuardrails, { [key]: nextVal });
    if (Object.keys(patch).length === 0) return;
    void patchGuardrails(patch, GUARDRAIL_TOAST_FORMATTERS[key](nextVal));
  }

  function handleRestoreDefaults() {
    const patch = diffSettingsPatch(savedGuardrails, { ...DEFAULT_GUARDRAILS });
    if (Object.keys(patch).length === 0) return;
    setValues({ ...DEFAULT_GUARDRAILS });
    void patchGuardrails(patch, 'Default guardrail settings restored');
  }

  return (
    <div className="space-y-6 pt-2">
      <SettingsIntroBanner
        title="Anti-Bot Guardrails & Circuit Breaker Thresholds"
        description="Configure randomized human-like jitter, rolling API request quotas, automatic CAPTCHA/429 cooldown durations, and periodic Chromium profile recycling. Changes save automatically on blur or Enter."
      />

      <div className="space-y-6">
        <PacingDelaysCard
          values={values}
          disabled={saving}
          onChange={handleFieldChange}
          onCommit={handleFieldCommit}
        />

        <RateLimitsCard
          values={values}
          disabled={saving}
          onChange={handleFieldChange}
          onCommit={handleFieldCommit}
        />

        <CircuitLifecycleCard
          values={values}
          disabled={saving}
          onChange={handleFieldChange}
          onCommit={handleFieldCommit}
        />

        <SettingsCard className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-gunmetal-muted">
            Changes save automatically on blur or Enter and take effect on the next queued scrape.
          </p>

          <button
            type="button"
            onClick={handleRestoreDefaults}
            disabled={saving || isAlreadyDefault}
            className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-slate-300 hover:text-white font-semibold transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" />
            )}
            <span>Restore Defaults</span>
          </button>
        </SettingsCard>
      </div>
    </div>
  );
}