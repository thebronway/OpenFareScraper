'use client';

import Link from 'next/link';
import { CheckCircle2, CircleDashed, ExternalLink } from 'lucide-react';
import type { SettingsTabId } from '@/components/settings/settingsTabs';
import type { AdminPasskeyRecord, ApiKeyRecord, PublicScraperSettings } from '@/types';

interface Props {
  settings: PublicScraperSettings;
  keys: ApiKeyRecord[];
  passkeys: AdminPasskeyRecord[];
  onFinish: () => void;
  onNavigateToSettingsTab?: (tab: SettingsTabId) => void;
}

interface ChecklistRow {
  label: string;
  detail: string;
  ready: boolean;
  tab: SettingsTabId;
}

export default function CompletionStep({
  settings,
  keys,
  passkeys,
  onFinish,
  onNavigateToSettingsTab,
}: Props) {
  const activeKeysCount = keys.filter((k) => !k.revokedAt).length;

  const items: ChecklistRow[] = [
    {
      label: 'Admin Credentials',
      detail: `Protected as "${settings.adminUsername}" (${settings.sessionTtlDays}-day session TTL)`,
      ready: settings.hasAdminPassword,
      tab: 'security',
    },
    {
      label: 'API Keys Minted',
      detail:
        activeKeysCount > 0
          ? `${activeKeysCount} active ofs_... key${activeKeysCount === 1 ? '' : 's'} ready for FlightSentry`
          : 'No active API keys yet — mint one to connect FlightSentry',
      ready: activeKeysCount > 0,
      tab: 'security',
    },
    {
      label: 'Dual-Engine Routing & KAYAK Providers',
      detail: `Mode: ${settings.scraperRoutingMode} · Failback: ${settings.googleFailbackToKayak ? 'ON' : 'OFF'} · KAYAK: Airlines Direct${settings.kayakAllowMajorOtas ? ' + Major OTAs' : ''}${settings.kayakAllowOtherOtas ? ' + Other OTAs' : ''}`,
      ready: true,
      tab: 'scrapers',
    },
    {
      label: 'Anti-Bot Guardrails (Google & KAYAK)',
      detail: `Google: ${settings.googleMaxRequestsPerHour}/hr, ${settings.googleMaxRequestsPerDay}/day (${settings.googleCooldownMinutes}m cooldown) · KAYAK: ${settings.kayakMaxRequestsPerHour}/hr, ${settings.kayakMaxRequestsPerDay}/day (${settings.kayakCooldownMinutes}m cooldown)`,
      ready: true,
      tab: 'guardrails',
    },
    {
      label: 'Connections',
      detail:
        settings.connections.length === 0
          ? 'Direct connection only (proxies are optional)'
          : `${settings.connections.length} ${settings.connections.length === 1 ? 'proxy' : 'proxies'} · ${
              settings.connectionMode === 'always_proxy'
                ? 'Always use a proxy'
                : 'Proxy only when blocked'
            }`,
      ready: settings.connections.length > 0,
      tab: 'connections',
    },
    {
      label: 'WebAuthn Passkeys',
      detail:
        passkeys.length > 0
          ? `${passkeys.length} passkey${passkeys.length === 1 ? '' : 's'} enrolled`
          : 'Not enrolled yet (optional)',
      ready: passkeys.length > 0,
      tab: 'security',
    },
  ];

  return (
    <div className="space-y-4">
      <div className="divide-y divide-gunmetal-border border border-gunmetal-border rounded-xl bg-gunmetal-canvas/60 overflow-hidden">
        {items.map((item) => (
          <div
            key={item.label}
            className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {item.ready ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
              ) : (
                <CircleDashed className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-slate-100">
                  {item.label}
                </p>
                <p className="text-xs text-gunmetal-muted mt-0.5 break-words">
                  {item.detail}
                </p>
              </div>
            </div>

            {onNavigateToSettingsTab ? (
              <button
                type="button"
                onClick={() => onNavigateToSettingsTab(item.tab)}
                className="self-end sm:self-center flex-shrink-0 min-h-[44px] sm:min-h-[32px] px-3 py-1 rounded-md bg-gunmetal-card hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <span>Edit</span>
                <ExternalLink className="w-3 h-3 text-gunmetal-muted" />
              </button>
            ) : (
              <Link
                href={`/settings/${item.tab}`}
                onClick={onFinish}
                className="self-end sm:self-center flex-shrink-0 min-h-[44px] sm:min-h-[32px] px-3 py-1 rounded-md bg-gunmetal-card hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1 transition-colors"
              >
                <span>Edit</span>
                <ExternalLink className="w-3 h-3 text-gunmetal-muted" />
              </Link>
            )}
          </div>
        ))}
      </div>

      <div className="p-3.5 rounded-lg bg-emerald-950/30 border border-emerald-800/60 text-xs text-emerald-200 leading-relaxed">
        You&apos;re all set! Click <strong className="text-emerald-100">Finish &amp; Open Dashboard</strong> to start monitoring engine health, running live test scrapes, and viewing logs. You can re-launch this wizard anytime from <strong className="text-emerald-100">Settings → General</strong>.
      </div>
    </div>
  );
}