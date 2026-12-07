'use client';

import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Code2, Copy } from 'lucide-react';

interface RawPayloadAccordionProps {
  rawPayload: string | null;
}

export default function RawPayloadAccordion({
  rawPayload,
}: RawPayloadAccordionProps) {
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);

  const formattedPayload = useMemo(() => {
    if (!rawPayload) return null;
    try {
      const parsed = JSON.parse(rawPayload);
      return JSON.stringify(parsed, null, 2);
    } catch {
      return rawPayload;
    }
  }, [rawPayload]);

  const sizeLabel = useMemo(() => {
    if (!formattedPayload) return 'No payload captured';
    const bytes = new Blob([formattedPayload]).size;
    return `${(bytes / 1024).toFixed(1)} KB`;
  }, [formattedPayload]);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!formattedPayload || typeof navigator === 'undefined' || !navigator.clipboard) {
      return;
    }

    try {
      await navigator.clipboard.writeText(formattedPayload);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in non-secure context or denied by browser
    }
  };

  return (
    <div className="border border-gunmetal-border rounded-lg overflow-hidden bg-gunmetal-canvas/60">
      <div
        role="button"
        tabIndex={0}
        onClick={() => formattedPayload && setExpanded((prev) => !prev)}
        onKeyDown={(e) => {
          if (formattedPayload && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            setExpanded((prev) => !prev);
          }
        }}
        className={`px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
          formattedPayload
            ? 'cursor-pointer hover:bg-gunmetal-border/40'
            : 'opacity-65'
        } transition-colors`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {formattedPayload ? (
            expanded ? (
              <ChevronDown className="w-4 h-4 text-slate-300 flex-shrink-0" />
            ) : (
              <ChevronRight className="w-4 h-4 text-slate-400 flex-shrink-0" />
            )
          ) : (
            <Code2 className="w-4 h-4 text-gunmetal-muted flex-shrink-0" />
          )}
          <span className="font-bold text-xs text-slate-100">
            Raw Upstream Payload (GetShoppingResults / ds:1)
          </span>
          <span className="text-[11px] font-mono text-gunmetal-muted">
            ({sizeLabel})
          </span>
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-gunmetal-card border border-gunmetal-border text-sky-300/90">
            50 KB Cap
          </span>
        </div>

        {formattedPayload && (
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[44px] sm:min-h-[32px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold bg-gunmetal-card border border-gunmetal-border text-slate-300 hover:text-white hover:bg-gunmetal-border transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-slate-400" />
                <span>Copy Payload</span>
              </>
            )}
          </button>
        )}
      </div>

      {expanded && formattedPayload && (
        <div className="border-t border-gunmetal-border bg-gunmetal-nav p-3.5">
          <pre className="text-[11px] font-mono text-slate-200 overflow-x-auto max-h-[420px] overflow-y-auto leading-relaxed whitespace-pre">
            {formattedPayload}
          </pre>
        </div>
      )}
    </div>
  );
}