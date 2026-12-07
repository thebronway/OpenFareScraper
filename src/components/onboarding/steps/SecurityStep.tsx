'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, PlugZap } from 'lucide-react';
import ApiKeysCard from '@/components/settings/security/ApiKeysCard';
import PasskeysCard from '@/components/settings/security/PasskeysCard';
import SettingsCard from '@/components/settings/shared/SettingsCard';
import type { AdminPasskeyRecord, ApiKeyRecord } from '@/types';

interface Props {
  keys: ApiKeyRecord[];
  passkeys: AdminPasskeyRecord[];
  onRefreshKeys: () => Promise<void>;
  onPasskeysUpdated: (passkeys: AdminPasskeyRecord[]) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const DOCKER_INTERNAL_URL = 'http://openfarescraper:4001';

export default function SecurityStep({
  keys,
  passkeys,
  onRefreshKeys,
  onPasskeysUpdated,
  onNotify,
}: Props) {
  const [browserOrigin, setBrowserOrigin] = useState<string>('http://localhost:4001');
  const [copiedKey, setCopiedKey] = useState<'docker' | 'origin' | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      setBrowserOrigin(window.location.origin);
    }
  }, []);

  const handleCopy = async (value: string, target: 'docker' | 'origin') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(target);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      onNotify('Clipboard access blocked — select the URL and copy manually.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <SettingsCard className="space-y-3.5">
        <div className="flex items-start gap-2.5">
          <PlugZap className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              FlightSentry Connection Snippet
            </h3>
            <p className="text-xs text-gunmetal-muted mt-0.5 leading-relaxed">
              In FlightSentry, open <strong className="text-slate-200">Settings → Data Sources → OpenFareScraper</strong>, paste one of the Base URLs below, and enter an <code className="text-slate-300">ofs_...</code> API key minted below.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-3 rounded-lg bg-gunmetal-canvas border border-gunmetal-border space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                Docker Network URL (Recommended)
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(DOCKER_INTERNAL_URL, 'docker')}
                className="min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded-md bg-gunmetal-card hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                {copiedKey === 'docker' ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3 text-sky-400" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <code className="block text-xs font-mono text-emerald-300 break-all select-all">
              {DOCKER_INTERNAL_URL}
            </code>
          </div>

          <div className="p-3 rounded-lg bg-gunmetal-canvas border border-gunmetal-border space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                Current Browser Origin
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(browserOrigin, 'origin')}
                className="min-h-[44px] sm:min-h-[30px] px-2.5 py-1 rounded-md bg-gunmetal-card hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                {copiedKey === 'origin' ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3 text-sky-400" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
            <code className="block text-xs font-mono text-sky-300 break-all select-all">
              {browserOrigin}
            </code>
          </div>
        </div>
      </SettingsCard>

      <ApiKeysCard
        keys={keys}
        onRefresh={onRefreshKeys}
        onNotify={onNotify}
      />

      <PasskeysCard
        passkeys={passkeys}
        onPasskeysUpdated={onPasskeysUpdated}
        onNotify={onNotify}
      />
    </div>
  );
}