'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Activity, AlertTriangle, Pause, PauseCircle, Play, RotateCcw, Route } from 'lucide-react';
import { useFormatDateTime } from '@/components/common/DateTimeProvider';
import type { DualEngineUsageStats, EngineConnectionStatus, PublicScraperSettings, ScraperProvider, ScraperRoutingMode, UsageQuotaStats } from '@/types';

interface EngineStatusCardProps {
  settings: PublicScraperSettings;
  engineUsage: DualEngineUsageStats;
  browserStats?: {
    active: boolean;
    scrapesSinceLaunch: number;
  };
  onSettingsUpdated: (settings: PublicScraperSettings) => void;
}

const ROUTING_MODE_LABELS: Record<ScraperRoutingMode, string> = {
  us_ca_google_else_kayak: 'US/CA → Google, Intl → KAYAK',
  google_only: 'Google Flights Only',
  kayak_only: 'KAYAK Only',
  both: 'Both Engines (Merged)',
};

function getQuotaStyles(
  pct: number,
  paused: boolean,
  cooldown: boolean
): { bar: string; text: string } {
  if (paused) return { bar: 'bg-amber-600', text: 'text-amber-300' };
  if (cooldown) return { bar: 'bg-amber-600', text: 'text-slate-200' };
  if (pct >= 90) return { bar: 'bg-rose-500', text: 'text-rose-400' };
  if (pct >= 75) return { bar: 'bg-amber-400', text: 'text-amber-300' };
  return { bar: 'bg-sky-500', text: 'text-slate-200' };
}

function EngineQuotaPanel({
  label,
  badgeClass,
  paused,
  circuitActive: engineCircuitActive,
  usage,
  connection,
}: {
  label: string;
  badgeClass: string;
  paused: boolean;
  circuitActive: boolean;
  usage: UsageQuotaStats;
  connection: EngineConnectionStatus;
}) {
  const formatDate = useFormatDateTime();
  // Every connection resting is shown as a cooldown, and no usable proxy as paused
  const circuitActive = engineCircuitActive || connection.state === 'all_resting';
  paused = paused || connection.state === 'no_proxy';
  const hourlyPct = Math.min(
    100,
    Math.round((usage.hourlyUsed / Math.max(1, usage.hourlyLimit)) * 100)
  );
  const dailyPct = Math.min(
    100,
    Math.round((usage.dailyUsed / Math.max(1, usage.dailyLimit)) * 100)
  );
  const isRateLimited =
    !paused &&
    !circuitActive &&
    (usage.hourlyUsed >= usage.hourlyLimit || usage.dailyUsed >= usage.dailyLimit);

  const statusLabel = paused
    ? 'Paused'
    : circuitActive
      ? 'Cooldown'
      : isRateLimited
        ? 'Rate Limited'
        : 'Ready';

  const cardBorder =
    paused || circuitActive
      ? 'border-amber-500/40'
      : isRateLimited
        ? 'border-rose-500/40'
        : 'border-gunmetal-border';

  const dotColor =
    paused || circuitActive
      ? 'bg-amber-400'
      : isRateLimited
        ? 'bg-rose-400'
        : 'bg-emerald-400';

  const textColor =
    paused || circuitActive
      ? 'text-amber-300'
      : isRateLimited
        ? 'text-rose-300'
        : 'text-emerald-300';

  const hourlyStyles = getQuotaStyles(hourlyPct, paused, circuitActive);
  const dailyStyles = getQuotaStyles(dailyPct, paused, circuitActive);

  return (
    <div
      className={`p-3.5 rounded-lg bg-gunmetal-canvas border transition-colors space-y-3 ${cardBorder}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${badgeClass}`}
        >
          {label}
        </span>
        <span
          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${textColor}`}
        >
          <span className={`h-2 w-2 rounded-full shrink-0 ${dotColor}`} />
          {statusLabel}
        </span>
      </div>

      {connection.reason && (connection.usingBackup || connection.state !== 'ready') && (
        <p className="text-xs text-gunmetal-muted leading-relaxed">
          {connection.usingBackup && <>Using backup {connection.connection}. </>}
          {connection.reason}
          {connection.retryAfter && <> Ready again at {formatDate(connection.retryAfter)}.</>}
        </p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-gunmetal-muted">1-Hour Quota</span>
            <span className="text-slate-200 font-medium font-mono">
              <span className={hourlyStyles.text}>{usage.hourlyUsed}</span> /{' '}
              {usage.hourlyLimit}
            </span>
          </div>
          <div className="mt-1.5 h-2 rounded-full bg-gunmetal-card border border-gunmetal-border overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${hourlyStyles.bar}`}
              style={{ width: `${hourlyPct}%` }}
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-gunmetal-muted">24-Hour Quota</span>
            <span className="text-slate-200 font-medium font-mono">
              <span className={dailyStyles.text}>{usage.dailyUsed}</span> /{' '}
              {usage.dailyLimit}
            </span>
          </div>
          <div className="mt-1.5 h-2 rounded-full bg-gunmetal-card border border-gunmetal-border overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${dailyStyles.bar}`}
              style={{ width: `${dailyPct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function connectionLabel(status: EngineConnectionStatus): string {
  if (!status.connection) return 'None available';
  return status.usingBackup ? `${status.connection} (backup)` : status.connection;
}

/** The connection each engine's next search uses, linking to Settings → Connections. */
function ConnectionBadge({
  google,
  kayak,
}: {
  google: EngineConnectionStatus;
  kayak: EngineConnectionStatus;
}) {
  const googleLabel = connectionLabel(google);
  const kayakLabel = connectionLabel(kayak);
  const problem = google.state !== 'ready' || kayak.state !== 'ready';
  const backup = google.usingBackup || kayak.usingBackup;
  return (
    <Link
      href="/settings/connections"
      title="Manage connections in Settings → Connections"
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors hover:text-white ${
        problem || backup
          ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
          : 'bg-sky-500/10 border-sky-500/30 text-sky-300'
      }`}
    >
      {googleLabel === kayakLabel
        ? `Connection: ${googleLabel}`
        : `Google: ${googleLabel} · KAYAK: ${kayakLabel}`}
    </Link>
  );
}

export function EngineStatusCard({
  settings,
  engineUsage,
  browserStats,
  onSettingsUpdated,
}: EngineStatusCardProps) {
  const formatDate = useFormatDateTime();
  const [resettingProvider, setResettingProvider] = useState<ScraperProvider | null>(null);
  const [togglingPause, setTogglingPause] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const routingMode = settings.scraperRoutingMode;
  const kayakCircuitActive = settings.kayakCircuitBreakerActive;

  async function handleToggleGlobalPause() {
    setTogglingPause(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/pause', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paused: !settings.globalPaused }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Failed to update global pause state.');
        return;
      }
      onSettingsUpdated(data.settings);
    } catch {
      setError('Network error updating global pause state.');
    } finally {
      setTogglingPause(false);
    }
  }

  async function handleResetCooldown(provider: ScraperProvider) {
    setResettingProvider(provider);
    setError(null);
    try {
      const res = await fetch('/api/admin/circuit-breaker', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? `Failed to reset ${provider} cooldown.`);
        return;
      }
      onSettingsUpdated(data.settings);
    } catch {
      setError(`Network error resetting ${provider} cooldown.`);
    } finally {
      setResettingProvider(null);
    }
  }

  return (
    <section
      className={`bg-gunmetal-card border rounded-lg shadow-sm p-4 sm:p-5 transition-colors space-y-4 ${
        settings.globalPaused
          ? 'border-amber-500/40'
          : 'border-gunmetal-border'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <Activity
            className={`h-4 w-4 ${
              settings.globalPaused ? 'text-amber-400' : 'text-slate-300'
            }`}
          />
          <h3 className="text-sm font-bold text-slate-100">
            Dual-Engine Status &amp; Circuit Breakers
          </h3>
          <Link
            href="/settings/scrapers"
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border border-gunmetal-border bg-gunmetal-canvas hover:border-slate-500 text-[11px] font-semibold text-slate-300 hover:text-white transition-colors"
            title="Configure routing mode & failback in Settings → Scrapers"
          >
            <Route className="w-3 h-3 text-sky-400" />
            <span>{ROUTING_MODE_LABELS[routingMode]}</span>
          </Link>
        </div>

        <button
          type="button"
          onClick={handleToggleGlobalPause}
          disabled={togglingPause}
          className={`min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md text-xs inline-flex items-center justify-center gap-1.5 font-semibold border transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer ${
            settings.globalPaused
              ? 'bg-emerald-950/60 hover:bg-emerald-900/75 border-emerald-700/80 text-emerald-200 hover:text-white'
              : 'bg-gunmetal-canvas hover:bg-gunmetal-border border-gunmetal-border text-slate-300 hover:text-white'
          }`}
        >
          {settings.globalPaused ? (
            <>
              <Play className="h-3.5 w-3.5 text-emerald-400" />
              {togglingPause ? 'Resuming...' : 'Resume Scraping'}
            </>
          ) : (
            <>
              <Pause className="h-3.5 w-3.5" />
              {togglingPause ? 'Pausing...' : 'Pause Scraper'}
            </>
          )}
        </button>
      </div>

      {settings.globalPaused && (
        <div className="p-3.5 rounded-lg bg-amber-950/35 border border-amber-700/70 flex items-start gap-2.5">
          <PauseCircle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-semibold text-amber-200">
              Global Pause Active — All Scraping Halted
            </p>
            <p className="text-amber-200/85 mt-0.5 leading-relaxed">
              Incoming API and test scrapes are paused (HTTP 503) without
              consuming rolling quota.
              {settings.globalPausedAt && (
                <>
                  {' '}
                  Paused since{' '}
                  <span className="underline">
                    {formatDate(settings.globalPausedAt)}
                  </span>
                  .
                </>
              )}
            </p>
          </div>
        </div>
      )}

      {settings.googleCircuitBreakerActive && (
        <div className="p-3.5 rounded-lg bg-amber-950/35 border border-amber-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs">
              <p className="font-semibold text-amber-200">
                Google Flights Circuit Breaker Active
              </p>
              <p className="text-amber-200/85 mt-0.5 leading-relaxed">
                {settings.googleCircuitBreakerReason || 'Upstream rate limit detected.'}
                {settings.googleCircuitBreakerUntil && (
                  <>
                    {' '}
                    Resumes at{' '}
                    <span className="underline">
                      {formatDate(settings.googleCircuitBreakerUntil)}
                    </span>
                    .
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleResetCooldown('google')}
            disabled={resettingProvider !== null}
            className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md text-xs inline-flex items-center justify-center gap-1.5 font-semibold bg-amber-950/60 hover:bg-amber-900/75 border border-amber-700/80 text-amber-200 hover:text-white disabled:opacity-45 disabled:pointer-events-none shrink-0 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 text-amber-400" />
            {resettingProvider === 'google'
              ? 'Resetting...'
              : 'Reset Google Cooldown'}
          </button>
        </div>
      )}

      {kayakCircuitActive && (
        <div className="p-3.5 rounded-lg bg-amber-950/35 border border-amber-700/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs">
              <p className="font-semibold text-amber-200">
                KAYAK Circuit Breaker Active
              </p>
              <p className="text-amber-200/85 mt-0.5 leading-relaxed">
                {settings.kayakCircuitBreakerReason || 'Upstream anti-bot challenge detected.'}
                {settings.kayakCircuitBreakerUntil && (
                  <>
                    {' '}
                    Resumes at{' '}
                    <span className="underline">
                      {formatDate(settings.kayakCircuitBreakerUntil)}
                    </span>
                    .
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleResetCooldown('kayak')}
            disabled={resettingProvider !== null}
            className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md text-xs inline-flex items-center justify-center gap-1.5 font-semibold bg-amber-950/60 hover:bg-amber-900/75 border border-amber-700/80 text-amber-200 hover:text-white disabled:opacity-45 disabled:pointer-events-none shrink-0 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 text-amber-400" />
            {resettingProvider === 'kayak'
              ? 'Resetting...'
              : 'Reset KAYAK Cooldown'}
          </button>
        </div>
      )}

      {error && (
        <div className="text-xs text-rose-200 bg-rose-950/45 border border-rose-700/70 rounded-md px-3 py-2">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-gunmetal-canvas border border-gunmetal-border text-xs">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="text-gunmetal-muted">
            Shared Chromium Session:{' '}
            <span
              title="Scrapes executed in current Chromium session before automatic recycle"
              className="font-mono font-semibold text-slate-200"
            >
              {browserStats?.scrapesSinceLaunch ?? 0} /{' '}
              {settings.browserRecycleScrapes} scrapes
            </span>
          </span>
          <span className="text-gunmetal-muted">
            Failback:{' '}
            <span className="font-semibold text-slate-200">
              {settings.googleFailbackToKayak ? 'Google → KAYAK ON' : 'OFF'}
            </span>
          </span>
        </div>

        <ConnectionBadge
          google={settings.connectionStatus.google}
          kayak={settings.connectionStatus.kayak}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <EngineQuotaPanel
          label="Google Flights"
          badgeClass="bg-sky-950/60 text-sky-300 border-sky-800/60"
          paused={settings.globalPaused}
          circuitActive={settings.googleCircuitBreakerActive}
          usage={engineUsage.google}
          connection={settings.connectionStatus.google}
        />

        <EngineQuotaPanel
          label="KAYAK"
          badgeClass="bg-amber-950/60 text-amber-300 border-amber-800/60"
          paused={settings.globalPaused}
          circuitActive={kayakCircuitActive}
          usage={engineUsage.kayak}
          connection={settings.connectionStatus.kayak}
        />
      </div>
    </section>
  );
}