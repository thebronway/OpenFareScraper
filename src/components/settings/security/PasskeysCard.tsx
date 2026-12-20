'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { startRegistration } from '@simplewebauthn/browser';
import { AlertTriangle, Check, Cloud, Fingerprint, Loader2, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useFormatDateTime, type DateTimeFormatter } from '@/components/common/DateTimeProvider';
import type { AdminPasskeyRecord } from '@/types';
import SettingsCard from '../shared/SettingsCard';

interface Props {
  passkeys: AdminPasskeyRecord[];
  onPasskeysUpdated: (passkeys: AdminPasskeyRecord[]) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const IPV4_REGEX = /^\d{1,3}(?:\.\d{1,3}){3}$/;

function formatDate(format: DateTimeFormatter, iso?: string | null): string {
  if (!iso) return 'Never';
  return format(iso, { month: 'short', day: 'numeric', year: 'numeric' }, 'Unknown');
}

export default function PasskeysCard({
  passkeys,
  onPasskeysUpdated,
  onNotify,
}: Props) {
  const format = useFormatDateTime();
  const [deviceName, setDeviceName] = useState('');
  const [registering, setRegistering] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState('');
  const [savingRenameId, setSavingRenameId] = useState<number | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [envWarning, setEnvWarning] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const host = window.location.hostname.toLowerCase();
    const isRawIp = IPV4_REGEX.test(host) || host.includes(':');
    if (isRawIp) {
      setEnvWarning(
        `WebAuthn passkeys cannot be registered on raw IP addresses (${host}). Access OpenFareScraper over HTTPS with a domain name or localhost.`
      );
    } else if (!window.isSecureContext) {
      setEnvWarning(
        'WebAuthn passkeys require a secure context (HTTPS or localhost). Serve OpenFareScraper behind HTTPS to enroll passkeys.'
      );
    } else if (!window.PublicKeyCredential) {
      setEnvWarning(
        'This browser does not support WebAuthn passkeys.'
      );
    }
  }, []);

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = deviceName.trim();
    if (!trimmed || registering || envWarning) return;

    setRegistering(true);
    try {
      const optionsRes = await fetch('/api/admin/passkeys/register/options', {
        method: 'POST',
      });
      if (optionsRes.status === 401) {
        window.location.assign('/login?next=/settings/security');
        return;
      }
      const optionsData = await optionsRes.json().catch(() => ({}));
      if (!optionsRes.ok) {
        onNotify(
          optionsData.error || 'Failed to initialize passkey registration.',
          'error'
        );
        return;
      }

      const attestation = await startRegistration({ optionsJSON: optionsData });

      const verifyRes = await fetch('/api/admin/passkeys/register/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trimmed,
          response: attestation,
        }),
      });
      if (verifyRes.status === 401) {
        window.location.assign('/login?next=/settings/security');
        return;
      }
      const verifyData = await verifyRes.json().catch(() => ({}));
      if (!verifyRes.ok || !verifyData.ok) {
        onNotify(
          verifyData.error || 'Passkey registration verification failed.',
          'error'
        );
        return;
      }

      setDeviceName('');
      onPasskeysUpdated(verifyData.passkeys);
      onNotify(`Registered passkey "${trimmed}"`, 'success');
    } catch (err) {
      if (err instanceof Error && err.name === 'NotAllowedError') {
        onNotify('Passkey registration was cancelled or timed out.', 'error');
      } else {
        onNotify(
          err instanceof Error ? err.message : 'Passkey registration failed.',
          'error'
        );
      }
    } finally {
      setRegistering(false);
    }
  };

  const handleSaveRename = async (id: number) => {
    const trimmed = editingName.trim();
    if (!trimmed || savingRenameId !== null) return;
    setSavingRenameId(id);
    try {
      const res = await fetch(`/api/admin/passkeys/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      });
      if (res.status === 401) {
        window.location.assign('/login?next=/settings/security');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        onNotify(data.error || 'Failed to rename passkey.', 'error');
        return;
      }
      setEditingId(null);
      onPasskeysUpdated(data.passkeys);
      onNotify('Passkey renamed', 'success');
    } catch {
      onNotify('Network error renaming passkey.', 'error');
    } finally {
      setSavingRenameId(null);
    }
  };

  const handleRemove = async (item: AdminPasskeyRecord) => {
    if (removingId !== null) return;
    setRemovingId(item.id);
    try {
      const res = await fetch(`/api/admin/passkeys/${item.id}`, {
        method: 'DELETE',
      });
      if (res.status === 401) {
        window.location.assign('/login?next=/settings/security');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        onNotify(data.error || 'Failed to remove passkey.', 'error');
        return;
      }
      onPasskeysUpdated(data.passkeys);
      onNotify(`Removed passkey "${item.name}"`, 'success');
    } catch {
      onNotify('Network error removing passkey.', 'error');
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <SettingsCard className="space-y-4">
      <div className="flex items-start gap-2.5">
        <Fingerprint className="w-4 h-4 text-sky-400 mt-0.5 flex-shrink-0" />
        <div>
          <h3 className="text-sm font-bold text-slate-100">
            Passkeys (WebAuthn)
          </h3>
          <p className="text-xs text-gunmetal-muted mt-0.5">
            Register hardware security keys, Touch ID, Face ID, or password manager passkeys across multiple devices for fast phishing-resistant sign-in.
          </p>
        </div>
      </div>

      {envWarning && (
        <div className="p-3 rounded-lg bg-amber-950/35 border border-amber-700/60 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
          <span>{envWarning}</span>
        </div>
      )}

      <form
        onSubmit={handleRegister}
        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
      >
        <input
          type="text"
          maxLength={64}
          disabled={registering || Boolean(envWarning)}
          value={deviceName}
          onChange={(e) => setDeviceName(e.target.value)}
          placeholder="Device name (e.g. MacBook Touch ID, iPhone, YubiKey)"
          className="flex-1 min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-slate-500 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={registering || Boolean(envWarning) || !deviceName.trim()}
          className="min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg bg-slate-800/75 hover:bg-slate-700/85 border border-slate-500/80 hover:border-slate-400 text-slate-100 hover:text-white font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer flex-shrink-0"
        >
          {registering ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Plus className="w-3.5 h-3.5" />
          )}
          <span>{registering ? 'Registering...' : 'Register Passkey'}</span>
        </button>
      </form>

      {passkeys.length > 0 && (
        <div className="divide-y divide-gunmetal-border border border-gunmetal-border rounded-lg bg-gunmetal-card/90 overflow-hidden">
          {passkeys.map((item) => {
            const isEditing = editingId === item.id;
            return (
              <div
                key={item.id}
                className="p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={64}
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSaveRename(item.id);
                          } else if (e.key === 'Escape') {
                            setEditingId(null);
                          }
                        }}
                        className="w-full max-w-xs min-h-[44px] sm:min-h-[36px] px-2.5 py-1 rounded-md bg-gunmetal-canvas border border-slate-500 text-slate-100 text-sm sm:text-xs focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={savingRenameId === item.id || !editingName.trim()}
                        onClick={() => void handleSaveRename(item.id)}
                        className="min-h-[44px] sm:min-h-[36px] px-3 sm:px-2.5 py-1 rounded-md bg-emerald-950/60 hover:bg-emerald-900/75 border border-emerald-700/80 text-emerald-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-45"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Save</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel rename"
                        className="min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-md bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-slate-300 text-xs cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs sm:text-sm font-semibold text-slate-100 truncate">
                        {item.name}
                      </span>
                      {item.backedUp && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-sky-800/60 bg-sky-950/60 text-sky-300 text-[10px] font-semibold">
                          <Cloud className="w-3 h-3" />
                          <span>Synced</span>
                        </span>
                      )}
                    </div>
                  )}

                  <div className="text-[11px] text-gunmetal-muted">
                    Added {formatDate(format, item.createdAt)} · Last used{' '}
                    {formatDate(format, item.lastUsedAt)}
                  </div>
                </div>

                {!isEditing && (
                  <div className="flex items-center gap-2 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.id);
                        setEditingName(item.name);
                      }}
                      className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Rename</span>
                    </button>

                    <button
                      type="button"
                      disabled={removingId === item.id}
                      onClick={() => void handleRemove(item)}
                      className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md bg-rose-950/60 hover:bg-rose-900/80 border border-rose-700/80 text-xs font-semibold text-rose-200 hover:text-white inline-flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{removingId === item.id ? 'Removing...' : 'Remove'}</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </SettingsCard>
  );
}