'use client';

import { ShieldAlert } from 'lucide-react';
import type { GuardrailValues } from './guardrailsConfig';
import SettingsCard from '../shared/SettingsCard';

interface Props {
  values: GuardrailValues;
  disabled: boolean;
  onChange: (key: keyof GuardrailValues, value: number) => void;
  onCommit: (key: keyof GuardrailValues) => void;
}

export default function CircuitLifecycleCard({
  values,
  disabled,
  onChange,
  onCommit,
}: Props) {
  return (
    <SettingsCard className="space-y-4">
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-amber-400 mt-0.5 flex-shrink-0" />
        <div>
          <h3 className="text-sm font-bold text-slate-100">
            Circuit Breaker &amp; Chromium Lifecycle
          </h3>
          <p className="text-xs text-gunmetal-muted mt-0.5">
            Configure independent automatic cooldown pauses when Google Flights or KAYAK trigger anti-bot defenses, plus shared Chromium browser context recycling.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-1">
        <div className="p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="guardrail-google-cooldown-minutes"
                className="text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                Google Cooldown (min)
              </label>
              <span className="text-[11px] font-mono text-gunmetal-muted">
                Default: 60 min
              </span>
            </div>
            <input
              id="guardrail-google-cooldown-minutes"
              type="number"
              min={1}
              max={1440}
              required
              disabled={disabled}
              value={values.googleCooldownMinutes}
              onChange={(e) =>
                onChange('googleCooldownMinutes', Number(e.target.value))
              }
              onBlur={() => onCommit('googleCooldownMinutes')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm font-mono focus:outline-none focus:border-slate-500 disabled:opacity-50"
            />
          </div>
          <p className="text-[11px] text-gunmetal-muted leading-relaxed">
            Pause duration for Google Flights after HTTP <code className="text-slate-300">429</code>/<code className="text-slate-300">403</code>, <code className="text-slate-300">/sorry/index</code>, or reCAPTCHA. KAYAK stays healthy during Google cooldown. Range: <span className="font-mono text-slate-300">1–1,440 min</span>.
          </p>
        </div>

        <div className="p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="guardrail-kayak-cooldown-minutes"
                className="text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                KAYAK Cooldown (min)
              </label>
              <span className="text-[11px] font-mono text-gunmetal-muted">
                Default: 90 min
              </span>
            </div>
            <input
              id="guardrail-kayak-cooldown-minutes"
              type="number"
              min={1}
              max={1440}
              required
              disabled={disabled}
              value={values.kayakCooldownMinutes}
              onChange={(e) =>
                onChange('kayakCooldownMinutes', Number(e.target.value))
              }
              onBlur={() => onCommit('kayakCooldownMinutes')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm font-mono focus:outline-none focus:border-slate-500 disabled:opacity-50"
            />
          </div>
          <p className="text-[11px] text-gunmetal-muted leading-relaxed">
            Pause duration for KAYAK after HTTP <code className="text-slate-300">429</code>/<code className="text-slate-300">403</code>, <code className="text-slate-300">sitecaptcha</code>, or PerimeterX/Akamai verification. Range: <span className="font-mono text-slate-300">1–1,440 min</span>.
          </p>
        </div>

        <div className="p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="guardrail-browser-recycle"
                className="text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                Browser Recycle (scrapes)
              </label>
              <span className="text-[11px] font-mono text-gunmetal-muted">
                Default: 100 scrapes
              </span>
            </div>
            <input
              id="guardrail-browser-recycle"
              type="number"
              min={10}
              max={1000}
              required
              disabled={disabled}
              value={values.browserRecycleScrapes}
              onChange={(e) =>
                onChange('browserRecycleScrapes', Number(e.target.value))
              }
              onBlur={() => onCommit('browserRecycleScrapes')}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm font-mono focus:outline-none focus:border-slate-500 disabled:opacity-50"
            />
          </div>
          <p className="text-[11px] text-gunmetal-muted leading-relaxed">
            Shared Chromium session threshold before relaunching the persistent context and pruning disk caches over 250 MB. Range: <span className="font-mono text-slate-300">10–1,000 scrapes</span>.
          </p>
        </div>
      </div>
    </SettingsCard>
  );
}