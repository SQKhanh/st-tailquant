'use client';

import React, { useEffect, useState } from 'react';
import { Bookmark, BookmarkPlus, Trash2 } from 'lucide-react';
import {
  MAX_SAVED_PRESETS,
  readSavedPresets,
  removeTerminalPreset,
  saveTerminalPreset,
  type SavedPresetKind,
  type SavedTerminalPreset,
} from '@/domain/shared/saved-presets';
import { shortAddr } from '@/domain/shared/format';

export function SavedPresetsBar({
  kind,
  currentValue,
  defaultLabel,
  onSelectValue,
}: {
  kind: SavedPresetKind;
  currentValue: string;
  defaultLabel?: string;
  onSelectValue: (value: string) => void;
}) {
  const [presets, setPresets] = useState<SavedTerminalPreset[]>([]);
  const [labelInput, setLabelInput] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setPresets(readSavedPresets(kind)), 0);
    return () => clearTimeout(t);
  }, [kind]);

  const handleSave = () => {
    const label = labelInput.trim() || defaultLabel || shortAddr(currentValue, 4, 4);
    const res = saveTerminalPreset({ kind, label, value: currentValue });
    setPresets(res.items.filter((p) => p.kind === kind));
    if (res.ok) {
      setLabelInput('');
      setFeedback('Saved preset');
      setTimeout(() => setFeedback(null), 1800);
    } else if (res.error) {
      setFeedback(res.error);
    }
  };

  const handleDelete = (id: string) => {
    const res = removeTerminalPreset(id);
    setPresets(res.items.filter((p) => p.kind === kind));
  };

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-tq-border pt-2.5 text-[11px]">
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-tq-muted">
        <Bookmark className="h-3 w-3 text-tq-muted" />
        Saved ({presets.length}/{MAX_SAVED_PRESETS}):
      </span>

      {presets.map((p) => (
        <div
          key={p.id}
          className={`inline-flex items-center rounded border ${
            currentValue === p.value
              ? 'border-tq-accent bg-tq-accent-soft text-tq-accent'
              : 'border-tq-border bg-tq-surface-alt text-tq-ink'
          }`}
        >
          <button
            type="button"
            onClick={() => onSelectValue(p.value)}
            title={`${p.label} (${p.value})`}
            className="min-h-[44px] px-2 py-1 text-left text-[11px] font-medium hover:text-tq-accent lg:min-h-0"
          >
            {p.label}
          </button>
          <button
            type="button"
            onClick={() => handleDelete(p.id)}
            aria-label={`Delete saved preset ${p.label}`}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center border-l border-tq-border px-1.5 text-tq-muted hover:text-tq-neg lg:min-h-0 lg:min-w-0"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      ))}

      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        <input
          type="text"
          value={labelInput}
          maxLength={32}
          onChange={(e) => setLabelInput(e.target.value)}
          placeholder={kind === 'wallet' ? 'Alias (e.g. DAO Hot)...' : 'Alias (e.g. SOL Core)...'}
          aria-label={`Saved ${kind} preset alias`}
          className="min-h-[44px] w-32 rounded border border-tq-border bg-tq-surface-alt px-2 py-1 text-[11px] text-tq-ink placeholder:text-tq-muted sm:w-36 lg:min-h-0"
        />
        <button
          type="button"
          onClick={handleSave}
          className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-[11px] font-semibold text-tq-ink hover:border-tq-accent hover:text-tq-accent lg:min-h-0"
        >
          <BookmarkPlus className="h-3.5 w-3.5 text-tq-accent" />
          Save Current
        </button>
        {feedback && <span className="tnum text-[10px] font-medium text-tq-pos">{feedback}</span>}
      </div>
    </div>
  );
}
