'use client';

import { useEffect, useState, FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import { startAuthentication } from '@simplewebauthn/browser';
import { AlertCircle, Check, Eye, EyeOff, Fingerprint, Loader2, Lock, ShieldCheck, X } from 'lucide-react';
import { sanitizeRedirectPath } from '@/utils/redirect';

interface LoginFormProps {
  hasAdminPassword: boolean;
  hasPasskeys: boolean;
  defaultUsername: string;
}

export default function LoginForm({
  hasAdminPassword,
  hasPasskeys,
  defaultUsername,
}: LoginFormProps) {
  const searchParams = useSearchParams();
  const safeNext = sanitizeRedirectPath(searchParams.get('next'), '/dashboard');
  const isSetup = !hasAdminPassword;

  const [username, setUsername] = useState(isSetup ? defaultUsername || 'admin' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);

  const lengthMet = password.length >= 10;
  const upperMet = /[A-Z]/.test(password);
  const lowerMet = /[a-z]/.test(password);
  const numOrSymMet = /[^A-Za-z]/.test(password);
  const setupPasswordValid =
    lengthMet && upperMet && lowerMet && numOrSymMet && password === confirmPassword;

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || passkeyLoading || cooldownSeconds > 0) return;

    setError('');
    setSubmitting(true);

    try {
      const payload = isSetup
        ? { action: 'setup', username: username.trim(), password, confirmPassword }
        : { action: 'login', username: username.trim(), password };

      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.ok) {
        window.location.assign(safeNext);
        return;
      }

      if (res.status === 429) {
        const retryHeader = Number(res.headers.get('Retry-After'));
        if (Number.isFinite(retryHeader) && retryHeader > 0) {
          setCooldownSeconds(retryHeader);
        }
      }

      setError(data.error || 'Authentication failed. Please check your credentials.');
    } catch {
      setError('Unable to reach OpenFareScraper server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePasskeySignIn = async () => {
    if (submitting || passkeyLoading || cooldownSeconds > 0) return;
    setError('');
    setPasskeyLoading(true);

    try {
      const optionsRes = await fetch('/api/admin/passkeys/login/options', {
        method: 'POST',
      });
      const optionsData = await optionsRes.json().catch(() => ({}));
      if (!optionsRes.ok) {
        if (optionsRes.status === 429) {
          const retryHeader = Number(optionsRes.headers.get('Retry-After'));
          if (Number.isFinite(retryHeader) && retryHeader > 0) {
            setCooldownSeconds(retryHeader);
          }
        }
        setError(optionsData.error || 'Unable to start passkey sign-in.');
        return;
      }

      const assertion = await startAuthentication({ optionsJSON: optionsData });

      const verifyRes = await fetch('/api/admin/passkeys/login/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(assertion),
      });
      const verifyData = await verifyRes.json().catch(() => ({}));
      if (verifyRes.ok && verifyData.ok) {
        window.location.assign(safeNext);
        return;
      }

      setError(verifyData.error || 'Passkey verification failed.');
    } catch (err) {
      if (err instanceof Error && err.name === 'NotAllowedError') {
        setError('Passkey prompt was cancelled or timed out.');
      } else {
        setError(err instanceof Error ? err.message : 'Passkey sign-in failed.');
      }
    } finally {
      setPasskeyLoading(false);
    }
  };

  return (
    <div className="min-h-[75vh] flex flex-col items-center justify-center px-4">
      <div className="w-full max-w-md bg-gunmetal-card border border-gunmetal-border rounded-xl shadow-2xl p-6 sm:p-8">
        <div className="flex flex-col items-center text-center mb-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/OpenFareScraper-icon-sm.png"
            alt="OpenFareScraper Logo"
            className="h-[46px] w-auto object-contain rounded mb-3"
          />
          <h1 className="text-xl font-bold text-slate-100 tracking-tight">
            {isSetup ? 'Set Up OpenFareScraper' : 'Sign in to OpenFareScraper'}
          </h1>
          <p className="text-xs text-gunmetal-muted mt-1 leading-relaxed">
            {isSetup
              ? 'Create an administrator account to secure your scraper dashboard and API keys.'
              : 'Enter your administrator credentials to manage engine guardrails and API keys.'}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 p-3 rounded-md bg-rose-950/45 border border-rose-700/70 text-rose-200 text-xs flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
            <span>
              {error}
              {cooldownSeconds > 0 ? ` (${cooldownSeconds}s remaining)` : ''}
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="ofs-admin-username"
              className="block text-xs font-semibold text-slate-300 mb-1.5"
            >
              Username
            </label>
            <input
              id="ofs-admin-username"
              name="username"
              type="text"
              autoComplete="username"
              required
              disabled={submitting || passkeyLoading || cooldownSeconds > 0}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin"
              className="w-full min-h-[44px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-slate-400 transition-colors disabled:opacity-50"
            />
          </div>

          <div>
            <label
              htmlFor="ofs-admin-password"
              className="block text-xs font-semibold text-slate-300 mb-1.5"
            >
              {isSetup ? 'New Password (min 10 characters)' : 'Password'}
            </label>
            <div className="relative">
              <input
                id="ofs-admin-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={isSetup ? 'new-password' : 'current-password'}
                required
                minLength={isSetup ? 10 : 1}
                disabled={submitting || passkeyLoading || cooldownSeconds > 0}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full min-h-[44px] pl-3 pr-10 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-slate-400 transition-colors disabled:opacity-50"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 px-3 flex items-center text-gunmetal-muted hover:text-slate-200 transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {isSetup && (
            <>
              <div>
                <label
                  htmlFor="ofs-confirm-password"
                  className="block text-xs font-semibold text-slate-300 mb-1.5"
                >
                  Confirm Password
                </label>
                <input
                  id="ofs-confirm-password"
                  name="confirmPassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={10}
                  disabled={submitting}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full min-h-[44px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-slate-400 transition-colors disabled:opacity-50"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: '10+ characters', met: lengthMet },
                  { label: 'Uppercase letter', met: upperMet },
                  { label: 'Lowercase letter', met: lowerMet },
                  { label: 'Number or symbol', met: numOrSymMet },
                ].map((rule) => (
                  <span
                    key={rule.label}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${
                      rule.met
                        ? 'bg-emerald-950/40 border-emerald-800/60 text-emerald-300'
                        : 'bg-gunmetal-canvas border-gunmetal-border text-gunmetal-muted'
                    }`}
                  >
                    {rule.met ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <X className="w-3 h-3 text-slate-500" />
                    )}
                    <span>{rule.label}</span>
                  </span>
                ))}
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={
              submitting ||
              passkeyLoading ||
              cooldownSeconds > 0 ||
              !username.trim() ||
              !password ||
              (isSetup && !setupPasswordValid)
            }
            className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-slate-800/75 hover:bg-slate-700/85 border border-slate-500/80 hover:border-slate-400 text-slate-100 hover:text-white font-semibold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{isSetup ? 'Saving Credentials...' : 'Signing In...'}</span>
              </>
            ) : cooldownSeconds > 0 ? (
              <>
                <Lock className="w-4 h-4 text-amber-400" />
                <span>Locked ({cooldownSeconds}s)</span>
              </>
            ) : isSetup ? (
              <>
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Save Credentials &amp; Continue</span>
              </>
            ) : (
              <>
                <Lock className="w-4 h-4" />
                <span>Sign In</span>
              </>
            )}
          </button>
        </form>

        {!isSetup && hasPasskeys && (
          <div className="mt-4 pt-4 border-t border-gunmetal-border space-y-3">
            <button
              type="button"
              onClick={handlePasskeySignIn}
              disabled={submitting || passkeyLoading || cooldownSeconds > 0}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-slate-200 hover:text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer"
            >
              {passkeyLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
                  <span>Waiting for Passkey...</span>
                </>
              ) : (
                <>
                  <Fingerprint className="w-4 h-4 text-sky-400" />
                  <span>Sign in with Passkey</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}