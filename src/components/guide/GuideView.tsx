'use client';

import { BookOpen, ExternalLink } from 'lucide-react';
import DocsSectionTabs from '@/components/common/DocsSectionTabs';
import { DOCS_LINKS } from '@/utils/docsLinks';
import { GUIDE_SECTIONS } from './guideData';
import WorkflowStepCard from './WorkflowStepCard';

export default function GuideView() {
  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-sky-400 flex-shrink-0" />
            <h1 className="text-2xl font-bold text-slate-100">
              Architecture &amp; Setup Guide
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-gunmetal-muted max-w-2xl leading-relaxed">
            A high-level reference for how OpenFareScraper&apos;s FlightSentry bridge, dual-engine Google Flights &amp; KAYAK routing, multi-stop extraction, independent anti-bot guardrails, and Docker runtime work together.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
          <DocsSectionTabs activeTab="guide" />
          <a
            href={DOCS_LINKS.readme}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-lg bg-slate-800/75 hover:bg-slate-700/85 border border-slate-500/80 hover:border-slate-400 text-xs sm:text-sm font-semibold text-slate-100 hover:text-white shadow-sm inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Full Documentation</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Jump-To Navigation Ribbon */}
      <div className="bg-gunmetal-card border border-gunmetal-border rounded-xl px-4 py-3 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-gunmetal-muted mr-1">
          Jump to:
        </span>
        {GUIDE_SECTIONS.map((section) => (
          <a
            key={section.id}
            href={`#${section.id}`}
            className="min-h-[44px] sm:min-h-[32px] px-3 py-1 rounded-md bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center transition-colors"
          >
            {section.jumpLabel}
          </a>
        ))}
      </div>

      {/* Workflow Cards */}
      <div className="space-y-5">
        {GUIDE_SECTIONS.map((section) => (
          <WorkflowStepCard key={section.id} section={section} />
        ))}
      </div>
    </div>
  );
}