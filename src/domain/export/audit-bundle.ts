import { buildPermalinkSearchString, type PermalinkTabId, type TailQuantPermalinkState } from '../shared/permalink';

export interface TailQuantAuditBundle<TData = unknown> {
  schema: 'tailquant.audit.v1';
  version: '13.1.0';
  desk: PermalinkTabId;
  generatedAtIso: string;
  commitSha: string;
  solanaSlot: number | null;
  permalinkUrl: string | null;
  inputs: Record<string, unknown>;
  outputs: TData;
}

function sanitizeJsonSafe(value: unknown, depth = 0): unknown {
  if (depth > 8) return null;
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.map((v) => sanitizeJsonSafe(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined && typeof v !== 'function') {
        out[k] = sanitizeJsonSafe(v, depth + 1);
      }
    }
    return out;
  }
  return null;
}

export function buildUnifiedAuditBundle<TData>(params: {
  desk: PermalinkTabId;
  origin?: string;
  permalinkState?: TailQuantPermalinkState;
  commitSha?: string;
  solanaSlot?: number | null;
  inputs: Record<string, unknown>;
  outputs: TData;
  generatedAtIso?: string;
}): TailQuantAuditBundle<TData> {
  const qs = params.permalinkState ? buildPermalinkSearchString(params.permalinkState) : '';
  const cleanOrigin = (params.origin || '').replace(/\/$/, '');
  const permalinkUrl = params.permalinkState
    ? cleanOrigin
      ? `${cleanOrigin}/${qs}`
      : `/${qs}`
    : null;

  return {
    schema: 'tailquant.audit.v1',
    version: '13.1.0',
    desk: params.desk,
    generatedAtIso: params.generatedAtIso || new Date().toISOString(),
    commitSha: (params.commitSha || 'local').slice(0, 12),
    solanaSlot:
      typeof params.solanaSlot === 'number' && Number.isFinite(params.solanaSlot)
        ? Math.round(params.solanaSlot)
        : null,
    permalinkUrl,
    inputs: sanitizeJsonSafe(params.inputs) as Record<string, unknown>,
    outputs: sanitizeJsonSafe(params.outputs) as TData,
  };
}

export function serializeAuditBundleJson<TData>(bundle: TailQuantAuditBundle<TData>): string {
  return JSON.stringify(sanitizeJsonSafe(bundle), null, 2);
}
