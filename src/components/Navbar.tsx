'use client';

import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AlertOctagon, HelpCircle, LayoutDashboard, LogOut, PauseCircle, Settings, ShieldAlert, ShieldCheck, Terminal } from 'lucide-react';
import { isAnyModalOpen } from '@/components/common/modalState';
import type { DualEngineUsageStats, PublicScraperSettings } from '@/types';
import { areDualEngineUsageEqual, arePublicSettingsEqual } from '@/utils/telemetryDiff';

export const SETTINGS_UPDATED_EVENT = 'ofs:settings-updated';

interface NavbarProps {
  initialAuthenticated?: boolean;
  initialSettings?: PublicScraperSettings | null;
  initialEngineUsage?: DualEngineUsageStats | null;
}

export function Navbar({
  initialAuthenticated = false,
  initialSettings = null,
  initialEngineUsage = null,
}: NavbarProps) {
  const pathname = usePathname();
  const isLoginPage = pathname === '/login';

  const [authenticated, setAuthenticated] = useState(initialAuthenticated);
  const [settings, setSettings] = useState<PublicScraperSettings | null>(initialSettings);
  const [engineUsage, setEngineUsage] = useState<DualEngineUsageStats | null>(
    initialEngineUsage
  );
  const [signingOut, setSigningOut] = useState(false);

  const fetchSessionStatus = useCallback(async () => {
    if (isLoginPage) return;
    try {
      const res = await fetch('/api/admin/auth', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const nextAuth = Boolean(data.authenticated);
      const nextSettings: PublicScraperSettings | null = data.settings ?? null;
      const nextEngineUsage: DualEngineUsageStats | null = data.engineUsage ?? null;
      setAuthenticated((prev) => (prev === nextAuth ? prev : nextAuth));
      setSettings((prev) =>
        arePublicSettingsEqual(prev, nextSettings) ? prev : nextSettings
      );
      setEngineUsage((prev) =>
        areDualEngineUsageEqual(prev, nextEngineUsage) ? prev : nextEngineUsage
      );
    } catch {
      // Ignore transient network errors
    }
  }, [isLoginPage]);

  useEffect(() => {
    if (isLoginPage) return;
    if (!initialAuthenticated) {
      void fetchSessionStatus();
    }

    const handleSettingsUpdated = () => {
      void fetchSessionStatus();
    };

    const syncIfActive = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        !isAnyModalOpen()
      ) {
        void fetchSessionStatus();
      }
    };

    window.addEventListener(SETTINGS_UPDATED_EVENT, handleSettingsUpdated);
    window.addEventListener('focus', syncIfActive);
    document.addEventListener('visibilitychange', syncIfActive);
    const interval = setInterval(syncIfActive, 30000);

    return () => {
      window.removeEventListener(SETTINGS_UPDATED_EVENT, handleSettingsUpdated);
      window.removeEventListener('focus', syncIfActive);
      document.removeEventListener('visibilitychange', syncIfActive);
      clearInterval(interval);
    };
  }, [isLoginPage, initialAuthenticated, fetchSessionStatus]);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      });
    } catch {
      // Proceed to login even on transient error
    } finally {
      window.location.assign('/login');
    }
  };

  if (isLoginPage) {
    return null;
  }

  const globalPaused = Boolean(settings?.globalPaused);
  const routingMode = settings?.scraperRoutingMode ?? 'us_ca_google_else_kayak';
  const googleFailback = settings?.googleFailbackToKayak ?? true;

  const googleCircuitActive = Boolean(settings?.googleCircuitBreakerActive);
  const kayakCircuitActive = Boolean(settings?.kayakCircuitBreakerActive);

  const googleRateLimited = Boolean(
    settings &&
      engineUsage &&
      (engineUsage.google.hourlyUsed >= settings.googleMaxRequestsPerHour ||
        engineUsage.google.dailyUsed >= settings.googleMaxRequestsPerDay)
  );
  const kayakRateLimited = Boolean(
    settings &&
      engineUsage &&
      (engineUsage.kayak.hourlyUsed >= settings.kayakMaxRequestsPerHour ||
        engineUsage.kayak.dailyUsed >= settings.kayakMaxRequestsPerDay)
  );

  const googleReady = !globalPaused && !googleCircuitActive && !googleRateLimited;
  const kayakReady = !globalPaused && !kayakCircuitActive && !kayakRateLimited;

  let circuitBreakerActive = false;
  let rateLimited = false;
  let statusTitle = 'Google Flights & KAYAK engines ready';

  if (!globalPaused && settings) {
    if (routingMode === 'kayak_only') {
      circuitBreakerActive = kayakCircuitActive;
      rateLimited = !kayakCircuitActive && kayakRateLimited;
      statusTitle = kayakReady
        ? 'KAYAK engine ready'
        : kayakCircuitActive
          ? 'KAYAK circuit breaker cooldown active'
          : 'KAYAK rolling quota reached';
    } else if (routingMode === 'google_only' && !googleFailback) {
      circuitBreakerActive = googleCircuitActive;
      rateLimited = !googleCircuitActive && googleRateLimited;
      statusTitle = googleReady
        ? 'Google Flights engine ready'
        : googleCircuitActive
          ? 'Google Flights circuit breaker cooldown active'
          : 'Google Flights rolling quota reached';
    } else if (googleReady || kayakReady) {
      if (!googleReady) {
        statusTitle = 'KAYAK ready (Google Flights in cooldown or rate limited)';
      } else if (!kayakReady) {
        statusTitle = 'Google Flights ready (KAYAK in cooldown or rate limited)';
      }
    } else if (googleCircuitActive || kayakCircuitActive) {
      circuitBreakerActive = true;
      statusTitle = 'Both engines unavailable (circuit breaker cooldown active)';
    } else {
      rateLimited = true;
      statusTitle = 'Both engines reached rolling hourly or daily quota';
    }
  }

  return (
    <nav className="bg-gunmetal-nav shadow-sm border-b border-gunmetal-border sticky top-0 z-30 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
        <Link href="/dashboard" className="flex items-center space-x-1.5 sm:space-x-3 text-white min-w-0">
          <Image
            src="/OpenFareScraper-icon-sm.png"
            alt="OpenFareScraper Logo"
            width={160}
            height={40}
            className="h-[42px] w-auto object-contain rounded flex-shrink-0"
          />
          <span className="font-bold text-xl tracking-tight">
            <span className="hidden min-[360px]:inline lg:hidden">OFS</span>
            <span className="hidden lg:inline">OpenFareScraper</span>
          </span>
        </Link>

        {authenticated && (
          <div className="flex items-center space-x-0.5 sm:space-x-2 min-[1152px]:space-x-3">
            {settings && (
              globalPaused ? (
                <span
                  title="Scraper is globally paused"
                  className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium border bg-amber-950/60 border-amber-800/60 text-amber-300"
                >
                  <PauseCircle className="w-4 h-4 text-amber-400" />
                  <span className="hidden min-[1152px]:inline">Paused</span>
                </span>
              ) : circuitBreakerActive ? (
                <span
                  title="Circuit breaker cooldown active"
                  className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium border bg-amber-950/60 border-amber-800/60 text-amber-300"
                >
                  <ShieldAlert className="w-4 h-4 text-amber-400" />
                  <span className="hidden min-[1152px]:inline">Cooldown</span>
                </span>
              ) : rateLimited ? (
                <span
                  title="Rolling hourly or daily quota reached"
                  className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium border bg-rose-950/60 border-rose-800/60 text-rose-300"
                >
                  <AlertOctagon className="w-4 h-4 text-rose-400" />
                  <span className="hidden min-[1152px]:inline">Rate Limited</span>
                </span>
              ) : (
                <span
                  title={statusTitle}
                  className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-sm font-medium border bg-emerald-950/60 border-emerald-800/60 text-emerald-300"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span className="hidden min-[1152px]:inline">Ready</span>
                </span>
              )
            )}

            <Link
              href="/dashboard"
              title="Dashboard"
              className={`min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-0 flex items-center justify-center space-x-1.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                pathname.startsWith('/dashboard')
                  ? 'bg-gunmetal-border border border-slate-500 text-slate-100 shadow-sm'
                  : 'text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-border/60 border border-transparent hover:border-slate-600/70'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              <span className="hidden md:inline">Dashboard</span>
            </Link>

            <Link
              href="/settings/general"
              title="Settings"
              className={`min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-0 flex items-center justify-center space-x-1.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                pathname.startsWith('/settings')
                  ? 'bg-gunmetal-border border border-slate-500 text-slate-100 shadow-sm'
                  : 'text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-border/60 border border-transparent hover:border-slate-600/70'
              }`}
            >
              <Settings className="w-4 h-4" />
              <span className="hidden md:inline">Settings</span>
            </Link>

            <Link
              href="/api-docs"
              title="API Docs"
              className={`hidden lg:flex min-h-[38px] items-center justify-center space-x-1.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                pathname.startsWith('/api-docs')
                  ? 'bg-gunmetal-border border border-slate-500 text-slate-100 shadow-sm'
                  : 'text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-border/60 border border-transparent hover:border-slate-600/70'
              }`}
            >
              <Terminal className="w-4 h-4" />
              <span>API Docs</span>
            </Link>

            <Link
              href="/guide"
              title="Guide & Help"
              className={`min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-0 flex items-center justify-center space-x-1.5 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                pathname.startsWith('/guide') || pathname.startsWith('/help')
                  ? 'bg-gunmetal-border border border-slate-500 text-slate-100 shadow-sm'
                  : 'text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-border/60 border border-transparent hover:border-slate-600/70'
              }`}
            >
              <HelpCircle className="w-4 h-4" />
              <span className="hidden md:inline">Guide &amp; Help</span>
            </Link>

            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              title="Sign Out"
              className="min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-0 flex items-center justify-center space-x-1.5 px-3 py-2 rounded-md text-sm font-medium text-gunmetal-muted hover:text-rose-200 hover:bg-rose-950/40 border border-transparent hover:border-rose-800/60 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">
                {signingOut ? 'Signing Out...' : 'Sign Out'}
              </span>
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}

export default Navbar;