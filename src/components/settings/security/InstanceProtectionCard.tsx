'use client';

import { ShieldCheck } from 'lucide-react';
import SettingsCard from '../shared/SettingsCard';

interface Props {
  username: string;
  passkeyCount: number;
}

export default function InstanceProtectionCard({
  username,
  passkeyCount,
}: Props) {
  const passkeyLabel =
    passkeyCount === 1
      ? '1 passkey enrolled'
      : `${passkeyCount} passkeys enrolled`;

  return (
    <SettingsCard>
      <div className="flex items-start gap-3">
        <div className="p-2 rounded-lg bg-emerald-950/60 border border-emerald-800/60 flex-shrink-0">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-slate-100">
              Instance Access Protection
            </h3>
            <span className="inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold bg-emerald-950/60 text-emerald-300 border-emerald-800/60">
              Enabled (Locked)
            </span>
          </div>
          <p className="text-xs text-gunmetal-muted mt-1 leading-relaxed">
            Sign-in is required for dashboard pages and admin routes as{' '}
            <span className="text-slate-200 font-mono">&ldquo;{username}&rdquo;</span>{' '}
            ({passkeyLabel}).
          </p>
        </div>
      </div>
    </SettingsCard>
  );
}