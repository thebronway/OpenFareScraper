'use client';

import { Gauge } from 'lucide-react';
import type { GuardrailValues } from './guardrailsConfig';
import SettingsCard from '../shared/SettingsCard';

interface Props {
  values: GuardrailValues;
  disabled: boolean;
  onChange: (key: keyof GuardrailValues, value: number) => void;
  onCommit: (key: keyof GuardrailValues) => void;
}

export default function RateLimitsCard({
  values,
  disabled,
  onChange,
  onCommit,
}: Props) {
  return (
    <SettingsCard className="space-y-4">
      <div className="flex items-start gap-2.5">
        <Gauge className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
        <div>
          <h3 className="text-sm font-bold text-slate-100">
            Rolling Request Rate Caps
          </h3>
          <p className="text-xs text-gunmetal-muted mt-0.5">
            Enforce hard sliding-window scrape ceilings across all API keys and live test scrapes to protect your egress IP from upstream throttling.
          </p>
        </div>
      </div>

      <div className="space-y-4 pt-1">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded border text-[11px] font-semibold bg-sky-950/60 text-sky-300 border-sky-800/60">
              Google Flights
            </span>
            <span className="text-[11px] text-gunmetal-muted">
              Independent Google Flights rolling ceilings
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="guardrail-google-hourly-cap"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-300"
                  >
                    Hourly Request Cap
                  </label>
                  <span className="text-[11px] font-mono text-gunmetal-muted">
                    Default: 20 / hr
                  </span>
                </div>
                <input
                  id="guardrail-google-hourly-cap"
                  type="number"
                  min={1}
                  max={500}
                  required
                  disabled={disabled}
                  value={values.googleMaxRequestsPerHour}
                  onChange={(e) =>
                    onChange('googleMaxRequestsPerHour', Number(e.target.value))
                  }
                  onBlur={() => onCommit('googleMaxRequestsPerHour')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm font-mono focus:outline-none focus:border-slate-500 disabled:opacity-50"
                />
              </div>
              <p className="text-[11px] text-gunmetal-muted leading-relaxed">
                Maximum completed Google Flights scrapes in any rolling 60-minute window. Range: <span className="font-mono text-slate-300">1–500</span>.
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="guardrail-google-daily-cap"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-300"
                  >
                    Daily Request Cap
                  </label>
                  <span className="text-[11px] font-mono text-gunmetal-muted">
                    Default: 150 / day
                  </span>
                </div>
                <input
                  id="guardrail-google-daily-cap"
                  type="number"
                  min={1}
                  max={5000}
                  required
                  disabled={disabled}
                  value={values.googleMaxRequestsPerDay}
                  onChange={(e) =>
                    onChange('googleMaxRequestsPerDay', Number(e.target.value))
                  }
                  onBlur={() => onCommit('googleMaxRequestsPerDay')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm font-mono focus:outline-none focus:border-slate-500 disabled:opacity-50"
                />
              </div>
              <p className="text-[11px] text-gunmetal-muted leading-relaxed">
                Maximum completed Google Flights scrapes in any rolling 24-hour window (&ge; Hourly Cap). Range: <span className="font-mono text-slate-300">1–5,000</span>.
              </p>
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-gunmetal-border/70 space-y-2">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded border text-[11px] font-semibold bg-amber-950/60 text-amber-300 border-amber-800/60">
              KAYAK
            </span>
            <span className="text-[11px] text-gunmetal-muted">
              Independent KAYAK rolling ceilings
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="guardrail-kayak-hourly-cap"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-300"
                  >
                    Hourly Request Cap
                  </label>
                  <span className="text-[11px] font-mono text-gunmetal-muted">
                    Default: 15 / hr
                  </span>
                </div>
                <input
                  id="guardrail-kayak-hourly-cap"
                  type="number"
                  min={1}
                  max={500}
                  required
                  disabled={disabled}
                  value={values.kayakMaxRequestsPerHour}
                  onChange={(e) =>
                    onChange('kayakMaxRequestsPerHour', Number(e.target.value))
                  }
                  onBlur={() => onCommit('kayakMaxRequestsPerHour')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm font-mono focus:outline-none focus:border-slate-500 disabled:opacity-50"
                />
              </div>
              <p className="text-[11px] text-gunmetal-muted leading-relaxed">
                Maximum completed KAYAK scrapes in any rolling 60-minute window. Range: <span className="font-mono text-slate-300">1–500</span>.
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="guardrail-kayak-daily-cap"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-300"
                  >
                    Daily Request Cap
                  </label>
                  <span className="text-[11px] font-mono text-gunmetal-muted">
                    Default: 100 / day
                  </span>
                </div>
                <input
                  id="guardrail-kayak-daily-cap"
                  type="number"
                  min={1}
                  max={5000}
                  required
                  disabled={disabled}
                  value={values.kayakMaxRequestsPerDay}
                  onChange={(e) =>
                    onChange('kayakMaxRequestsPerDay', Number(e.target.value))
                  }
                  onBlur={() => onCommit('kayakMaxRequestsPerDay')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm font-mono focus:outline-none focus:border-slate-500 disabled:opacity-50"
                />
              </div>
              <p className="text-[11px] text-gunmetal-muted leading-relaxed">
                Maximum completed KAYAK scrapes in any rolling 24-hour window (&ge; Hourly Cap). Range: <span className="font-mono text-slate-300">1–5,000</span>.
              </p>
            </div>
          </div>
        </div>
      </div>
    </SettingsCard>
  );
}