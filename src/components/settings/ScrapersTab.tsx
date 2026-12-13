'use client';

import { useState } from 'react';
import { AlertTriangle, ArrowRightLeft, Lock, Route, ShieldCheck, Store } from 'lucide-react';
import type { PublicScraperSettings, ScraperRoutingMode } from '@/types';
import SettingsCard from './shared/SettingsCard';
import SettingsIntroBanner from './shared/SettingsIntroBanner';

interface Props {
  settings: PublicScraperSettings;
  onSettingsUpdated: (settings: PublicScraperSettings) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const ROUTING_MODE_OPTIONS: Array<{
  value: ScraperRoutingMode;
  label: string;
  badge?: string;
  description: string;
}> = [
  {
    value: 'us_ca_google_else_kayak',
    label: 'US & Canada → Google Flights, International → KAYAK',
    badge: 'Default',
    description:
      'Uses Google Flights on US, US-territory, and Canada routes where native "Exclude Basic Economy" is supported; routes all other origins/destinations to KAYAK.',
  },
  {
    value: 'google_only',
    label: 'Google Flights Only',
    description:
      'Routes all searches to Google Flights first. If Google-to-KAYAK failback is enabled below, unsupported routes or cooldowns can still fail over to KAYAK.',
  },
  {
    value: 'kayak_only',
    label: 'KAYAK Only',
    description:
      'Routes all searches directly to KAYAK with native flexible multi-date windows, carry-on/checked bag filters, and booking provider tier filtering.',
  },
  {
    value: 'both',
    label: 'Both Engines (Sequential + Merged)',
    description:
      'Runs Google Flights and KAYAK sequentially inside the FIFO queue with jitter, then merges and deduplicates identical physical flights.',
  },
];

export default function ScrapersTab({
  settings,
  onSettingsUpdated,
  onNotify,
}: Props) {
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const routingMode: ScraperRoutingMode =
    settings.scraperRoutingMode ?? 'us_ca_google_else_kayak';
  const googleFailbackToKayak = settings.googleFailbackToKayak ?? true;
  const kayakAllowMajorOtas = settings.kayakAllowMajorOtas ?? false;
  const kayakAllowOtherOtas = settings.kayakAllowOtherOtas ?? false;

  async function patchScraperSetting(
    key: string,
    payload: Record<string, unknown>,
    successMessage: string
  ) {
    if (savingKey !== null) return;
    setSavingKey(key);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.status === 401) {
        window.location.assign('/login?next=/settings/scrapers');
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify(data.error ?? 'Failed to save scraper setting.', 'error');
        return;
      }

      onSettingsUpdated(data.settings);
      onNotify(successMessage, 'success');
    } catch {
      onNotify('Network error saving scraper settings.', 'error');
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className="space-y-6 pt-2">
      <SettingsIntroBanner
        title="Dual-Engine Routing, Failback & KAYAK Booking Providers"
        description="Control how OpenFareScraper routes requests between Google Flights and KAYAK, configure automatic capability and cooldown failback, and choose which KAYAK booking provider tiers are eligible. Changes save immediately."
      />

      {/* Routing Mode */}
      <SettingsCard className="space-y-4">
        <div className="flex items-start gap-2.5">
          <Route className="w-4 h-4 text-sky-400 mt-0.5 flex-shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              Scraper Routing Mode
            </h3>
            <p className="text-xs text-gunmetal-muted mt-0.5">
              Select the default engine routing policy used when requests do not specify an explicit <code className="text-slate-300">provider</code> override.
            </p>
          </div>
        </div>

        <div
          role="radiogroup"
          aria-label="Scraper routing mode"
          className="grid grid-cols-1 md:grid-cols-2 gap-3"
        >
          {ROUTING_MODE_OPTIONS.map((option) => {
            const active = routingMode === option.value;
            return (
              <label
                key={option.value}
                className={`min-h-[44px] p-3.5 rounded-lg border flex items-start gap-3 transition-colors cursor-pointer select-none ${
                  active
                    ? 'bg-gunmetal-border/70 border-slate-500 text-slate-100 shadow-sm'
                    : 'bg-gunmetal-card/70 border-gunmetal-border text-slate-300 hover:border-slate-600'
                } ${savingKey !== null ? 'opacity-60 pointer-events-none' : ''}`}
              >
                <input
                  type="radio"
                  name="scraperRoutingMode"
                  value={option.value}
                  checked={active}
                  disabled={savingKey !== null}
                  onChange={() =>
                    void patchScraperSetting(
                      'scraperRoutingMode',
                      { scraperRoutingMode: option.value },
                      `Routing mode set to ${option.label}`
                    )
                  }
                  className="w-4 h-4 mt-0.5 accent-slate-500 cursor-pointer flex-shrink-0"
                />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs sm:text-sm font-semibold text-slate-100">
                      {option.label}
                    </span>
                    {option.badge && (
                      <span className="px-2 py-0.5 rounded border text-[10px] font-semibold bg-sky-950/60 text-sky-300 border-sky-800/60">
                        {option.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-gunmetal-muted leading-relaxed">
                    {option.description}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
      </SettingsCard>

      {/* Unified Capability & Cooldown Failback */}
      <SettingsCard className="space-y-3.5">
        <div className="flex items-start gap-2.5">
          <ArrowRightLeft className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              Unified Google-to-KAYAK Failback
            </h3>
            <p className="text-xs text-gunmetal-muted mt-0.5">
              Automatically fail back to KAYAK whenever Google Flights cannot satisfy a request&apos;s fare or baggage filters, or is temporarily in circuit-breaker cooldown while KAYAK is healthy.
            </p>
          </div>
        </div>

        <label className="min-h-[44px] sm:min-h-0 p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex items-start gap-3 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={googleFailbackToKayak}
            disabled={savingKey !== null}
            onChange={(e) =>
              void patchScraperSetting(
                'googleFailbackToKayak',
                { googleFailbackToKayak: e.target.checked },
                e.target.checked
                  ? 'Google-to-KAYAK failback enabled'
                  : 'Google-to-KAYAK failback disabled'
              )
            }
            className="w-4 h-4 mt-0.5 accent-slate-500 rounded cursor-pointer flex-shrink-0"
          />
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs sm:text-sm font-semibold text-slate-100">
                Enable Automatic Google → KAYAK Failback
              </span>
              <span className="px-2 py-0.5 rounded border text-[10px] font-semibold bg-emerald-950/60 text-emerald-300 border-emerald-800/60">
                Recommended
              </span>
            </div>
            <p className="text-[11px] text-gunmetal-muted leading-relaxed">
              Triggers when Google Flights cannot enforce requested &ldquo;Exclude Basic Economy&rdquo;, cannot apply requested carry-on or checked bags, returns an upstream block/error, or is in circuit-breaker cooldown while KAYAK is ready.
            </p>
          </div>
        </label>

        {(routingMode === 'kayak_only' || routingMode === 'both') && (
          <p className="text-[11px] text-amber-300/90">
            Note: Failback applies when Google Flights runs as the primary engine (<code className="text-amber-200">us_ca_google_else_kayak</code> or <code className="text-amber-200">google_only</code>). Your preference is still saved if you switch routing modes later.
          </p>
        )}
      </SettingsCard>

      {/* KAYAK Booking Providers */}
      <SettingsCard className="space-y-4">
        <div className="flex items-start gap-2.5">
          <Store className="w-4 h-4 text-amber-400 mt-0.5 flex-shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              KAYAK Booking Provider Tiers
            </h3>
            <p className="text-xs text-gunmetal-muted mt-0.5">
              Choose which KAYAK booking sources are included in fare extraction. Airlines Direct is always enabled so direct carrier fares are never dropped.
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          {/* Airlines Direct (Locked ON) */}
          <div className="min-h-[44px] p-3.5 rounded-lg bg-gunmetal-card/80 border border-emerald-800/50 flex items-start gap-3">
            <input
              type="checkbox"
              checked
              disabled
              aria-label="Airlines Direct (always enabled)"
              className="w-4 h-4 mt-0.5 accent-slate-500 rounded opacity-80 cursor-not-allowed flex-shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs sm:text-sm font-semibold text-slate-100">
                  Airlines Direct
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-semibold bg-emerald-950/60 text-emerald-300 border-emerald-800/60">
                  <Lock className="w-2.5 h-2.5" />
                  <span>Always ON</span>
                </span>
              </div>
              <p className="text-[11px] text-gunmetal-muted leading-relaxed">
                Direct airline bookings (e.g., United, Delta, American, British Airways, Lufthansa). Always enabled and wins price ties against all OTA tiers.
              </p>
            </div>
          </div>

          {/* Major OTAs */}
          <label className="min-h-[44px] sm:min-h-0 p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex items-start gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={kayakAllowMajorOtas}
              disabled={savingKey !== null}
              onChange={(e) =>
                void patchScraperSetting(
                  'kayakAllowMajorOtas',
                  { kayakAllowMajorOtas: e.target.checked },
                  e.target.checked
                    ? 'KAYAK Major OTAs enabled'
                    : 'KAYAK Major OTAs disabled'
                )
              }
              className="w-4 h-4 mt-0.5 accent-slate-500 rounded cursor-pointer flex-shrink-0"
            />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs sm:text-sm font-semibold text-slate-100">
                  Major OTAs
                </span>
                <span className="px-2 py-0.5 rounded border text-[10px] font-semibold bg-gunmetal-canvas text-gunmetal-muted border-gunmetal-border">
                  Default: OFF
                </span>
              </div>
              <p className="text-[11px] text-gunmetal-muted leading-relaxed">
                Include major online travel agencies such as Expedia, Priceline, Booking.com, Orbitz, Travelocity, CheapTickets, and major card portals.
              </p>
            </div>
          </label>

          {/* All Other OTAs / Hacker Fares */}
          <label className="min-h-[44px] sm:min-h-0 p-3.5 rounded-lg bg-gunmetal-card/70 border border-gunmetal-border flex items-start gap-3 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={kayakAllowOtherOtas}
              disabled={savingKey !== null}
              onChange={(e) =>
                void patchScraperSetting(
                  'kayakAllowOtherOtas',
                  { kayakAllowOtherOtas: e.target.checked },
                  e.target.checked
                    ? 'KAYAK Other OTAs / Hacker Fares enabled'
                    : 'KAYAK Other OTAs / Hacker Fares disabled'
                )
              }
              className="w-4 h-4 mt-0.5 accent-slate-500 rounded cursor-pointer flex-shrink-0"
            />
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs sm:text-sm font-semibold text-slate-100">
                  All Other OTAs &amp; Hacker Fares
                </span>
                <span className="px-2 py-0.5 rounded border text-[10px] font-semibold bg-gunmetal-canvas text-gunmetal-muted border-gunmetal-border">
                  Default: OFF
                </span>
              </div>
              <p className="text-[11px] text-gunmetal-muted leading-relaxed">
                Include third-party discount resellers (e.g., Gotogate, Kiwi) and multi-ticket self-transfer Hacker Fares.
              </p>
              <p className="inline-flex items-start gap-1.5 text-[11px] text-amber-300/90 leading-relaxed">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 flex-shrink-0 mt-0.5" />
                <span>
                  Caution: Third-party resellers and Hacker Fares often carry hidden fees, stricter change/baggage policies, or unprotected self-transfers.
                </span>
              </p>
            </div>
          </label>
        </div>

        <div className="p-3 rounded-lg bg-gunmetal-card/80 border border-gunmetal-border text-[11px] text-gunmetal-muted flex items-start gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-sky-400 flex-shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="text-slate-200">2-Layer Deduplication:</strong> Within each flight, the lowest price among enabled tiers wins and ties break{' '}
            <code className="text-slate-300">airlines &gt; major_otas &gt; other_otas</code>. Identical physical flights across codeshares/OTAs collapse into one result while preserving{' '}
            <code className="text-slate-300">codeshares[]</code>.
          </p>
        </div>
      </SettingsCard>
    </div>
  );
}