'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronsDownUp, ChevronsUpDown, ExternalLink, HelpCircle, Search, X } from 'lucide-react';
import DocsSectionTabs from '@/components/common/DocsSectionTabs';
import { DOCS_LINKS } from '@/utils/docsLinks';
import { FAQ_CATEGORIES, FAQ_ITEMS, FaqCategoryId } from './faqData';
import FaqAccordionItem from './FaqAccordionItem';

type CategoryFilter = 'all' | FaqCategoryId;

export default function HelpCenterView() {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CategoryFilter>('all');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Support deep links like /help#guardrails-quotas or /help#security-networking
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash.replace(/^#/, '') as FaqCategoryId;
    if (FAQ_CATEGORIES.some((cat) => cat.id === hash)) {
      setSelectedCategory(hash);
    }
  }, []);

  const categoryMap = useMemo(() => {
    return Object.fromEntries(FAQ_CATEGORIES.map((c) => [c.id, c])) as Record<
      FaqCategoryId,
      (typeof FAQ_CATEGORIES)[number]
    >;
  }, []);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (selectedCategory !== 'all' && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        item.question,
        item.answer,
        ...(item.details || []),
        ...item.keywords,
        categoryMap[item.category].label,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [searchQuery, selectedCategory, categoryMap]);

  const allVisibleExpanded =
    filteredItems.length > 0 && filteredItems.every((item) => Boolean(expandedIds[item.id]));

  const toggleItem = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleToggleAll = () => {
    if (allVisibleExpanded) {
      setExpandedIds({});
    } else {
      const next: Record<string, boolean> = {};
      filteredItems.forEach((item) => {
        next[item.id] = true;
      });
      setExpandedIds(next);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="w-5 h-5 text-sky-400 flex-shrink-0" />
            <h1 className="text-2xl font-bold text-slate-100">Help &amp; FAQ Center</h1>
          </div>
          <p className="text-xs sm:text-sm text-gunmetal-muted max-w-2xl leading-relaxed">
            Answers to common operational questions, scraper behaviors, and troubleshooting tips for OpenFareScraper.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
          <DocsSectionTabs activeTab="help" />
          <a
            href={DOCS_LINKS.docs}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-lg bg-slate-800/75 hover:bg-slate-700/85 border border-slate-500/80 hover:border-slate-400 text-xs sm:text-sm font-semibold text-slate-100 hover:text-white shadow-sm inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Full Documentation</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Search & Category Filter Controls */}
      <div className="bg-gunmetal-card border border-gunmetal-border rounded-xl p-4 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-gunmetal-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search topics (e.g. 429, 502, 503, sorry, passkey, TRUST_PROXY, ENCRYPTION_SECRET)..."
              aria-label="Search help topics"
              className="w-full min-h-[44px] sm:min-h-[38px] pl-9 pr-9 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-slate-500"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-0 sm:right-1 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-md text-gunmetal-muted hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleToggleAll}
            disabled={filteredItems.length === 0}
            className="min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-md bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 disabled:pointer-events-none cursor-pointer flex-shrink-0"
          >
            {allVisibleExpanded ? (
              <>
                <ChevronsDownUp className="w-3.5 h-3.5" />
                <span>Collapse All</span>
              </>
            ) : (
              <>
                <ChevronsUpDown className="w-3.5 h-3.5" />
                <span>Expand All</span>
              </>
            )}
          </button>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-gunmetal-border border-slate-500 text-slate-100 shadow-sm'
                : 'bg-gunmetal-canvas border-gunmetal-border text-gunmetal-muted hover:text-slate-100'
            }`}
          >
            All Topics ({FAQ_ITEMS.length})
          </button>
          {FAQ_CATEGORIES.map((cat) => {
            const count = FAQ_ITEMS.filter((item) => item.category === cat.id).length;
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`min-h-[44px] sm:min-h-[34px] px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-gunmetal-border border-slate-500 text-slate-100 shadow-sm'
                    : 'bg-gunmetal-canvas border-gunmetal-border text-gunmetal-muted hover:text-slate-100'
                }`}
              >
                {cat.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* FAQ Accordion List */}
      {filteredItems.length === 0 ? (
        <div className="py-12 px-4 text-center border-2 border-dashed border-gunmetal-border rounded-xl bg-gunmetal-canvas/30 space-y-2">
          <HelpCircle className="w-7 h-7 text-gunmetal-muted mx-auto" />
          <p className="text-sm font-semibold text-slate-300">
            No matching help topics found
          </p>
          <p className="text-xs text-gunmetal-muted">
            Try a different keyword or clear the active category filter.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => (
            <FaqAccordionItem
              key={item.id}
              item={item}
              category={categoryMap[item.category]}
              isExpanded={Boolean(expandedIds[item.id]) || searchQuery.trim().length > 0}
              onToggle={() => toggleItem(item.id)}
            />
          ))}
        </div>
      )}

      {/* Still Need Help Footer Card */}
      <div className="bg-gunmetal-card border border-gunmetal-border rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-bold text-slate-100">
            Need step-by-step Docker or FlightSentry setup?
          </h2>
          <p className="text-xs text-gunmetal-muted leading-relaxed">
            Check the Architecture &amp; Setup Guide for an overview, visit the website for full installation instructions, or report an issue on GitHub.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
          <a
            href={DOCS_LINKS.gettingStarted}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Installation Guide</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={DOCS_LINKS.issues}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Report an Issue</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  );
}