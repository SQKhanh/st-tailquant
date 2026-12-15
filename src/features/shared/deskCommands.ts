'use client';

import { useEffect, useRef } from 'react';
import { checking, freshProbeTime, type HealthProbe } from '@/domain/shared/health';
import type { DeskTabId } from '@/components/ui/GuidedWalkthroughBanner';
import {
  buildUnifiedAuditBundle,
  serializeAuditBundleJson,
} from '@/domain/export/audit-bundle';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';

export type DeskCommandAction = 'focus' | 'refresh' | 'export';

interface DeskCommandDetail {
  tab: DeskTabId;
  action: DeskCommandAction;
}

const DESK_CMD_EVENT = 'tq:desk-command';
const DESK_SYNCED_EVENT = 'tq:desk-synced';

let clientTelemetryMeta = checking;

export function setClientTelemetryMeta(probe: HealthProbe) {
  clientTelemetryMeta = probe;
}

export function dispatchDeskCommand(tab: DeskTabId, action: DeskCommandAction) {
  if (typeof window === 'undefined') return;
  if (action === 'focus') {
    const focusTarget = () => {
      const el = document.querySelector<HTMLElement>(`[data-tq-focus-desk="${tab}"]`);
      el?.focus();
    };
    if (typeof queueMicrotask === 'function') queueMicrotask(focusTarget);
    else setTimeout(focusTarget, 0);
    return;
  }
  window.dispatchEvent(new CustomEvent<DeskCommandDetail>(DESK_CMD_EVENT, { detail: { tab, action } }));
}

export function notifyDeskSynced() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(DESK_SYNCED_EVENT, { detail: { ts: Date.now() } }));
}

export function useDeskSyncListener(onSynced: (ts: number) => void) {
  const ref = useRef(onSynced);
  useEffect(() => {
    ref.current = onSynced;
  }, [onSynced]);

  useEffect(() => {
    const handler = (ev: Event) => {
      const ce = ev as CustomEvent<{ ts?: number }>;
      ref.current(ce.detail?.ts ?? Date.now());
    };
    window.addEventListener(DESK_SYNCED_EVENT, handler);
    return () => window.removeEventListener(DESK_SYNCED_EVENT, handler);
  }, []);
}

export function useDeskCommandListener(
  tab: DeskTabId,
  handlers: {
    onFocus?: () => void;
    onRefresh?: () => void;
    onExport?: () => void;
  }
) {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  }, [handlers]);

  useEffect(() => {
    const handler = (ev: Event) => {
      const ce = ev as CustomEvent<DeskCommandDetail>;
      if (!ce.detail || ce.detail.tab !== tab) return;
      if (ce.detail.action === 'focus') ref.current.onFocus?.();
      else if (ce.detail.action === 'refresh') ref.current.onRefresh?.();
      else if (ce.detail.action === 'export') ref.current.onExport?.();
    };
    window.addEventListener(DESK_CMD_EVENT, handler);
    return () => window.removeEventListener(DESK_CMD_EVENT, handler);
  }, [tab]);
}

export function downloadDeskAuditBundle<TData>(params: {
  desk: DeskTabId;
  filenameSlug: string;
  permalinkState?: TailQuantPermalinkState;
  inputs: Record<string, unknown>;
  outputs: TData;
  // A caller with an absolute evidence deadline can pin the validation instant.
  generatedAtMs?: number;
}) {
  if (typeof window === 'undefined') return;
  const bundle = buildUnifiedAuditBundle({
    desk: params.desk,
    origin: window.location.origin,
    permalinkState: params.permalinkState,
    commitSha: clientTelemetryMeta.commitSha,
    generatedAtIso: params.generatedAtMs === undefined ? undefined : new Date(params.generatedAtMs).toISOString(),
    solanaSlot: freshProbeTime(clientTelemetryMeta.at, params.generatedAtMs ?? Date.now()) ? clientTelemetryMeta.slot : null,
    inputs: params.inputs,
    outputs: params.outputs,
  });
  const json = serializeAuditBundleJson(bundle);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `tailquant-v13.2-${params.desk}-${params.filenameSlug}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
