'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, Loader2, Play, Plus, SlidersHorizontal, X } from 'lucide-react';
import SettingsSelect from '@/components/settings/shared/SettingsSelect';
import type { CabinClass, FareTier } from '@/types';
import type { TestProviderOption } from './useLiveTestScrape';

interface TestScrapeFormProps {
  globalPaused: boolean;
  running: boolean;
  origin: string;
  onOriginChange: (val: string) => void;
  destination: string;
  onDestinationChange: (val: string) => void;
  departureDates: string[];
  onDateChange: (index: number, val: string) => void;
  onAddDate: () => void;
  onRemoveDate: (index: number) => void;
  cabinClass: CabinClass;
  onCabinClassChange: (val: CabinClass) => void;
  fareTier: FareTier;
  onFareTierChange: (val: FareTier) => void;
  currency: string;
  onCurrencyChange: (val: string) => void;
  provider: TestProviderOption;
  onProviderChange: (val: TestProviderOption) => void;
  passengers: number;
  onPassengersChange: (val: number) => void;
  carryOnBags: number;
  onCarryOnBagsChange: (val: number) => void;
  checkedBags: number;
  onCheckedBagsChange: (val: number) => void;
  maxStops: string;
  onMaxStopsChange: (val: string) => void;
  airline: string;
  onAirlineChange: (val: string) => void;
  flightNumber: string;
  onFlightNumberChange: (val: string) => void;
  includeRaw: boolean;
  onIncludeRawChange: (val: boolean) => void;
  googleFlightsUrl: string | null;
  kayakUrl: string | null;
  onSubmit: (e: React.FormEvent) => void;
}

export default function TestScrapeForm({
  globalPaused,
  running,
  origin,
  onOriginChange,
  destination,
  onDestinationChange,
  departureDates,
  onDateChange,
  onAddDate,
  onRemoveDate,
  cabinClass,
  onCabinClassChange,
  fareTier,
  onFareTierChange,
  currency,
  onCurrencyChange,
  provider,
  onProviderChange,
  passengers,
  onPassengersChange,
  carryOnBags,
  onCarryOnBagsChange,
  checkedBags,
  onCheckedBagsChange,
  maxStops,
  onMaxStopsChange,
  airline,
  onAirlineChange,
  flightNumber,
  onFlightNumberChange,
  includeRaw,
  onIncludeRawChange,
  googleFlightsUrl,
  kayakUrl,
  onSubmit,
}: TestScrapeFormProps) {
  const [showOptionalFilters, setShowOptionalFilters] = useState(false);

  const activeOptionalCount = [
    provider !== 'auto',
    maxStops !== '',
    airline.trim() !== '',
    flightNumber.trim() !== '',
    includeRaw,
  ].filter(Boolean).length;

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {/* Row 1: Route (2 columns) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
            Origin (1–8 IATA)
          </label>
          <input
            type="text"
            required
            value={origin}
            onChange={(e) => onOriginChange(e.target.value.toUpperCase())}
            placeholder="DCA, IAD, BWI"
            className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm uppercase focus:outline-none focus:border-slate-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
            Destination (1–8 IATA)
          </label>
          <input
            type="text"
            required
            value={destination}
            onChange={(e) => onDestinationChange(e.target.value.toUpperCase())}
            placeholder="LAX, BUR, SNA"
            className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm uppercase focus:outline-none focus:border-slate-500"
          />
        </div>
      </div>

      {/* Row 2: Unified Departure Dates (1–7) */}
      <div>
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
          Departure Date{departureDates.length > 1 ? 's' : ''} ({departureDates.length}/7)
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {departureDates.map((dateVal, idx) => (
            <div
              key={idx}
              className="inline-flex items-center gap-1 rounded-md bg-gunmetal-canvas border border-gunmetal-border focus-within:border-slate-500"
            >
              <input
                type="date"
                required
                aria-label={`Departure date ${idx + 1}`}
                value={dateVal}
                onChange={(e) => onDateChange(idx, e.target.value)}
                className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 bg-transparent text-slate-100 text-sm focus:outline-none"
              />
              {idx > 0 && (
                <button
                  type="button"
                  onClick={() => onRemoveDate(idx)}
                  aria-label={`Remove departure date ${idx + 1}`}
                  className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[34px] inline-flex items-center justify-center border-l border-gunmetal-border text-gunmetal-muted hover:text-rose-300 hover:bg-rose-950/50 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}

          {departureDates.length < 7 && (
            <button
              type="button"
              onClick={onAddDate}
              className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 bg-gunmetal-canvas hover:bg-gunmetal-border border border-dashed border-gunmetal-border hover:border-slate-500 text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-sky-400" />
              <span>Add Date</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 3: Cabin & Currency (3 columns) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
            Cabin
          </label>
          <SettingsSelect
            compactDesktop
            value={cabinClass}
            onChange={(e) => onCabinClassChange(e.target.value as CabinClass)}
          >
            <option value="economy">Economy</option>
            <option value="premium_economy">Premium Econ</option>
            <option value="business">Business</option>
            <option value="first">First</option>
          </SettingsSelect>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
            Fare Tier
          </label>
          <SettingsSelect
            compactDesktop
            value={fareTier}
            onChange={(e) => onFareTierChange(e.target.value as FareTier)}
          >
            <option value="Standard">Standard</option>
            <option value="Basic">Basic</option>
          </SettingsSelect>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
            Currency
          </label>
          <input
            type="text"
            maxLength={3}
            required
            value={currency}
            onChange={(e) => onCurrencyChange(e.target.value.toUpperCase())}
            className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm uppercase focus:outline-none focus:border-slate-500"
          />
        </div>
      </div>

      {/* Row 4: Travelers & Baggage (3 columns) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
            Passengers (1–9)
          </label>
          <SettingsSelect
            compactDesktop
            value={passengers}
            onChange={(e) => onPassengersChange(Number(e.target.value))}
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'Adult' : 'Adults'}
              </option>
            ))}
          </SettingsSelect>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
            Carry-On (Per Person)
          </label>
          <SettingsSelect
            compactDesktop
            value={carryOnBags}
            onChange={(e) => onCarryOnBagsChange(Number(e.target.value))}
          >
            <option value={0}>0 Carry-On</option>
            <option value={1}>1 Carry-On</option>
          </SettingsSelect>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
            Checked Bags (Per Person)
          </label>
          <SettingsSelect
            compactDesktop
            value={checkedBags}
            onChange={(e) => onCheckedBagsChange(Number(e.target.value))}
          >
            <option value={0}>0 Checked</option>
            <option value={1}>1 Checked</option>
            <option value={2}>2 Checked</option>
          </SettingsSelect>
        </div>
      </div>

      {/* Collapsible Engine & Optional Filters */}
      <div className="rounded-lg border border-gunmetal-border bg-gunmetal-canvas/40">
        <button
          type="button"
          aria-expanded={showOptionalFilters}
          onClick={() => setShowOptionalFilters((prev) => !prev)}
          className="w-full min-h-[44px] sm:min-h-[36px] px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            {showOptionalFilters ? (
              <ChevronDown className="w-3.5 h-3.5 text-gunmetal-muted" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-gunmetal-muted" />
            )}
            <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" />
            <span>Engine &amp; Optional Filters</span>
          </span>
          {activeOptionalCount > 0 && (
            <span className="px-2 py-0.5 rounded border text-[10px] font-semibold bg-sky-950/60 text-sky-300 border-sky-800/60">
              {activeOptionalCount} active
            </span>
          )}
        </button>

        {showOptionalFilters && (
          <div className="p-3 pt-2.5 border-t border-gunmetal-border space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                  Engine Override
                </label>
                <SettingsSelect
                  compactDesktop
                  value={provider}
                  onChange={(e) => onProviderChange(e.target.value as TestProviderOption)}
                >
                  <option value="auto">Auto (Routing Mode)</option>
                  <option value="google">Google Flights</option>
                  <option value="kayak">KAYAK</option>
                </SettingsSelect>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                  Max Stops
                </label>
                <SettingsSelect
                  compactDesktop
                  value={maxStops}
                  onChange={(e) => onMaxStopsChange(e.target.value)}
                >
                  <option value="">Any stops</option>
                  <option value="0">Nonstop (0)</option>
                  <option value="1">Up to 1 stop</option>
                  <option value="2">Up to 2 stops</option>
                  <option value="3">Up to 3 stops</option>
                </SettingsSelect>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                  Carrier
                </label>
                <input
                  type="text"
                  maxLength={2}
                  value={airline}
                  onChange={(e) => onAirlineChange(e.target.value.toUpperCase())}
                  placeholder="e.g. UA"
                  className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm uppercase focus:outline-none focus:border-slate-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
                  Flight #
                </label>
                <input
                  type="text"
                  value={flightNumber}
                  onChange={(e) => onFlightNumberChange(e.target.value.toUpperCase())}
                  placeholder="e.g. 687 or UA219,UA1283"
                  className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm uppercase focus:outline-none focus:border-slate-500"
                />
              </div>

              <label className="min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeRaw}
                  onChange={(e) => onIncludeRawChange(e.target.checked)}
                  className="w-4 h-4 accent-slate-500 rounded cursor-pointer flex-shrink-0"
                />
                <span className="text-xs font-semibold text-slate-200 truncate">
                  Include Raw Payload (50 KB)
                </span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Actions & Verification Links */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={running || globalPaused}
          className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 bg-slate-800/75 hover:bg-slate-700/85 border border-slate-500/80 hover:border-slate-400 text-slate-100 hover:text-white font-semibold shadow-sm transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
        >
          {running ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          <span>{running ? 'Running Live Scrape...' : 'Run Live Scrape'}</span>
        </button>

        {googleFlightsUrl && (
          <a
            href={googleFlightsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 bg-gunmetal-canvas border border-gunmetal-border text-slate-300 hover:text-[#4285F4] hover:bg-[#4285F4]/15 hover:border-[#4285F4]/40 font-semibold transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Verify on Google Flights</span>
          </a>
        )}

        {kayakUrl && (
          <a
            href={kayakUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-lg text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 bg-gunmetal-canvas border border-gunmetal-border text-slate-300 hover:text-amber-300 hover:bg-amber-950/50 hover:border-amber-700/70 font-semibold transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Verify on KAYAK</span>
          </a>
        )}

        {globalPaused && (
          <span className="text-xs text-amber-300">
            Scraper is globally paused. Resume the engine above to run a live test scrape.
          </span>
        )}
      </div>
    </form>
  );
}