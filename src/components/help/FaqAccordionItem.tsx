'use client';

import Link from 'next/link';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { FaqAccent, FaqCategory, FaqItem } from './faqData';

interface Props {
  item: FaqItem;
  category: FaqCategory;
  isExpanded: boolean;
  onToggle: () => void;
}

const BADGE_STYLES: Record<FaqAccent, string> = {
  sky: 'bg-sky-950/60 text-sky-300 border-sky-800/60',
  emerald: 'bg-emerald-950/60 text-emerald-300 border-emerald-800/60',
  amber: 'bg-amber-950/60 text-amber-300 border-amber-800/60',
  purple: 'bg-purple-950/50 text-purple-300 border-purple-800/60',
};

export default function FaqAccordionItem({
  item,
  category,
  isExpanded,
  onToggle,
}: Props) {
  return (
    <div className="bg-gunmetal-card border border-gunmetal-border rounded-xl overflow-hidden transition-colors">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isExpanded}
        className="w-full min-h-[44px] px-4 py-3.5 sm:px-5 sm:py-4 flex items-center justify-between gap-3 text-left hover:bg-gunmetal-canvas/50 transition-colors cursor-pointer"
      >
        <div className="space-y-1.5 min-w-0 flex-1">
          <span
            className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-semibold uppercase tracking-wider ${BADGE_STYLES[category.accent]}`}
          >
            {category.label}
          </span>
          <h3 className="text-xs sm:text-sm font-bold text-slate-100 leading-snug">
            {item.question}
          </h3>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-gunmetal-muted flex-shrink-0 transition-transform duration-150 ${
            isExpanded ? 'rotate-180 text-slate-200' : ''
          }`}
        />
      </button>

      {isExpanded && (
        <div className="px-4 pb-4 pt-3 sm:px-5 sm:pb-5 border-t border-gunmetal-border/80 space-y-3 text-xs text-slate-300 leading-relaxed">
          <p>{item.answer}</p>

          {item.details && item.details.length > 0 && (
            <ul className="space-y-1.5 list-disc pl-4 text-gunmetal-muted">
              {item.details.map((detail, idx) => (
                <li key={idx} className="leading-relaxed">
                  {detail}
                </li>
              ))}
            </ul>
          )}

          {item.action && (
            <div className="pt-1">
              <Link
                href={item.action.href}
                className="min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-md bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1.5 transition-colors"
              >
                <span>{item.action.label}</span>
                <ArrowRight className="w-3 h-3 text-slate-400" />
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}