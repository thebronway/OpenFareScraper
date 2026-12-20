'use client';

import { Loader2, PlugZap } from 'lucide-react';
import type { ConnectionMode, ConnectionStatusItem } from '@/types';
import RestPills from './RestPills';
import { PILL, SECONDARY_BUTTON } from './connectionStyles';

interface Props {
  mode: ConnectionMode;
  rests: ConnectionStatusItem['rests'];
  testing: boolean;
  testDisabled: boolean;
  testedIp: string | null;
  onTest: () => void;
}

export default function DirectConnectionRow({ mode, rests, testing, testDisabled, testedIp, onTest }: Props) {
  const used = mode === 'proxy_when_blocked';
  return (
    <li className="rounded-lg border border-gunmetal-border bg-gunmetal-canvas/40 p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
      <div className="min-w-0 flex-1">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-semibold text-slate-100">Direct</span>
            {used ? (
              <span className={`${PILL} bg-emerald-950/60 text-emerald-300 border-emerald-800/60`}>Used first</span>
            ) : (
              <span className={`${PILL} bg-gunmetal-card text-gunmetal-muted border-gunmetal-border`}>Not used</span>
            )}
            {used && <RestPills rests={rests} />}
            {testedIp && (
              <span className={`${PILL} font-mono bg-emerald-950/60 text-emerald-300 border-emerald-800/60`}>
                Public IP: {testedIp}
              </span>
            )}
          </div>
          <p className="text-xs text-gunmetal-muted mt-0.5">This server&apos;s own internet connection, with no proxy.</p>
        </div>
      </div>
      <div className="flex sm:justify-end">
        <button type="button" disabled={testDisabled} onClick={onTest} className={SECONDARY_BUTTON}>
          {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PlugZap className="w-3.5 h-3.5" />}
          <span>{testing ? 'Testing…' : 'Test'}</span>
        </button>
      </div>
    </li>
  );
}
