'use client';

import React from 'react';
import { Keyboard, X } from 'lucide-react';

const SHORTCUTS: ReadonlyArray<{ keyLabel: string; description: string }> = [
  { keyLabel: '1 – 4', description: 'Switch between Desks 1 (Backtester), 2 (LP), 3 (Execution), 4 (Wallet)' },
  { keyLabel: '/', description: 'Focus active Desk primary address / search input' },
  { keyLabel: 'R', description: 'Refresh live market, RPC & Jupiter quotes on active Desk' },
  { keyLabel: 'E', description: 'Export JSON Audit Bundle (with CSV fallback on Desk 1)' },
  { keyLabel: '?', description: 'Toggle this keyboard shortcuts legend' },
  { keyLabel: 'Esc', description: 'Close active overlay modal' },
];

export function ShortcutHelpModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts Reference"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-md border border-tq-border bg-tq-surface p-5 shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-tq-border pb-2.5">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-tq-accent" />
            <div role="heading" aria-level={2} className="font-display text-sm font-semibold text-tq-ink-strong">
              TailQuant v13.2 Keyboard Shortcuts
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts dialog"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded border border-tq-border bg-tq-surface-alt text-tq-muted hover:text-tq-ink lg:min-h-0 lg:min-w-0 lg:p-1.5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mb-3 text-[11px] text-tq-muted">
          Single-key shortcuts activate whenever focus is outside text inputs, selectors, and browser modifier combos.
        </p>

        <ul className="space-y-1.5 text-xs">
          {SHORTCUTS.map((sc) => (
            <li
              key={sc.keyLabel}
              className="flex items-center justify-between gap-3 rounded border border-tq-border bg-tq-surface-alt px-3 py-2"
            >
              <span className="text-tq-muted">{sc.description}</span>
              <kbd className="shrink-0 rounded border border-tq-border bg-tq-surface px-2 py-0.5 tq-code text-[11px] font-semibold text-tq-accent">
                {sc.keyLabel}
              </kbd>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
