'use client';

import { Info, Timer } from 'lucide-react';
import type { GuardrailValues } from './guardrailsConfig';
import SettingsCard from '../shared/SettingsCard';

interface Props {
  values: GuardrailValues;
  disabled: boolean;
  onChange: (key: keyof GuardrailValues, value: number) => void;
  onCommit: (key: keyof GuardrailValues) => void;
}

export default function PacingDelaysCard({
  values,
  disabled,
  onChange,
  onCommit,
}: Props) {
  return (
    <SettingsCard className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Timer className="w-4 h-4 text-sky-400 mt-0.5 flex-shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              Human Pacing &amp; Navigation Delays
            </h3>
            <p className="text-xs text-gunmetal-muted mt-0.5">
              Control randomized pre-navigation pauses and post-render settle waits so automated Chromium queries mimic natural browsing cadence.
            </p>
          </div>
        </div>

        <span className="inline-flex items-center px-2.5 py-0.5 rounded border text-xs font-mono font-semibold bg-sky-950/60 text-sky-300 border-sky-800/60">
          Serial FIFO Queue · Concurrency = 1
        </span>
      </div>

      <div className="p-3 rounded-lg bg-gunmetal-card/80 border border-gunmetal-border text-xs text-gunmetal-muted flex items-start gap-2.5">
        <Info className="w-4 h-4 text-sky-400 flex-shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          All incoming API and live test scrapes execute sequentially in arrival order (<code className="text-slate-300">concurrency = 1</code>). Before each navigation, Chromium sleeps for a random duration between <strong className="text-slate-200">Min Jitter</strong> and <strong className="text-slate-200">Max Jitter</strong> to prevent fixed-interval bot fingerprinting.
        </p>
      </div>

      <div className="space-y-4 pt-1">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded border text-[11px] font-semibold bg-sky-950/60 text-sky-300 border-sky-800/60">
              Google Flights
            </span>
            <span className="text-[11px] text-gunmetal-muted">
              Pre-navigation jitter &amp; hydrated UI settle window
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="guardrail-google-min-jitter"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-300"
                  >
                    Min Jitter (ms)
                  </label>
                  <span className="text-[11px] font-mono text-gunmetal-muted">
                    Default: 4000ms
                  </span>
                </div>
                <input
                  id="guardrail-google-min-jitter"
                  type="number"
                  min={500}
                  max={60000}
                  required
                  disabled={disabled}
                  value={values.googleMinJitterMs}
                  onChange={(e) =>
                    onChange('googleMinJitterMs', Number(e.target.value))
                  }
                  onBlur={() => onCommit('googleMinJitterMs')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm font-mono focus:outline-none focus:border-slate-500 disabled:opacity-50"
                />
              </div>
              <p className="text-[11px] text-gunmetal-muted leading-relaxed">
                Minimum randomized delay before navigating to Google Flights. Range: <span className="font-mono text-slate-300">500–60,000 ms</span>.
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="guardrail-google-max-jitter"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-300"
                  >
                    Max Jitter (ms)
                  </label>
                  <span className="text-[11px] font-mono text-gunmetal-muted">
                    Default: 9000ms
                  </span>
                </div>
                <input
                  id="guardrail-google-max-jitter"
                  type="number"
                  min={500}
                  max={120000}
                  required
                  disabled={disabled}
                  value={values.googleMaxJitterMs}
                  onChange={(e) =>
                    onChange('googleMaxJitterMs', Number(e.target.value))
                  }
                  onBlur={() => onCommit('googleMaxJitterMs')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm font-mono focus:outline-none focus:border-slate-500 disabled:opacity-50"
                />
              </div>
              <p className="text-[11px] text-gunmetal-muted leading-relaxed">
                Upper bound for Google Flights jitter (must be &ge; Min Jitter). Range: <span className="font-mono text-slate-300">500–120,000 ms</span>.
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="guardrail-google-settle-delay"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-300"
                  >
                    Settle Delay (ms)
                  </label>
                  <span className="text-[11px] font-mono text-gunmetal-muted">
                    Default: 2500ms
                  </span>
                </div>
                <input
                  id="guardrail-google-settle-delay"
                  type="number"
                  min={500}
                  max={30000}
                  required
                  disabled={disabled}
                  value={values.googleSettleDelayMs}
                  onChange={(e) =>
                    onChange('googleSettleDelayMs', Number(e.target.value))
                  }
                  onBlur={() => onCommit('googleSettleDelayMs')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm font-mono focus:outline-none focus:border-slate-500 disabled:opacity-50"
                />
              </div>
              <p className="text-[11px] text-gunmetal-muted leading-relaxed">
                Post-load wait so Google Flights fares and multi-stop expansions settle. Range: <span className="font-mono text-slate-300">500–30,000 ms</span>.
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
              Independent pacing for KAYAK multi-date windows &amp; failback searches
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="guardrail-kayak-min-jitter"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-300"
                  >
                    Min Jitter (ms)
                  </label>
                  <span className="text-[11px] font-mono text-gunmetal-muted">
                    Default: 5000ms
                  </span>
                </div>
                <input
                  id="guardrail-kayak-min-jitter"
                  type="number"
                  min={500}
                  max={60000}
                  required
                  disabled={disabled}
                  value={values.kayakMinJitterMs}
                  onChange={(e) =>
                    onChange('kayakMinJitterMs', Number(e.target.value))
                  }
                  onBlur={() => onCommit('kayakMinJitterMs')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm font-mono focus:outline-none focus:border-slate-500 disabled:opacity-50"
                />
              </div>
              <p className="text-[11px] text-gunmetal-muted leading-relaxed">
                Minimum randomized delay before navigating to KAYAK or failing back from Google. Range: <span className="font-mono text-slate-300">500–60,000 ms</span>.
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="guardrail-kayak-max-jitter"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-300"
                  >
                    Max Jitter (ms)
                  </label>
                  <span className="text-[11px] font-mono text-gunmetal-muted">
                    Default: 12000ms
                  </span>
                </div>
                <input
                  id="guardrail-kayak-max-jitter"
                  type="number"
                  min={500}
                  max={120000}
                  required
                  disabled={disabled}
                  value={values.kayakMaxJitterMs}
                  onChange={(e) =>
                    onChange('kayakMaxJitterMs', Number(e.target.value))
                  }
                  onBlur={() => onCommit('kayakMaxJitterMs')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm font-mono focus:outline-none focus:border-slate-500 disabled:opacity-50"
                />
              </div>
              <p className="text-[11px] text-gunmetal-muted leading-relaxed">
                Upper bound for KAYAK jitter (must be &ge; Min Jitter). Range: <span className="font-mono text-slate-300">500–120,000 ms</span>.
              </p>
            </div>

            <div className="p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="guardrail-kayak-settle-delay"
                    className="text-xs font-semibold uppercase tracking-wider text-slate-300"
                  >
                    Settle Delay (ms)
                  </label>
                  <span className="text-[11px] font-mono text-gunmetal-muted">
                    Default: 3500ms
                  </span>
                </div>
                <input
                  id="guardrail-kayak-settle-delay"
                  type="number"
                  min={500}
                  max={30000}
                  required
                  disabled={disabled}
                  value={values.kayakSettleDelayMs}
                  onChange={(e) =>
                    onChange('kayakSettleDelayMs', Number(e.target.value))
                  }
                  onBlur={() => onCommit('kayakSettleDelayMs')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                  }}
                  className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 text-sm font-mono focus:outline-none focus:border-slate-500 disabled:opacity-50"
                />
              </div>
              <p className="text-[11px] text-gunmetal-muted leading-relaxed">
                Extra settle window after KAYAK&apos;s <code className="text-slate-300">/flights/poll</code> JSON stream finishes. Range: <span className="font-mono text-slate-300">500–30,000 ms</span>.
              </p>
            </div>
          </div>
        </div>
      </div>
    </SettingsCard>
  );
}