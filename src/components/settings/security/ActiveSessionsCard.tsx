'use client';

import { useState } from 'react';
import { ChevronDown, Clock, Laptop, LogOut } from 'lucide-react';
import type { AdminSessionRecord, PublicScraperSettings } from '@/types';
import SettingsCard from '../shared/SettingsCard';

interface Props {
  sessions: AdminSessionRecord[];
  sessionTtlDays: number;
  onSessionsUpdated: (sessions: AdminSessionRecord[]) => void;
  onSettingsUpdated: (settings: PublicScraperSettings) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

const SESSION_LIFETIME_OPTIONS = [
  { value: 1, label: '1 Day' },
  { value: 7, label: '7 Days' },
  { value: 14, label: '14 Days' },
  { value: 30, label: '30 Days (Default)' },
  { value: 90, label: '90 Days' },
];

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ActiveSessionsCard({
  sessions,
  sessionTtlDays,
  onSessionsUpdated,
  onSettingsUpdated,
  onNotify,
}: Props) {
  const [updatingTtl, setUpdatingTtl] = useState(false);
  const [revokingId, setRevokingId] = useState<number | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);

  const otherSessionCount = sessions.filter((s) => !s.isCurrent).length;

  const handleTtlChange = async (nextDays: number) => {
    if (updatingTtl || nextDays === sessionTtlDays) return;
    setUpdatingTtl(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionTtlDays: nextDays }),
      });
      if (res.status === 401) {
        window.location.assign('/login?next=/settings/security');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify(data.error || 'Failed to update session lifetime.', 'error');
        return;
      }
      onSettingsUpdated(data.settings);
      onNotify(`Session lifetime set to ${nextDays} day${nextDays === 1 ? '' : 's'}`, 'success');
    } catch {
      onNotify('Network error updating session lifetime.', 'error');
    } finally {
      setUpdatingTtl(false);
    }
  };

  const handleRevokeSession = async (session: AdminSessionRecord) => {
    if (revokingId !== null) return;
    setRevokingId(session.id);
    try {
      const res = await fetch(`/api/admin/sessions/${session.id}`, {
        method: 'DELETE',
      });
      if (res.status === 401) {
        window.location.assign('/login?next=/settings/security');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        onNotify(data.error || 'Failed to revoke session.', 'error');
        return;
      }
      if (data.revokedCurrent) {
        window.location.assign('/login');
        return;
      }
      onSessionsUpdated(data.sessions);
      onNotify(`Revoked session (${session.deviceLabel})`, 'success');
    } catch {
      onNotify('Network error revoking session.', 'error');
    } finally {
      setRevokingId(null);
    }
  };

  const handleRevokeOthers = async () => {
    if (revokingOthers || otherSessionCount === 0) return;
    setRevokingOthers(true);
    try {
      const res = await fetch('/api/admin/sessions', { method: 'DELETE' });
      if (res.status === 401) {
        window.location.assign('/login?next=/settings/security');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        onNotify(data.error || 'Failed to sign out other sessions.', 'error');
        return;
      }
      onSessionsUpdated(data.sessions);
      onNotify(
        `Signed out ${data.revokedCount} other session${data.revokedCount === 1 ? '' : 's'}`,
        'success'
      );
    } catch {
      onNotify('Network error signing out other sessions.', 'error');
    } finally {
      setRevokingOthers(false);
    }
  };

  return (
    <SettingsCard className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Laptop className="w-4 h-4 text-slate-300 mt-0.5 flex-shrink-0" />
          <div>
            <h3 className="text-sm font-bold text-slate-100">
              Active Sessions
            </h3>
            <p className="text-xs text-gunmetal-muted mt-0.5">
              Sessions are stored in SQLite and checked on every API request for immediate revocation.
            </p>
          </div>
        </div>

        {otherSessionCount > 0 && (
          <button
            type="button"
            disabled={revokingOthers}
            onClick={() => void handleRevokeOthers()}
            className="self-start sm:self-center min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md bg-gunmetal-card hover:bg-rose-950/60 border border-gunmetal-border hover:border-rose-700/80 text-xs font-semibold text-slate-200 hover:text-rose-200 inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer flex-shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>
              {revokingOthers
                ? 'Signing Out...'
                : `Sign Out Other Sessions (${otherSessionCount})`}
            </span>
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 pb-2 border-b border-gunmetal-border/70">
        <div>
          <p className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-sky-400" />
            <span>Session Lifetime</span>
          </p>
          <p className="text-[11px] text-gunmetal-muted mt-0.5">
            Controls how long newly signed-in devices stay authenticated before requiring sign-in again.
          </p>
        </div>

        <div className="relative sm:w-52 flex-shrink-0">
          <select
            value={sessionTtlDays}
            disabled={updatingTtl}
            aria-label="Session lifetime"
            onChange={(e) => void handleTtlChange(Number(e.target.value))}
            className="w-full appearance-none min-h-[44px] sm:min-h-[38px] pl-3 pr-9 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-sm sm:text-xs font-semibold text-slate-200 focus:outline-none focus:border-slate-500 disabled:opacity-50 cursor-pointer"
          >
            {SESSION_LIFETIME_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown className="w-4 h-4 text-gunmetal-muted pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
        </div>
      </div>

      <div className="divide-y divide-gunmetal-border border border-gunmetal-border rounded-lg bg-gunmetal-card/90 overflow-hidden">
        {sessions.map((session) => (
          <div
            key={session.id}
            className="p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs sm:text-sm font-semibold text-slate-100">
                  {session.deviceLabel}
                </span>
                {session.isCurrent && (
                  <span className="px-2 py-0.5 rounded border border-emerald-800/60 bg-emerald-950/60 text-emerald-300 text-[10px] font-semibold">
                    Current Session
                  </span>
                )}
              </div>
              <div className="text-[11px] text-gunmetal-muted flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>User: {session.username}</span>
                <span>·</span>
                <span>IP: {session.ipAddress}</span>
                <span>·</span>
                <span>Last active {formatDateTime(session.lastActiveAt)}</span>
                <span>·</span>
                <span>Expires {formatDateTime(session.expiresAt)}</span>
              </div>
            </div>

            <div className="self-end sm:self-center">
              <button
                type="button"
                disabled={revokingId === session.id}
                onClick={() => void handleRevokeSession(session)}
                className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md bg-rose-950/60 hover:bg-rose-900/80 border border-rose-700/80 text-xs font-semibold text-rose-200 hover:text-white inline-flex items-center gap-1.5 shadow-sm transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>
                  {revokingId === session.id
                    ? 'Working...'
                    : session.isCurrent
                      ? 'Sign Out'
                      : 'Revoke'}
                </span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </SettingsCard>
  );
}