'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, BookOpen, Clock, ExternalLink, Search, ShieldCheck } from 'lucide-react';
import { DOCS_LINKS } from '@/utils/docsLinks';
import ApiAuthBar from './ApiAuthBar';
import EndpointCard from './EndpointCard';
import SchemaReferenceSection from './SchemaReferenceSection';
import type { ApiEndpointDoc } from './types';

interface Props {
  specVersion: string;
  endpoints: ApiEndpointDoc[];
}

export default function ApiReferenceViewer({ specVersion, endpoints }: Props) {
  const [apiKey, setApiKey] = useState('');
  const [authHeaderMode, setAuthHeaderMode] = useState<'bearer' | 'x-api-key'>(
    'bearer'
  );
  const [selectedTag, setSelectedTag] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [baseUrl, setBaseUrl] = useState('http://localhost:4001');

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      setBaseUrl(window.location.origin);
    }
  }, []);

  const tagFilters = useMemo(() => {
    const uniqueTags = Array.from(new Set(endpoints.map((ep) => ep.tag)));
    return ['All', ...uniqueTags];
  }, [endpoints]);

  const filteredEndpoints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return endpoints.filter((ep) => {
      if (selectedTag !== 'All' && ep.tag !== selectedTag) {
        return false;
      }
      if (!q) return true;
      return (
        ep.path.toLowerCase().includes(q) ||
        ep.summary.toLowerCase().includes(q) ||
        ep.description.toLowerCase().includes(q) ||
        ep.method.toLowerCase().includes(q)
      );
    });
  }, [endpoints, searchQuery, selectedTag]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-sky-400" />
            <h1 className="text-xl sm:text-2xl font-bold text-slate-100">
              Public API Reference
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-sky-950/70 border border-sky-700/70 text-[11px] font-mono font-semibold text-sky-300">
              v{specVersion} · OpenAPI 3.1
            </span>
          </div>
          <p className="text-xs sm:text-sm text-gunmetal-muted">
            Authenticated dual-engine Google Flights &amp; KAYAK REST API (<code className="text-slate-300">/api/v1/*</code>) for FlightSentry and custom flight trackers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 flex-shrink-0">
          <Link
            href="/settings/security"
            className="min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-lg bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-xs font-semibold text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Security</span>
          </Link>
          <a
            href={DOCS_LINKS.apiDocs}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-lg bg-slate-800/75 hover:bg-slate-700/85 border border-slate-500/80 hover:border-slate-400 text-xs sm:text-sm font-semibold text-slate-100 hover:text-white shadow-sm inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Full Documentation</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      <ApiAuthBar
        apiKey={apiKey}
        onApiKeyChange={setApiKey}
        authHeaderMode={authHeaderMode}
        onAuthHeaderModeChange={setAuthHeaderMode}
        baseUrl={baseUrl}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="p-3.5 rounded-xl bg-gunmetal-card border border-gunmetal-border space-y-1">
          <p className="font-semibold text-slate-100 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Bearer &amp; Header Auth (RFC 6750)</span>
          </p>
          <p className="text-gunmetal-muted leading-relaxed">
            Authenticate every request using{' '}
            <code className="text-slate-300">Authorization: Bearer ofs_...</code> or{' '}
            <code className="text-slate-300">X-API-Key</code>. Keys are SHA-256 hashed at rest.
          </p>
        </div>
        <div className="p-3.5 rounded-xl bg-gunmetal-card border border-gunmetal-border space-y-1">
          <p className="font-semibold text-slate-100 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-sky-400" />
            <span>Serial FIFO Queue &amp; Timeouts</span>
          </p>
          <p className="text-gunmetal-muted leading-relaxed">
            Scrapes execute sequentially (<code className="text-slate-300">concurrency = 1</code>) with jitter delays. Set consumer HTTP read timeouts to at least <strong className="text-slate-200">90,000 ms</strong>.
          </p>
        </div>
        <div className="p-3.5 rounded-xl bg-gunmetal-card border border-gunmetal-border space-y-1">
          <p className="font-semibold text-slate-100">Sliding Quotas &amp; Failover</p>
          <p className="text-gunmetal-muted leading-relaxed">
            Poll <code className="text-slate-300">GET /api/v1/health</code> first. When <code className="text-amber-300">paused</code>, <code className="text-amber-300">cooldown</code>, or <code className="text-rose-300">rate_limited</code>, fail over immediately.
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {tagFilters.map((tag) => {
            const active = selectedTag === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(tag)}
                className={`min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-gunmetal-border border-slate-500 text-slate-100 shadow-sm'
                    : 'bg-gunmetal-card border-gunmetal-border text-gunmetal-muted hover:text-slate-200'
                }`}
              >
                {tag}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-gunmetal-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter endpoints..."
            className="w-full min-h-[44px] sm:min-h-[36px] pl-8 pr-3 py-1.5 rounded-md bg-gunmetal-card border border-gunmetal-border text-sm sm:text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-slate-500"
          />
        </div>
      </div>

      <div className="space-y-3">
        {filteredEndpoints.length === 0 ? (
          <div className="p-6 rounded-xl bg-gunmetal-card border border-gunmetal-border text-center text-xs text-gunmetal-muted">
            No API endpoints match your current filter.
          </div>
        ) : (
          filteredEndpoints.map((ep, idx) => (
            <EndpointCard
              key={ep.id}
              endpoint={ep}
              apiKey={apiKey}
              authHeaderMode={authHeaderMode}
              baseUrl={baseUrl}
              defaultExpanded={idx === 0}
            />
          ))
        )}
      </div>

      <SchemaReferenceSection />
    </div>
  );
}