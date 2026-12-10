import { isValidBase58 } from './security';

export type SavedPresetKind = 'wallet' | 'pool';

export interface SavedTerminalPreset {
  id: string;
  kind: SavedPresetKind;
  label: string;
  value: string; // Base58 wallet or pool address
  createdAtIso: string;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const SAVED_PRESETS_STORAGE_KEY = 'tq:saved-presets:v1';
export const MAX_SAVED_PRESETS = 8;

function sanitizePresetLabel(raw: string, fallbackValue: string): string {
  const cleaned = raw.replace(/[<>"'`]/g, '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return `${fallbackValue.slice(0, 6)}...${fallbackValue.slice(-4)}`;
  return cleaned.slice(0, 36);
}

export function parseSavedPresetsJson(rawJson: string | null): SavedTerminalPreset[] {
  if (!rawJson || rawJson.length > 24_000) return [];
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: SavedTerminalPreset[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const kind = obj.kind === 'wallet' || obj.kind === 'pool' ? obj.kind : null;
      const value = typeof obj.value === 'string' ? obj.value.trim() : '';
      if (!kind || !isValidBase58(value)) continue;
      const dedupKey = `${kind}:${value}`;
      if (seen.has(dedupKey)) continue;
      seen.add(dedupKey);
      const label = sanitizePresetLabel(typeof obj.label === 'string' ? obj.label : '', value);
      const createdAtIso =
        typeof obj.createdAtIso === 'string' && !Number.isNaN(Date.parse(obj.createdAtIso))
          ? obj.createdAtIso
          : new Date().toISOString();
      out.push({
        id: typeof obj.id === 'string' && obj.id ? obj.id.slice(0, 64) : dedupKey,
        kind,
        label,
        value,
        createdAtIso,
      });
      if (out.length >= MAX_SAVED_PRESETS) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function readSavedPresets(
  kind?: SavedPresetKind,
  storage?: StorageLike | null
): SavedTerminalPreset[] {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) return [];
  try {
    const all = parseSavedPresetsJson(store.getItem(SAVED_PRESETS_STORAGE_KEY));
    return kind ? all.filter((p) => p.kind === kind) : all;
  } catch {
    return [];
  }
}

export function saveTerminalPreset(
  input: { kind: SavedPresetKind; label: string; value: string },
  storage?: StorageLike | null
): { ok: boolean; items: SavedTerminalPreset[]; error?: string } {
  const value = input.value.trim();
  if (!isValidBase58(value)) {
    return {
      ok: false,
      items: readSavedPresets(undefined, storage),
      error: 'Invalid Solana Base58 address — cannot save preset.',
    };
  }
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  const existing = readSavedPresets(undefined, store);
  const nextEntry: SavedTerminalPreset = {
    id: `${input.kind}:${value}`,
    kind: input.kind,
    label: sanitizePresetLabel(input.label, value),
    value,
    createdAtIso: new Date().toISOString(),
  };

  // Dedupe & cap cleanly at MAX_SAVED_PRESETS (most recent kept first)
  const merged = [nextEntry, ...existing.filter((p) => p.id !== nextEntry.id)].slice(
    0,
    MAX_SAVED_PRESETS
  );

  if (!store) return { ok: true, items: merged };
  try {
    store.setItem(SAVED_PRESETS_STORAGE_KEY, JSON.stringify(merged));
    return { ok: true, items: merged };
  } catch {
    return {
      ok: false,
      items: existing,
      error: 'Browser storage quota exceeded or restricted — preset not persisted.',
    };
  }
}

export function removeTerminalPreset(
  id: string,
  storage?: StorageLike | null
): { ok: boolean; items: SavedTerminalPreset[]; error?: string } {
  const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
  const existing = readSavedPresets(undefined, store);
  const next = existing.filter((p) => p.id !== id);
  if (!store) return { ok: true, items: next };
  try {
    store.setItem(SAVED_PRESETS_STORAGE_KEY, JSON.stringify(next));
    return { ok: true, items: next };
  } catch {
    return {
      ok: false,
      items: existing,
      error: 'Unable to update browser preset storage.',
    };
  }
}
