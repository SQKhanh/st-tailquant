'use client';

import React, { useEffect, useState } from 'react';
import { Check, Link2 } from 'lucide-react';
import {
  buildPermalinkSearchString,
  type TailQuantPermalinkState,
} from '@/domain/shared/permalink';

export function PermalinkButton({
  state,
  syncUrl = true,
}: {
  state: TailQuantPermalinkState;
  syncUrl?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!syncUrl || typeof window === 'undefined') return;
    const qs = buildPermalinkSearchString(state);
    if (qs && window.location.search !== qs) {
      window.history.replaceState(null, '', `${window.location.pathname}${qs}`);
    }
  }, [state, syncUrl]);

  const handleCopy = async () => {
    if (typeof window === 'undefined') return;
    const qs = buildPermalinkSearchString(state);
    const fullUrl = `${window.location.origin}${window.location.pathname}${qs}`;
    window.history.replaceState(null, '', `${window.location.pathname}${qs}`);
    try {
      await navigator.clipboard.writeText(fullUrl);
    } catch {
      // Clipboard API may be blocked on insecure context; URL bar already updated
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label="Copy Quant Permalink"
      className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-xs font-medium text-tq-ink hover:border-tq-accent hover:text-tq-accent lg:min-h-0"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-tq-pos" /> : <Link2 className="h-3.5 w-3.5" />}
      <span>{copied ? 'Copied!' : 'Permalink'}</span>
    </button>
  );
}
