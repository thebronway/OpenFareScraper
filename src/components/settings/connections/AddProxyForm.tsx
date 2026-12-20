'use client';

import { useState } from 'react';
import { Info, Loader2, PlugZap, Plus } from 'lucide-react';
import Tooltip from '@/components/common/Tooltip';
import { PRIMARY_BUTTON, SECONDARY_BUTTON, TEXT_INPUT } from './connectionStyles';

interface Props {
  busy: boolean;
  testing: boolean;
  testDisabled: boolean;
  atLimit: boolean;
  defaultName: string;
  onAdd: (name: string, proxyUrl: string) => Promise<boolean>;
  onTest: (proxyUrl: string) => void;
}

export default function AddProxyForm({ busy, testing, testDisabled, atLimit, defaultName, onAdd, onTest }: Props) {
  const [name, setName] = useState('');
  const [proxyUrl, setProxyUrl] = useState('');

  const submit = async () => {
    if (!proxyUrl.trim()) return;
    if (await onAdd(name.trim() || defaultName, proxyUrl.trim())) {
      setName('');
      setProxyUrl('');
    }
  };

  if (atLimit) {
    return <p className="text-xs text-gunmetal-muted">You can save up to 10 proxies. Delete one to add another.</p>;
  }

  return (
    <form
      className="space-y-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2">
        <div>
          <label htmlFor="ofs-new-proxy-name" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
            Name
          </label>
          <input
            id="ofs-new-proxy-name"
            type="text"
            maxLength={40}
            value={name}
            disabled={busy}
            placeholder={defaultName}
            onChange={(e) => setName(e.target.value)}
            className={TEXT_INPUT}
          />
        </div>
        <div>
          <label htmlFor="ofs-new-proxy-url" className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1 flex items-center gap-1">
            <span>Proxy URL</span>
            <Tooltip
              content="Supported schemes: http://, https://, or socks5://, with an optional user:pass login. Percent-encode special characters in the password, for example @ as %40."
              position="top"
            >
              <span tabIndex={0} className="cursor-help">
                <Info className="w-3.5 h-3.5 text-slate-400" />
              </span>
            </Tooltip>
          </label>
          <input
            id="ofs-new-proxy-url"
            type="url"
            autoComplete="off"
            spellCheck={false}
            maxLength={512}
            value={proxyUrl}
            disabled={busy}
            placeholder="socks5://user:pass@proxy.example.com:1080"
            onChange={(e) => setProxyUrl(e.target.value)}
            className={`${TEXT_INPUT} font-mono`}
          />
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          disabled={testDisabled || !proxyUrl.trim()}
          onClick={() => onTest(proxyUrl.trim())}
          className={SECONDARY_BUTTON}
        >
          {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PlugZap className="w-3.5 h-3.5" />}
          <span>{testing ? 'Testing…' : 'Test'}</span>
        </button>
        <button type="submit" disabled={busy || !proxyUrl.trim()} className={PRIMARY_BUTTON}>
          <Plus className="w-3.5 h-3.5" />
          <span>Add Proxy</span>
        </button>
      </div>
    </form>
  );
}
