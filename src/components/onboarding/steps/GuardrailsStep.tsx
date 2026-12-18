'use client';

import CircuitLifecycleCard from '@/components/settings/guardrails/CircuitLifecycleCard';
import type { GuardrailValues } from '@/components/settings/guardrails/guardrailsConfig';
import PacingDelaysCard from '@/components/settings/guardrails/PacingDelaysCard';
import RateLimitsCard from '@/components/settings/guardrails/RateLimitsCard';
import type { PublicScraperSettings } from '@/types';

interface Props {
  settings: PublicScraperSettings;
  onChange: (updated: PublicScraperSettings) => void;
}

export default function GuardrailsStep({ settings, onChange }: Props) {
  const values: GuardrailValues = {
    googleMinJitterMs: settings.googleMinJitterMs,
    googleMaxJitterMs: settings.googleMaxJitterMs,
    googleSettleDelayMs: settings.googleSettleDelayMs,
    googleMaxRequestsPerHour: settings.googleMaxRequestsPerHour,
    googleMaxRequestsPerDay: settings.googleMaxRequestsPerDay,
    googleCooldownMinutes: settings.googleCooldownMinutes,
    kayakMinJitterMs: settings.kayakMinJitterMs,
    kayakMaxJitterMs: settings.kayakMaxJitterMs,
    kayakSettleDelayMs: settings.kayakSettleDelayMs,
    kayakMaxRequestsPerHour: settings.kayakMaxRequestsPerHour,
    kayakMaxRequestsPerDay: settings.kayakMaxRequestsPerDay,
    kayakCooldownMinutes: settings.kayakCooldownMinutes,
    browserRecycleScrapes: settings.browserRecycleScrapes,
  };

  const handleFieldChange = (key: keyof GuardrailValues, nextValue: number) => {
    onChange({
      ...settings,
      [key]: nextValue,
    });
  };

  return (
    <div className="space-y-5">
      <PacingDelaysCard
        values={values}
        disabled={false}
        onChange={handleFieldChange}
        onCommit={() => {}}
      />

      <RateLimitsCard
        values={values}
        disabled={false}
        onChange={handleFieldChange}
        onCommit={() => {}}
      />

      <CircuitLifecycleCard
        values={values}
        disabled={false}
        onChange={handleFieldChange}
        onCommit={() => {}}
      />
    </div>
  );
}