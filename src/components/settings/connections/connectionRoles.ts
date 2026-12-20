import type { ConnectionMode } from '@/types';

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];

/** Labels each proxy with what it does in this mode. Proxies that are off or unreadable get none. */
export function proxyRoleLabels(
  mode: ConnectionMode,
  connections: Array<{ enabled: boolean; unreadable: boolean }>
): Array<string | null> {
  let used = 0;
  return connections.map((c) => {
    if (!c.enabled || c.unreadable) return null;
    used += 1;
    return mode === 'always_proxy' ? ORDINALS[used - 1] ?? `${used}th` : `Backup ${used}`;
  });
}
