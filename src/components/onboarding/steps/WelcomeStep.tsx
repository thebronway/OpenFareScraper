'use client';

import { Binary, Cpu, PlugZap, ShieldCheck } from 'lucide-react';

const HIGHLIGHTS = [
  {
    icon: Binary,
    accent: 'text-sky-400',
    title: 'Direct Google Flights Searches',
    description:
      'Checks single airports or multi-airport metro areas (up to 8 airports at once) across all cabin classes and multi-stop connections.',
  },
  {
    icon: Cpu,
    accent: 'text-emerald-400',
    title: 'Paced Headless Browser',
    description:
      'Runs one search at a time with randomized human-like pauses, daily rate limits, and automatic browser restarts to stay under the radar.',
  },
  {
    icon: ShieldCheck,
    accent: 'text-amber-400',
    title: 'Basic vs. Standard Fare Filtering',
    description:
      'Uses Google Flights’ built-in Basic Economy exclusion so Standard fare checks accurately skip restrictive Basic tickets.',
  },
  {
    icon: PlugZap,
    accent: 'text-purple-400',
    title: 'Built for FlightSentry & Custom Apps',
    description:
      'Connects directly to FlightSentry or your own tools using secure, revocable API keys.',
  },
];

export default function WelcomeStep() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {HIGHLIGHTS.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="p-4 rounded-xl bg-gunmetal-canvas/60 border border-gunmetal-border space-y-2"
            >
              <div className="flex items-center gap-2">
                <Icon className={`w-4 h-4 flex-shrink-0 ${item.accent}`} />
                <h3 className="text-sm font-bold text-slate-100">{item.title}</h3>
              </div>
              <p className="text-xs text-gunmetal-muted leading-relaxed">
                {item.description}
              </p>
            </div>
          );
        })}
      </div>

      <div className="p-3.5 rounded-lg bg-gunmetal-canvas/40 border border-gunmetal-border text-xs text-slate-300 leading-relaxed">
        Click <strong className="text-slate-100">Start Guided Setup</strong> below to restore an existing backup or walk through timezone, proxy, guardrails, and FlightSentry API key setup.
      </div>
    </div>
  );
}