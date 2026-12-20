'use client';

import type { ConnectionMode } from '@/types';

interface Props {
  mode: ConnectionMode;
  disabled: boolean;
  onChange: (mode: ConnectionMode) => void;
}

const OPTIONS: Array<{ id: ConnectionMode; label: string; detail: string }> = [
  {
    id: 'proxy_when_blocked',
    label: 'Use a proxy only when blocked',
    detail: 'Searches use the direct connection. Proxies are backups.',
  },
  {
    id: 'always_proxy',
    label: 'Always use a proxy',
    detail: 'Searches never use the direct connection.',
  },
];

export default function ConnectionModeToggle({ mode, disabled, onChange }: Props) {
  return (
    <div
      role="radiogroup"
      aria-label="When to use a proxy"
      className="grid grid-cols-1 sm:grid-cols-2 gap-2"
    >
      {OPTIONS.map((option) => {
        const active = option.id === mode;
        return (
          <button
            key={option.id}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => !active && onChange(option.id)}
            className={`min-h-[44px] px-3 py-2 rounded-lg text-left transition-colors disabled:opacity-45 cursor-pointer ${
              active
                ? 'bg-gunmetal-border border border-slate-500 text-slate-100 shadow-sm'
                : 'bg-gunmetal-canvas border border-gunmetal-border text-slate-300 hover:text-white hover:bg-gunmetal-border'
            }`}
          >
            <span className="block text-xs sm:text-sm font-semibold">{option.label}</span>
            <span className="block text-[11px] text-gunmetal-muted mt-0.5">{option.detail}</span>
          </button>
        );
      })}
    </div>
  );
}
