'use client';

import { useState } from 'react';
import { GlobeLock, Info } from 'lucide-react';
import Tooltip from '@/components/common/Tooltip';
import { UPDATES_CHANGED_EVENT } from '@/components/SystemBanners';
import type { PublicScraperSettings } from '@/types';
import MaskedSecretInput from '../shared/MaskedSecretInput';
import SettingsCard from '../shared/SettingsCard';

interface Props {
  settings: PublicScraperSettings;
  onSettingsUpdated: (settings: PublicScraperSettings) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export default function OutboundProxyCard({
  settings,
  onSettingsUpdated,
  onNotify,
}: Props) {
  const [proxyInput, setProxyInput] = useState('');
  const [saving, setSaving] = useState(false);

  const patchProxy = async (nextProxyUrl: string) => {
    if (saving) return;
    setSaving(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proxyUrl: nextProxyUrl }),
      });

      if (res.status === 401) {
        window.location.assign('/login?next=/settings/general');
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify(data.error ?? 'Failed to update proxy configuration.', 'error');
        return;
      }

      setProxyInput('');
      onSettingsUpdated(data.settings);
      window.dispatchEvent(new Event(UPDATES_CHANGED_EVENT));
      onNotify(
        nextProxyUrl === ''
          ? 'Outbound proxy removed — Chromium will connect directly'
          : 'Outbound proxy saved — Chromium context will recycle on next scrape',
        'success'
      );
    } catch {
      onNotify('Network error saving proxy settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsCard className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <GlobeLock className="w-4 h-4 text-sky-400 mt-0.5 flex-shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              Outbound Chromium Proxy
            </h3>
            <p className="text-xs text-gunmetal-muted mt-0.5">
              Route all headless Chromium requests to Google Flights and KAYAK through an optional HTTP, HTTPS, or SOCKS5 proxy. Saves automatically on blur or Enter.
            </p>
          </div>
        </div>

        {settings.hasProxy ? (
          <Tooltip
            content="Proxy credentials are masked at rest; click the field to replace or X to clear"
            position="top"
          >
            <span
              tabIndex={0}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded border text-xs font-mono font-semibold bg-emerald-950/60 text-emerald-300 border-emerald-800/60 cursor-help"
            >
              <span>Active: {settings.maskedProxyUrl}</span>
            </span>
          </Tooltip>
        ) : (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded border text-xs font-semibold bg-gunmetal-card text-gunmetal-muted border-gunmetal-border">
            Direct Connection
          </span>
        )}
      </div>

      <div>
        <label
          htmlFor="ofs-proxy-url"
          className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5 flex items-center gap-1"
        >
          <span>Proxy Endpoint URL</span>
          <Tooltip
            content="Supported schemes: http://, https://, or socks5:// (including optional user:pass credentials)"
            position="top"
          >
            <span tabIndex={0} className="cursor-help">
              <Info className="w-3.5 h-3.5 text-slate-400" />
            </span>
          </Tooltip>
        </label>
        <MaskedSecretInput
          id="ofs-proxy-url"
          type="url"
          value={proxyInput}
          hasSavedValue={settings.hasProxy}
          maskedPreview={settings.maskedProxyUrl || '••••••••••••'}
          placeholder="http://user:pass@proxy.example.com:8080"
          disabled={saving}
          clearLabel="Remove configured proxy"
          className="font-mono"
          onChange={setProxyInput}
          onCommit={(val) => void patchProxy(val)}
          onClear={() => void patchProxy('')}
        />
      </div>
    </SettingsCard>
  );
}