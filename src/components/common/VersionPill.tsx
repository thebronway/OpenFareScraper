'use client';

import Link from 'next/link';
import { getVersionUpdateSeverity, type VersionUpdateSeverity } from '@/utils/semver';

interface VersionPillProps {
  version: string;
  latestVersion?: string | null;
  href?: string;
  size?: 'sm' | 'md';
  prefix?: string;
}

const SEVERITY_STYLES: Record<VersionUpdateSeverity, { base: string; hover: string }> = {
  none: {
    base: 'bg-gunmetal-canvas border-gunmetal-border text-slate-200',
    hover: 'hover:border-slate-500 hover:text-white hover:bg-gunmetal-border/60',
  },
  patch: {
    base: 'bg-amber-950/60 border-amber-800/60 text-amber-300',
    hover: 'hover:bg-amber-900/70 hover:border-amber-700/80 hover:text-amber-100',
  },
  minor: {
    base: 'bg-amber-950/60 border-amber-800/60 text-amber-300',
    hover: 'hover:bg-amber-900/70 hover:border-amber-700/80 hover:text-amber-100',
  },
  major: {
    base: 'bg-rose-950/60 border-rose-800/60 text-rose-300',
    hover: 'hover:bg-rose-900/75 hover:border-rose-700/80 hover:text-rose-100',
  },
};

export default function VersionPill({
  version,
  latestVersion = null,
  href,
  size = 'sm',
  prefix,
}: VersionPillProps) {
  const severity = getVersionUpdateSeverity(version, latestVersion);
  const style = SEVERITY_STYLES[severity];
  const pillSizeClass = 'px-2.5 py-0.5 text-xs font-semibold';
  const prefixSizeClass =
    size === 'md'
      ? 'text-base font-bold text-slate-100 font-mono'
      : 'text-sm font-medium text-gunmetal-muted group-hover:text-white transition-colors';
  const title =
    severity === 'major' && latestVersion
      ? `Major update available (v${latestVersion})`
      : (severity === 'minor' || severity === 'patch') && latestVersion
        ? `Update available (v${latestVersion})`
        : `OpenFareScraper v${version}`;

  const pillElement = (
    <span
      className={`inline-flex items-center rounded-full border font-mono transition-colors ${pillSizeClass} ${style.base} ${
        href ? style.hover : ''
      }`}
    >
      v{version}
    </span>
  );

  if (href) {
    return (
      <Link
        href={href}
        title={title}
        className="group inline-flex items-center gap-2"
      >
        {prefix && <span className={prefixSizeClass}>{prefix}</span>}
        {pillElement}
      </Link>
    );
  }

  return (
    <span title={title} className="inline-flex items-center gap-2.5">
      {prefix && <span className={prefixSizeClass}>{prefix}</span>}
      {pillElement}
    </span>
  );
}