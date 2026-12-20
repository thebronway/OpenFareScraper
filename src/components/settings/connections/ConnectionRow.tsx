'use client';

import { useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Pencil, PlugZap, Power, Trash2 } from 'lucide-react';
import type { ConnectionStatusItem, PublicConnection } from '@/types';
import RestPills from './RestPills';
import { ICON_BUTTON, PILL, PRIMARY_BUTTON, SECONDARY_BUTTON, TEXT_INPUT } from './connectionStyles';

interface Props {
  connection: PublicConnection;
  /** What this proxy does in the current mode, e.g. "1st" or "Backup 2"; null when it is not used */
  roleLabel: string | null;
  rests: ConnectionStatusItem['rests'];
  isFirst: boolean;
  isLast: boolean;
  busy: boolean;
  testing: boolean;
  testDisabled: boolean;
  testedIp: string | null;
  onMove: (direction: -1 | 1) => void;
  onToggle: () => void;
  onTest: () => void;
  onDelete: () => void;
  onSave: (changes: { name?: string; proxyUrl?: string }) => Promise<boolean>;
}

export default function ConnectionRow({
  connection,
  roleLabel,
  rests,
  isFirst,
  isLast,
  busy,
  testing,
  testDisabled,
  testedIp,
  onMove,
  onToggle,
  onTest,
  onDelete,
  onSave,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(connection.name);
  const [proxyUrl, setProxyUrl] = useState('');

  const startEditing = () => {
    setName(connection.name);
    setProxyUrl('');
    setEditing(true);
  };

  const save = async () => {
    const changes: { name?: string; proxyUrl?: string } = {};
    if (name.trim() && name.trim() !== connection.name) changes.name = name.trim();
    if (proxyUrl.trim()) changes.proxyUrl = proxyUrl.trim();
    if (Object.keys(changes).length === 0) {
      setEditing(false);
      return;
    }
    if (await onSave(changes)) setEditing(false);
  };

  if (editing) {
    return (
      <li className="rounded-lg border border-slate-500/70 bg-gunmetal-canvas/60 p-3 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2">
          <div>
            <label htmlFor={`conn-name-${connection.id}`} className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
              Name
            </label>
            <input
              id={`conn-name-${connection.id}`}
              type="text"
              maxLength={40}
              value={name}
              disabled={busy}
              onChange={(e) => setName(e.target.value)}
              className={TEXT_INPUT}
            />
          </div>
          <div>
            <label htmlFor={`conn-url-${connection.id}`} className="block text-[11px] font-semibold uppercase tracking-wider text-slate-300 mb-1">
              New proxy URL
            </label>
            <input
              id={`conn-url-${connection.id}`}
              type="url"
              autoComplete="off"
              spellCheck={false}
              maxLength={512}
              value={proxyUrl}
              disabled={busy}
              placeholder="Leave empty to keep the saved address"
              onChange={(e) => setProxyUrl(e.target.value)}
              className={`${TEXT_INPUT} font-mono`}
            />
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={() => setEditing(false)} className={SECONDARY_BUTTON}>
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={() => void save()} className={PRIMARY_BUTTON}>
            Save
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="rounded-lg border border-gunmetal-border bg-gunmetal-canvas/40 p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
      <div className="min-w-0 flex-1">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-semibold text-slate-100 truncate">{connection.name}</span>
            {roleLabel ? (
              <span className={`${PILL} bg-emerald-950/60 text-emerald-300 border-emerald-800/60`}>{roleLabel}</span>
            ) : !connection.enabled ? (
              <span className={`${PILL} bg-gunmetal-card text-gunmetal-muted border-gunmetal-border`}>Off</span>
            ) : null}
            {connection.unreadable && (
              <span className={`${PILL} bg-rose-950/60 text-rose-300 border-rose-800/60`}>Address unreadable</span>
            )}
            <RestPills rests={rests} />
            {testedIp && (
              <span className={`${PILL} font-mono bg-emerald-950/60 text-emerald-300 border-emerald-800/60`}>
                Public IP: {testedIp}
              </span>
            )}
          </div>
          <p className="text-xs font-mono text-gunmetal-muted truncate mt-0.5">{connection.maskedUrl}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
        <button type="button" aria-label={`Move ${connection.name} up`} disabled={busy || isFirst} onClick={() => onMove(-1)} className={ICON_BUTTON}>
          <ArrowUp className="w-4 h-4" />
        </button>
        <button type="button" aria-label={`Move ${connection.name} down`} disabled={busy || isLast} onClick={() => onMove(1)} className={ICON_BUTTON}>
          <ArrowDown className="w-4 h-4" />
        </button>
        <button type="button" disabled={testDisabled || connection.unreadable} onClick={onTest} className={SECONDARY_BUTTON}>
          {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PlugZap className="w-3.5 h-3.5" />}
          <span>{testing ? 'Testing…' : 'Test'}</span>
        </button>
        <button type="button" disabled={busy} onClick={onToggle} className={SECONDARY_BUTTON}>
          <Power className="w-3.5 h-3.5" />
          <span>{connection.enabled ? 'Turn Off' : 'Turn On'}</span>
        </button>
        <button type="button" disabled={busy} onClick={startEditing} className={SECONDARY_BUTTON}>
          <Pencil className="w-3.5 h-3.5" />
          <span>Edit</span>
        </button>
        <button type="button" aria-label={`Delete ${connection.name}`} disabled={busy} onClick={onDelete} className={ICON_BUTTON}>
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </li>
  );
}
