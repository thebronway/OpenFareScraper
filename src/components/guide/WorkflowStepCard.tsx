'use client';

import Link from 'next/link';
import { ArrowRight, ExternalLink, Lightbulb } from 'lucide-react';
import { GuideAccent, WorkflowSection } from './guideData';

interface Props {
  section: WorkflowSection;
}

const ACCENT_STYLES: Record<
  GuideAccent,
  { border: string; badge: string }
> = {
  sky: {
    border: 'border-l-sky-500/70',
    badge: 'bg-sky-950/60 text-sky-300 border-sky-800/60',
  },
  emerald: {
    border: 'border-l-emerald-500',
    badge: 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60',
  },
  amber: {
    border: 'border-l-amber-500/80',
    badge: 'bg-amber-950/60 text-amber-300 border-amber-800/60',
  },
  purple: {
    border: 'border-l-purple-500/80',
    badge: 'bg-purple-950/50 text-purple-300 border-purple-800/60',
  },
};

export default function WorkflowStepCard({ section }: Props) {
  const style = ACCENT_STYLES[section.accent];

  return (
    <section
      id={section.id}
      className={`scroll-mt-20 bg-gunmetal-card border border-gunmetal-border border-l-4 ${style.border} rounded-xl p-4 sm:p-6 space-y-4`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold uppercase tracking-wider ${style.badge}`}
            >
              {section.badge}
            </span>
          </div>
          <h2 className="text-base sm:text-lg font-bold text-slate-100 pt-0.5">
            {section.title}
          </h2>
          <p className="text-xs sm:text-sm text-gunmetal-muted leading-relaxed">
            {section.summary}
          </p>
        </div>
      </div>

      {/* Key Highlights Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {section.highlights.map((item) => (
          <div
            key={item.title}
            className="p-3.5 rounded-lg bg-gunmetal-canvas/70 border border-gunmetal-border space-y-1.5"
          >
            <h3 className="text-xs font-bold text-slate-100">{item.title}</h3>
            <p className="text-xs text-gunmetal-muted leading-relaxed">
              {item.detail}
            </p>
          </div>
        ))}
      </div>

      {/* Pro Tip */}
      <div className="p-3 rounded-lg bg-gunmetal-canvas/40 border border-gunmetal-border/80 flex items-start gap-2.5 text-xs text-slate-300">
        <Lightbulb className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <span className="font-semibold text-slate-100">Tip: </span>
          {section.proTip}
        </p>
      </div>

      {/* Action Links */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {section.actions.map((action) =>
          action.external ? (
            <a
              key={action.label}
              href={action.href}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-sky-300 hover:text-white inline-flex items-center gap-1.5 transition-colors"
            >
              <span>{action.label}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          ) : (
            <Link
              key={action.label}
              href={action.href}
              className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1.5 transition-colors"
            >
              <span>{action.label}</span>
              <ArrowRight className="w-3 h-3 text-slate-400" />
            </Link>
          )
        )}
      </div>
    </section>
  );
}