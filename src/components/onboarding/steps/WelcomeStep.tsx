'use client';

import { Binary, Cpu, PlugZap, ShieldCheck } from 'lucide-react';

const HIGHLIGHTS = [
  {
    icon: Binary,
    accent: 'text-sky-400',
    title: 'Dual-Engine Google Flights & KAYAK',
    description:
      'Routes US/Canada searches to Google Flights and international searches to KAYAK, supporting one-way, round-trip, multi-airport (1–8), multi-date, and baggage filters.',
  },
  {
    icon: Cpu,
    accent: 'text-emerald-400',
    title: 'Independent Engine Guardrails',
    description:
      'Runs one search at a time inside a serial FIFO browser queue with separate Google and KAYAK jitter pacing, rolling quotas, and independent circuit breakers.',
  },
  {
    icon: ShieldCheck,
    accent: 'text-amber-400',
    title: 'Smart Failback & Provider Tiers',
    description:
      'Uses Google Flights’ native Basic Economy exclusion, automatically fails back to KAYAK when bags or filters are unavailable, and locks KAYAK Airlines Direct ON.',
  },
  {
    icon: PlugZap,
    accent: 'text-purple-400',
    title: 'Built for FlightSentry & Custom Apps',
    description:
      'Connects directly to FlightSentry or your own tools using secure, revocable API keys and dual-engine health telemetry.',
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
        Click <strong className="text-slate-100">Start Guided Setup</strong> below to restore an existing backup or walk through timezone, connections, guardrails, and FlightSentry API key setup.
      </div>
    </div>
  );
}