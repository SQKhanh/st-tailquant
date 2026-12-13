'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeHedgedCarrySummary,
  type BreakEvenVolatilityReport,
  type DeltaHedgedCarryReport,
} from '@/domain/lp/carry-hedging';
import { DEFAULT_LP_RANGE } from '@/domain/lp/constants';
import { evaluateLpPools } from '@/domain/lp/evaluator';
import { buildIlCurve } from '@/domain/lp/math';
import {
  buildRangeWidthFrontier,
  simulateEmpiricalLpPathReplay,
  type EmpiricalLpPathReplayResult,
  type RangeWidthFrontierReport,
} from '@/domain/lp/path-replay';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { PRESET_TOKENS } from '@/domain/shared/presets';
import { isValidBase58 } from '@/domain/shared/security';
import type { OhlcvBar, SolanaPoolSummary, WhaleHolderSummary } from '@/domain/shared/types';
import type { VolatilityEstimatorReport } from '@/domain/shared/volatility';
import {
  downloadDeskAuditBundle,
  notifyDeskSynced,
  useDeskCommandListener,
} from '@/features/shared/deskCommands';
import { readClientTabCache, safeFetchJson, writeClientTabCache } from '@/features/shared/fetchClient';

export interface LpApiResponse {
  mint: string;
  referencePool: SolanaPoolSummary;
  pools: SolanaPoolSummary[];
  volatility: {
    annualizedVol: number;
    annualizedVolPct: number;
    dailyVolPct: number;
    ohlcvBars: number;
  };
  volEstimators?: VolatilityEstimatorReport;
  volByPool?: Record<string, number>;
  hedgedCarry?: (BreakEvenVolatilityReport & DeltaHedgedCarryReport) | null;
  empiricalReplay?: EmpiricalLpPathReplayResult;
  rangeFrontier?: RangeWidthFrontierReport;
  ohlcvBars?: OhlcvBar[];
  whaleHolders: WhaleHolderSummary | null;
  error?: string;
}

export function useLpState(
  selectedMintOverride?: string | null,
  initialPermalink?: TailQuantPermalinkState | null
) {
  const lpP = initialPermalink?.tab === 'lp' ? initialPermalink : null;
  const initialMint =
    selectedMintOverride && isValidBase58(selectedMintOverride)
      ? selectedMintOverride
      : lpP?.mint ?? PRESET_TOKENS[0].mint;
  const [mint, setMint] = useState(initialMint);
  const [capitalUsd, setCapitalUsd] = useState(lpP?.cap ?? 10_000);
  const [horizonDays, setHorizonDays] = useState<number>(lpP?.horizon ?? 30);
  const [lowerPct, setLowerPct] = useState<number>(lpP?.lower ?? DEFAULT_LP_RANGE.lowerPct);
  const [upperPct, setUpperPct] = useState<number>(lpP?.upper ?? DEFAULT_LP_RANGE.upperPct);
  const [shockPct, setShockPct] = useState(-20);

  const lowerRatio = Math.max(0.05, 1 + lowerPct / 100);
  const upperRatio = Math.max(lowerRatio + 0.01, 1 + upperPct / 100);
  const paramsRef = useRef({ capitalUsd, horizonDays, lowerRatio, upperRatio });

  useEffect(() => {
    paramsRef.current = { capitalUsd, horizonDays, lowerRatio, upperRatio };
  }, [capitalUsd, horizonDays, lowerRatio, upperRatio]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<LpApiResponse | null>(null);

  const requestId = useRef(0);
  const fetchLp = useCallback(
    async (signal?: AbortSignal, bypassCache = false) => {
      const id = ++requestId.current;
      setLoading(true);
      setData(null);
      setError(null);
      try {
        const cur = paramsRef.current;
        const params = new URLSearchParams({
          mint,
          capital: String(cur.capitalUsd),
          horizon: String(cur.horizonDays),
          lower: cur.lowerRatio.toFixed(4),
          upper: cur.upperRatio.toFixed(4),
        });
        const url = `/api/lp?${params.toString()}`;
        if (!bypassCache) {
          const cached = readClientTabCache<LpApiResponse>(url, 30_000);
          if (cached) {
            setData(cached);
            notifyDeskSynced();
            setLoading(false);
            return;
          }
        }
        const json = await safeFetchJson<LpApiResponse>(url, { signal });
        if (signal?.aborted || id !== requestId.current) return;
        writeClientTabCache(url, json);
        setData(json);
        notifyDeskSynced();
      } catch (e) {
        if (!signal?.aborted && id === requestId.current) {
          setData(null);
          setError(e instanceof Error ? e.message : 'LP evaluation failed');
        }
      } finally {
        if (!signal?.aborted && id === requestId.current) setLoading(false);
      }
    },
    [mint]
  );

  useEffect(() => {
    requestId.current++;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      void fetchLp(ctrl.signal);
    }, 60);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [fetchLp]);

  const evaluations = useMemo(() => {
    if (!data?.pools?.length) return [];
    const annVol = data.volatility.annualizedVol ?? Math.max(0.002, data.volatility.annualizedVolPct / 100);
    return evaluateLpPools(
      data.pools,
      annVol,
      capitalUsd,
      horizonDays,
      lowerRatio,
      upperRatio,
      data.volByPool
    );
  }, [data, capitalUsd, horizonDays, lowerRatio, upperRatio]);

  const ilCurve = useMemo(() => buildIlCurve(lowerRatio, upperRatio), [lowerRatio, upperRatio]);
  const topCleanEval = evaluations.find((e) => !e.isAnomalyFlagged) ?? evaluations[0];

  const liveHedgedCarry = useMemo(() => {
    if (!data || !topCleanEval) return data?.hedgedCarry ?? null;
    const baseCarry = data.hedgedCarry;
    const targetSymbol =
      data.referencePool?.baseSymbol || PRESET_TOKENS.find((t) => t.mint === mint)?.symbol || 'SOL';
    return computeHedgedCarrySummary({
      effectiveRangeFeeAprPct: topCleanEval.effectiveRangeFeeAprPct,
      clmmEfficiencyMultiplier: topCleanEval.clmmEfficiencyMultiplier,
      timeInRangeProbPct: topCleanEval.timeInRangeProbPct,
      expectedLvrCostPct: topCleanEval.expectedLvrCostPct,
      rebalanceDragPct: topCleanEval.rebalanceDragPct,
      realizedVolPct: data.volatility.annualizedVolPct,
      horizonDays,
      perpAnnualFundingPct: baseCarry?.perpAnnualFundingPct ?? 0,
      perpVenue: baseCarry?.perpVenue ?? `No Direct ${targetSymbol} Perp`,
      hasDirectPerp: baseCarry?.hasDirectPerp ?? false,
      targetSymbol,
      lowerRatio,
      upperRatio,
    });
  }, [data, topCleanEval, horizonDays, lowerRatio, upperRatio, mint]);

  const liveEmpiricalReplay = useMemo(() => {
    if (!data?.ohlcvBars?.length || !topCleanEval) return data?.empiricalReplay ?? null;
    return simulateEmpiricalLpPathReplay({
      bars: data.ohlcvBars,
      lowerRatio,
      upperRatio,
      capitalUsd,
      fullRangeFeeAprPct: topCleanEval.fullRangeFeeAprPct,
      feeTierBps: data.referencePool?.feeTierBps ?? 25,
      reserveUsd: data.referencePool?.reserveUsd ?? 0,
      horizonDays,
    });
  }, [data, topCleanEval, lowerRatio, upperRatio, capitalUsd, horizonDays]);

  const liveRangeFrontier = useMemo(() => {
    if (!data?.ohlcvBars?.length || !topCleanEval) return data?.rangeFrontier ?? null;
    return buildRangeWidthFrontier({
      bars: data.ohlcvBars,
      capitalUsd,
      fullRangeFeeAprPct: topCleanEval.fullRangeFeeAprPct,
      feeTierBps: data.referencePool?.feeTierBps ?? 25,
      reserveUsd: data.referencePool?.reserveUsd ?? 0,
      horizonDays,
    });
  }, [data, topCleanEval, capitalUsd, horizonDays]);

  const exportLpBundle = useCallback(() => {
    if (!data || data.mint !== mint || loading) return;
    downloadDeskAuditBundle({
      desk: 'lp',
      filenameSlug: `${mint.slice(0, 6)}-${horizonDays}d`,
      permalinkState: {
        tab: 'lp',
        mint,
        lower: lowerPct,
        upper: upperPct,
        cap: capitalUsd,
        horizon: (horizonDays === 7 || horizonDays === 30 || horizonDays === 90 ? horizonDays : 30) as 7 | 30 | 90,
      },
      inputs: { mint, capitalUsd, horizonDays, lowerPct, upperPct },
      outputs: {
        lp: data,
        liveHedgedCarry,
        liveEmpiricalReplay,
        liveRangeFrontier,
      },
    });
  }, [loading, mint, capitalUsd, horizonDays, lowerPct, upperPct, data, liveHedgedCarry, liveEmpiricalReplay, liveRangeFrontier]);

  useDeskCommandListener('lp', {
    onRefresh: () => void fetchLp(undefined, true),
    onExport: exportLpBundle,
  });

  return {
    mint, setMint,
    capitalUsd, setCapitalUsd,
    horizonDays, setHorizonDays,
    lowerPct, setLowerPct,
    upperPct, setUpperPct,
    shockPct, setShockPct,
    lowerRatio, upperRatio,
    loading, error, data,
    evaluations, ilCurve, topCleanEval,
    liveHedgedCarry, liveEmpiricalReplay, liveRangeFrontier,
    fetchLp, exportLpBundle,
  };
}
