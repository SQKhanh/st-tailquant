import React from 'react';
import { AlertTriangle } from 'lucide-react';

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-tq-border border-l-2 border-l-[var(--tq-neg)] bg-tq-surface px-3.5 py-2.5 text-xs text-tq-ink"
    >
      <span className="inline-flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 text-tq-neg" />
        <span>{message}</span>
      </span>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-[44px] items-center rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[11px] font-semibold text-tq-neg hover:border-[var(--tq-neg)] lg:min-h-0"
        >
          Retry Live Fetch
        </button>
      )}
    </div>
  );
}
