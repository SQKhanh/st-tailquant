'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  PERP_ROUND_TRIP_TAKER_BPS as takerBps,
  summarizeCashAndCarryScan,
  type CashAndCarryScanResult,
} from '@/domain/execution/carry-scanner';
import {
  clearClientTabCache, readClientTabCache, safeFetchJson, writeClientTabCache,
} from '@/features/shared/fetchClient';

interface CarryResponse {
  scan: CashAndCarryScanResult;
  stale?: boolean;
  error?: string;
}

const statuses = new Set(['POSITIVE_CARRY', 'NEGATIVE_CARRY', 'SUB_FRICTION', 'NO_PERP', 'UNROUTABLE']);

// The panel and the download consume the same validated observation. A valid
// partial universe is fine; mixing notionals or fee assumptions is not.
export function currentScan(body: CarryResponse | null, size: number) {
  const scan = body?.scan;
  if (!body || body.error || (body.stale !== undefined && body.stale !== false) ||
      !scan || scan.sizeUsd !== size || scan.perpRoundTripTakerBps !== takerBps ||
      !Array.isArray(scan.rows) || !scan.rows.length) return null;

  const seen = new Set<string>();
  for (const row of scan.rows) {
    if (!row || row.sizeUsd !== size || row.perpRoundTripTakerBps !== takerBps ||
        !statuses.has(row.status) || typeof row.symbol !== 'string' || !row.symbol ||
        typeof row.mint !== 'string' || !row.mint || seen.has(row.mint) ||
        !Number.isFinite(row.spotPriceUsd) ||
        ![row.annualizedFundingPct, row.roundTripSlippageBps, row.roundTripSlippageUsd,
          row.netAnnualizedCarryPct].every(v => v === null || Number.isFinite(v)) ||
        (row.status === 'POSITIVE_CARRY') !== ((row.netAnnualizedCarryPct ?? 0) > 0)) return null;
    seen.add(row.mint);
  }
  const summary = summarizeCashAndCarryScan(scan.rows, size);
  return scan.positiveCount === summary.positiveCount && scan.routableCount === summary.routableCount &&
    scan.bestCarrySymbol === summary.bestCarrySymbol && scan.bestNetCarryPct === summary.bestNetCarryPct
    ? scan : null;
}

type Owner = { orderUsd: number };
type Result = { owner: Owner; scan: CashAndCarryScanResult | null; error: string | null };

export function useCarryScan(order: Owner | null, refreshEpoch: number) {
  const [result, setResult] = useState<Result | null>(null);
  const active = useRef<AbortController | null>(null);

  const load = useCallback(async (force: boolean) => {
    if (!order) return;
    active.current?.abort();
    const ctrl = new AbortController();
    active.current = ctrl;
    setResult(null);
    const size = order.orderUsd;
    const key = `carry:${size}`;
    const cached = !force && currentScan(readClientTabCache<CarryResponse>(key), size);
    if (cached) {
      setResult({ owner: order, scan: cached, error: null });
      return;
    }

    // A failed or interrupted rescan must not resurrect an earlier cache hit.
    clearClientTabCache(key);
    try {
      const body = await safeFetchJson<CarryResponse>(
        `/api/execution/carry?sizeUsd=${size}&perpTakerBps=${takerBps}`,
        { signal: ctrl.signal }
      );
      if (ctrl.signal.aborted) return;
      const scan = currentScan(body, size);
      if (!scan) throw new Error('No current carry scan for this order.');
      writeClientTabCache(key, body);
      setResult({ owner: order, scan, error: null });
    } catch (err) {
      if (!ctrl.signal.aborted) setResult({
        owner: order, scan: null,
        error: err instanceof Error ? err.message : 'Cash-and-Carry scan failed',
      });
    }
  }, [order]);

  useEffect(() => {
    if (!order) return;
    const timer = setTimeout(() => void load(refreshEpoch > 0), 80);
    return () => {
      clearTimeout(timer);
      active.current?.abort();
    };
  }, [order, load, refreshEpoch]);

  // Object identity matters for same-size desk refreshes, including the 80ms
  // before a new request. The previous owner cannot contribute to this export.
  const current = result?.owner === order ? result : null;
  return {
    scan: current?.scan ?? null, error: current?.error ?? null,
    loading: !current, rescan: () => void load(true),
  };
}
