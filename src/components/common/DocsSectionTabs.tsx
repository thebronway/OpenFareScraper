'use client';

import Link from 'next/link';
import { BookOpen, HelpCircle } from 'lucide-react';

interface DocsSectionTabsProps {
  activeTab: 'guide' | 'help';
}

export default function DocsSectionTabs({ activeTab }: DocsSectionTabsProps) {
  return (
    <div
      role="navigation"
      aria-label="Help section navigation"
      className="inline-flex items-center p-0.5 rounded-lg bg-gunmetal-card border border-gunmetal-border shadow-sm"
    >
      <Link
        href="/guide"
        aria-current={activeTab === 'guide' ? 'page' : undefined}
        className={`min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors ${
          activeTab === 'guide'
            ? 'bg-gunmetal-border border border-slate-500 text-slate-100 shadow-sm'
            : 'border border-transparent text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-canvas/70'
        }`}
      >
        <BookOpen className="w-4 h-4 text-sky-400" />
        <span>Architecture &amp; Setup Guide</span>
      </Link>
      <Link
        href="/help"
        aria-current={activeTab === 'help' ? 'page' : undefined}
        className={`min-h-[44px] sm:min-h-[36px] px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors ${
          activeTab === 'help'
            ? 'bg-gunmetal-border border border-slate-500 text-slate-100 shadow-sm'
            : 'border border-transparent text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-canvas/70'
        }`}
      >
        <HelpCircle className="w-4 h-4 text-sky-400" />
        <span>Help &amp; FAQ</span>
      </Link>
    </div>
  );
}