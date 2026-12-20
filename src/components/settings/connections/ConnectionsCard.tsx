'use client';

import { useState } from 'react';
import Link from 'next/link';
import { GlobeLock } from 'lucide-react';
import type { ConnectionMode, PublicScraperSettings } from '@/types';
import SettingsCard from '../shared/SettingsCard';
import AddProxyForm from './AddProxyForm';
import ConnectionModeToggle from './ConnectionModeToggle';
import ConnectionRow from './ConnectionRow';
import DeleteConnectionModal from './DeleteConnectionModal';
import DirectConnectionRow from './DirectConnectionRow';
import { proxyRoleLabels } from './connectionRoles';
import { useConnectionApi } from './useConnectionApi';

interface Props {
  settings: PublicScraperSettings;
  onSettingsUpdated: (settings: PublicScraperSettings) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const MAX_PROXIES = 10;

function nextDefaultName(names: string[]): string {
  let n = names.length + 1;
  while (names.includes(`Proxy ${n}`)) n += 1;
  return `Proxy ${n}`;
}

export default function ConnectionsCard({ settings, onSettingsUpdated, onNotify }: Props) {
  const { busy, testingKey, send, test } = useConnectionApi({ onSettingsUpdated, onNotify });
  const [testedIps, setTestedIps] = useState<Record<string, string>>({});
  const [pendingDelete, setPendingDelete] = useState<{ id: number; name: string } | null>(null);

  const connections = settings.connections;
  const mode = settings.connectionMode;
  const roleLabels = proxyRoleLabels(mode, connections);
  const restsById = new Map(settings.connectionStatus.connections.map((c) => [c.id, c.rests]));

  const runTest = async (key: string, body: Parameters<typeof test>[1], label: string) => {
    const ip = await test(key, body, label);
    setTestedIps((prev) => {
      const next = { ...prev };
      if (ip) next[key] = ip;
      else delete next[key];
      return next;
    });
  };

  const changeMode = (next: ConnectionMode) =>
    void send(
      'PATCH',
      '/api/admin/settings',
      { connectionMode: next },
      next === 'always_proxy'
        ? 'Searches now always use a proxy'
        : 'Searches now use the direct connection, with proxies as backups'
    );

  const move = (index: number, direction: -1 | 1) => {
    const ids = connections.map((c) => c.id);
    const target = index + direction;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    void send('PUT', '/api/admin/connections/order', { ids }, 'Proxy order saved');
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const ok = await send(
      'DELETE',
      `/api/admin/connections/${pendingDelete.id}`,
      undefined,
      `${pendingDelete.name} deleted`
    );
    if (ok) setPendingDelete(null);
  };

  return (
    <SettingsCard className="space-y-4">
      <div className="flex items-start gap-2.5">
        <GlobeLock className="w-4 h-4 text-sky-400 mt-0.5 flex-shrink-0" />
        <div>
          <h3 className="text-sm font-bold text-slate-100">Connections</h3>
          <p className="text-xs text-gunmetal-muted mt-0.5">
            Choose how Chromium reaches Google Flights and KAYAK: directly, or through HTTP, HTTPS or SOCKS5 proxies tried in the order below.
          </p>
        </div>
      </div>

      <ConnectionModeToggle mode={mode} disabled={busy} onChange={changeMode} />

      <p className="text-xs text-gunmetal-muted leading-relaxed">
        A search moves to the next connection only when the current one is blocked by a site or offline, and retries once. Hourly and daily limits count searches on all connections together.{' '}
        <Link href="/guide#connections" className="text-slate-200 hover:text-white underline underline-offset-2">
          How switching works
        </Link>
        {' · '}
        <Link href="/help#connections" className="text-slate-200 hover:text-white underline underline-offset-2">
          Connections FAQ
        </Link>
      </p>

      <ul className="space-y-2">
        <DirectConnectionRow
          mode={mode}
          rests={restsById.get(null) ?? []}
          testing={testingKey === 'direct'}
          testDisabled={testingKey !== null}
          testedIp={testedIps.direct ?? null}
          onTest={() => void runTest('direct', { target: 'direct' }, 'Direct connection')}
        />
        {connections.map((connection, index) => (
          <ConnectionRow
            key={connection.id}
            connection={connection}
            roleLabel={roleLabels[index]}
            rests={restsById.get(connection.id) ?? []}
            isFirst={index === 0}
            isLast={index === connections.length - 1}
            busy={busy}
            testing={testingKey === `c${connection.id}`}
            testDisabled={testingKey !== null}
            testedIp={testedIps[`c${connection.id}`] ?? null}
            onMove={(direction) => move(index, direction)}
            onToggle={() =>
              void send(
                'PATCH',
                `/api/admin/connections/${connection.id}`,
                { enabled: !connection.enabled },
                `${connection.name} turned ${connection.enabled ? 'off' : 'on'}`
              )
            }
            onTest={() =>
              void runTest(`c${connection.id}`, { target: 'connection', id: connection.id }, connection.name)
            }
            onDelete={() => setPendingDelete({ id: connection.id, name: connection.name })}
            onSave={async (changes) => {
              const ok = await send('PATCH', `/api/admin/connections/${connection.id}`, changes, `${changes.name ?? connection.name} saved`);
              if (ok) {
                setTestedIps((prev) => {
                  const next = { ...prev };
                  delete next[`c${connection.id}`];
                  return next;
                });
              }
              return ok;
            }}
          />
        ))}
      </ul>

      {connections.length === 0 && (
        <p className="text-xs text-gunmetal-muted">No proxies saved. Searches use the direct connection.</p>
      )}

      <div className="pt-3 border-t border-gunmetal-border">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">Add a proxy</h4>
        <AddProxyForm
          busy={busy}
          testing={testingKey === 'new'}
          testDisabled={testingKey !== null}
          atLimit={connections.length >= MAX_PROXIES}
          defaultName={nextDefaultName(connections.map((c) => c.name))}
          onAdd={(name, proxyUrl) =>
            send('POST', '/api/admin/connections', { name, proxyUrl }, `${name} added`)
          }
          onTest={(proxyUrl) => void runTest('new', { target: 'url', proxyUrl }, 'Proxy')}
        />
      </div>

      <DeleteConnectionModal
        name={pendingDelete?.name ?? null}
        deleting={busy}
        onConfirm={() => void confirmDelete()}
        onCancel={() => !busy && setPendingDelete(null)}
      />
    </SettingsCard>
  );
}
