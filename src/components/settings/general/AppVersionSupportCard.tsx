'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BookOpen, Coffee, Container, ExternalLink, FileJson, Github, Globe, HelpCircle, Loader2, RefreshCw } from 'lucide-react';
import { useFormatDateTime } from '@/components/common/DateTimeProvider';
import VersionPill from '@/components/common/VersionPill';
import { UPDATES_CHANGED_EVENT } from '@/components/SystemBanners';
import type { PublicScraperSettings } from '@/types';
import { DOCS_LINKS } from '@/utils/docsLinks';
import packageInfo from '../../../../package.json';
import SettingsCard from '../shared/SettingsCard';

interface Props {
  settings: PublicScraperSettings;
  onSettingsUpdated: (settings: PublicScraperSettings) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export default function AppVersionSupportCard({
  settings,
  onSettingsUpdated,
  onNotify,
}: Props) {
  const formatDate = useFormatDateTime();
  const [toggling, setToggling] = useState(false);
  const [checking, setChecking] = useState(false);

  const handleToggleUpdateSync = async (enabled: boolean) => {
    if (toggling) return;
    setToggling(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ updateCheckEnabled: enabled }),
      });
      if (res.status === 401) {
        window.location.assign('/login?next=/settings/general');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify(data.error || 'Failed to update GitHub sync preference.', 'error');
        return;
      }
      onSettingsUpdated(data.settings);
      window.dispatchEvent(new Event(UPDATES_CHANGED_EVENT));
      onNotify(
        enabled
          ? 'Automatic 24-hour GitHub update sync enabled'
          : 'Automatic GitHub update sync disabled',
        'success'
      );
    } catch {
      onNotify('Network error updating GitHub sync preference.', 'error');
    } finally {
      setToggling(false);
    }
  };

  const handleCheckNow = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const res = await fetch('/api/admin/updates', { method: 'POST' });
      if (res.status === 401) {
        window.location.assign('/login?next=/settings/general');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotify(data.error || 'Failed to check GitHub for updates.', 'error');
        return;
      }
      onSettingsUpdated({
        ...settings,
        lastUpdateCheckAt: data.lastCheckedAt ?? new Date().toISOString(),
        latestVersion: data.latestVersion ?? settings.latestVersion,
      });
      window.dispatchEvent(new Event(UPDATES_CHANGED_EVENT));
      onNotify(
        data.updateAvailable && data.latestVersion
          ? `Update available: OpenFareScraper v${data.latestVersion}`
          : `Up to date (v${packageInfo.version})`,
        'success'
      );
    } catch {
      onNotify('Network error checking GitHub for updates.', 'error');
    } finally {
      setChecking(false);
    }
  };

  return (
    <SettingsCard className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-gunmetal-border/70">
        <div className="space-y-1">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Application Version
          </h4>
          <div className="flex flex-wrap items-center gap-2.5">
            <VersionPill
              prefix="OpenFareScraper"
              version={packageInfo.version}
              latestVersion={settings.latestVersion}
              size="md"
            />
            <span className="inline-flex items-center px-2.5 py-0.5 rounded border text-xs font-semibold bg-sky-950/60 text-sky-300 border-sky-800/60">
              REST API v1
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={DOCS_LINKS.website}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] sm:min-h-[36px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border hover:border-slate-500 hover:bg-gunmetal-border/40 text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <Globe className="w-3.5 h-3.5 text-sky-400" />
            <span>Website</span>
            <ExternalLink className="w-3 h-3 text-gunmetal-muted" />
          </a>
          <a
            href="https://github.com/thebronway/OpenFareScraper/blob/main/CHANGELOG.md"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] sm:min-h-[36px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border hover:border-slate-500 hover:bg-gunmetal-border/40 text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5 text-sky-400" />
            <span>Release Notes</span>
            <ExternalLink className="w-3 h-3 text-gunmetal-muted" />
          </a>
          <a
            href="https://hub.docker.com/r/thebronway/openfarescraper"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] sm:min-h-[36px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border hover:border-slate-500 hover:bg-gunmetal-border/40 text-slate-200 hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <Container className="w-3.5 h-3.5 text-sky-400" />
            <span>Docker Hub</span>
            <ExternalLink className="w-3 h-3 text-gunmetal-muted" />
          </a>
        </div>
      </div>

      <div className="p-3 rounded-md bg-gunmetal-canvas border border-gunmetal-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <label className="min-h-[44px] sm:min-h-0 flex items-start gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={settings.updateCheckEnabled}
            disabled={toggling}
            onChange={(e) => void handleToggleUpdateSync(e.target.checked)}
            className="w-4 h-4 mt-0.5 accent-slate-500 rounded cursor-pointer"
          />
          <span className="text-xs">
            <span className="font-semibold text-slate-200 block">
              Check GitHub for updates &amp; announcements every 24 hours
            </span>
            <span className="text-gunmetal-muted block mt-0.5">
              {settings.lastUpdateCheckAt
                ? `Last checked: ${formatDate(settings.lastUpdateCheckAt)}`
                : 'Not checked yet'}
              {settings.latestVersion ? ` · Latest on GitHub: v${settings.latestVersion}` : ''}
            </span>
          </span>
        </label>

        <button
          type="button"
          disabled={checking}
          onClick={() => void handleCheckNow()}
          className="self-start sm:self-center min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md bg-gunmetal-card hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1.5 transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer flex-shrink-0"
        >
          {checking ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5 text-sky-400" />
          )}
          <span>{checking ? 'Checking...' : 'Check Now'}</span>
        </button>
      </div>

      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2.5">
          Documentation, Help &amp; Support
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Link
            href="/guide"
            className="min-h-[44px] p-3 rounded-md bg-gunmetal-canvas border border-gunmetal-border hover:border-slate-500 hover:bg-gunmetal-border/40 transition-colors flex items-center gap-2.5 text-xs font-semibold text-slate-200 group"
          >
            <BookOpen className="w-4 h-4 text-sky-400 group-hover:scale-110 transition-transform" />
            <span>Architecture Guide</span>
          </Link>

          <Link
            href="/help"
            className="min-h-[44px] p-3 rounded-md bg-gunmetal-canvas border border-gunmetal-border hover:border-slate-500 hover:bg-gunmetal-border/40 transition-colors flex items-center gap-2.5 text-xs font-semibold text-slate-200 group"
          >
            <HelpCircle className="w-4 h-4 text-sky-400 group-hover:scale-110 transition-transform" />
            <span>Help &amp; FAQ Center</span>
          </Link>

          <Link
            href="/api-docs"
            className="min-h-[44px] p-3 rounded-md bg-gunmetal-canvas border border-gunmetal-border hover:border-slate-500 hover:bg-gunmetal-border/40 transition-colors flex items-center gap-2.5 text-xs font-semibold text-slate-200 group"
          >
            <FileJson className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition-transform" />
            <span>API Reference</span>
          </Link>

          <a
            href="https://brian.conway.im/"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] p-3 rounded-md bg-gunmetal-canvas border border-gunmetal-border hover:border-slate-500 hover:bg-gunmetal-border/40 transition-colors flex items-center gap-2.5 text-xs font-semibold text-slate-200 group"
          >
            <Globe className="w-4 h-4 text-emerald-400 group-hover:scale-110 transition-transform" />
            <span>Developer&apos;s Website</span>
            <ExternalLink className="w-3 h-3 text-gunmetal-muted ml-auto" />
          </a>

          <a
            href="https://github.com/thebronway/OpenFareScraper/issues"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] p-3 rounded-md bg-gunmetal-canvas border border-gunmetal-border hover:border-slate-500 hover:bg-gunmetal-border/40 transition-colors flex items-center gap-2.5 text-xs font-semibold text-slate-200 group"
          >
            <Github className="w-4 h-4 text-purple-400 group-hover:scale-110 transition-transform" />
            <span>Report An Issue</span>
            <ExternalLink className="w-3 h-3 text-gunmetal-muted ml-auto" />
          </a>

          <a
            href="https://buymeacoffee.com/brianconway"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] p-3 rounded-md bg-gunmetal-canvas border border-gunmetal-border hover:border-slate-500 hover:bg-gunmetal-border/40 transition-colors flex items-center gap-2.5 text-xs font-semibold text-slate-200 group"
          >
            <Coffee className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform" />
            <span>Support OpenFareScraper</span>
            <ExternalLink className="w-3 h-3 text-gunmetal-muted ml-auto" />
          </a>
        </div>
      </div>
    </SettingsCard>
  );
}