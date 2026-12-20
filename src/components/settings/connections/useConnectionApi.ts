'use client';

import { useState } from 'react';
import { UPDATES_CHANGED_EVENT } from '@/components/SystemBanners';
import type { PublicScraperSettings } from '@/types';

export type TestTarget =
  | { target: 'direct' }
  | { target: 'connection'; id: number }
  | { target: 'url'; proxyUrl: string };

interface ConnectionTestResult {
  ok: boolean;
  publicIp: string | null;
  latencyMs: number;
  error: string | null;
}

interface Options {
  onSettingsUpdated: (settings: PublicScraperSettings) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const LOGIN_REDIRECT = '/login?next=/settings/connections';

/** Sends connection changes and tests, one at a time, and reports the result in a toast. */
export function useConnectionApi({ onSettingsUpdated, onNotify }: Options) {
  const [busy, setBusy] = useState(false);
  const [testingKey, setTestingKey] = useState<string | null>(null);

  const send = async (
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    url: string,
    body: unknown,
    successMessage: string
  ): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (res.status === 401) {
        window.location.assign(LOGIN_REDIRECT);
        return false;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify(data.error ?? 'Could not save the change.', 'error');
        return false;
      }
      if (data.settings) onSettingsUpdated(data.settings);
      window.dispatchEvent(new Event(UPDATES_CHANGED_EVENT));
      onNotify(successMessage, 'success');
      return true;
    } catch {
      onNotify('Network error saving the change.', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Returns the public IP on success, so the row can show it. */
  const test = async (key: string, body: TestTarget, label: string): Promise<string | null> => {
    if (testingKey) return null;
    setTestingKey(key);
    try {
      const res = await fetch('/api/admin/connections/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.status === 401) {
        window.location.assign(LOGIN_REDIRECT);
        return null;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify(data.error ?? 'Connection test failed.', 'error');
        return null;
      }
      const result = data.result as ConnectionTestResult;
      if (result.ok && result.publicIp) {
        onNotify(`${label} works. Public IP ${result.publicIp} (${result.latencyMs} ms).`, 'success');
        return result.publicIp;
      }
      onNotify(`${label} failed: ${result.error ?? 'Unknown error.'}`, 'error');
      return null;
    } catch {
      onNotify('Network error running the connection test.', 'error');
      return null;
    } finally {
      setTestingKey(null);
    }
  };

  return { busy, testingKey, send, test };
}
