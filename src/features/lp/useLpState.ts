'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeHedgedCarrySummary,
  type BreakEvenVolatilityReport,
  type DeltaHedgedCarryReport,
} from '@/domain/lp/carry-hedging';
import { DEFAULT_LP_RANGE, LP_DEPOSIT_ERROR, parseLpCapital } from '@/domain/lp/constants';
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
import { clearClientTabCache, readClientTabCache, safeFetchJson, writeClientTabCache } from '@/features/shared/fetchClient';

export interface LpApiResponse {
  mint: string;
  poolAddress?: string;
  stale: boolean;
  freshUntil?: number;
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

const EXPIRED = 'LP observations expired. Refresh to get a current estimate.';

// Reports issued before the source-clock protocol retain the ordinary tab TTL.
function expired({ freshUntil }: LpApiResponse, now = Date.now()) {
  return freshUntil !== undefined && (!Number.isSafeInteger(freshUntil) || now >= freshUntil);
}

// The selected token may be either side of a pair. A cache hit and a fresh
// response must attest to the same mint before driving charts or an Audit.
function matchesLpMint(data: LpApiResponse, mint: string) {
  const ref = data?.referencePool;
  if (data?.mint !== mint || data.stale !== false || expired(data) || !ref?.address ||
      (data.poolAddress !== undefined && data.poolAddress !== ref.address) ||
      !Array.isArray(data.pools) || !data.pools.every(p => p?.address &&
        (p.baseMint === mint || p.quoteMint === mint))) return false;
  const pair = data.pools.find(p => p.address === ref.address);
  return Boolean(pair && (!ref.baseMint || ref.baseMint === pair.baseMint) &&
    (!ref.quoteMint || ref.quoteMint === pair.quoteMint));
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
  const [capitalInput, setCapitalInput] = useState(lpP?.invalidLpCapital ? '' : String(lpP?.cap ?? 10_000));
  const capitalUsd = parseLpCapital(capitalInput) ?? 0;
  const capitalWarning = capitalUsd ? null : LP_DEPOSIT_ERROR;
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

  const [fetching, setLoading] = useState(!capitalWarning);
  const [failure, setFailure] = useState<{ mint: string; message: string } | null>(null);
  const [observation, setData] = useState<LpApiResponse | null>(null);
  const selected = observation?.mint === mint ? observation : null;
  const elapsed = selected && (selected.stale || expired(selected));
  const data = elapsed || capitalWarning ? null : selected;
  const error = elapsed ? EXPIRED : failure?.mint === mint ? failure.message : null;
  // An invalid inbound link gets an editable draft, not an implicit $10k request.
  const needsRefresh = !observation && !failure && !fetching;
  const loading = !capitalWarning && (fetching || (!needsRefresh && !data && !error));

  // Retire only this mounted snapshot. Never mutate the tab cache or replace
  // a newer observation if an old timer runs late.
  const retire = useCallback((source: LpApiResponse) => {
    setData(active => active === source ? { ...source, stale: true } : active);
  }, []);

  useEffect(() => {
    if (!observation || observation.stale || observation.freshUntil === undefined) return;
    const deadline = observation.freshUntil;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      clearTimeout(timer);
      const left = deadline - Date.now();
      if (left > 0) timer = setTimeout(check, Math.min(left, 60_000));
      else retire(observation);
    };
    timer = setTimeout(check, Math.max(0, Math.min(deadline - Date.now(), 60_000)));
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', check);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', check);
    };
  }, [observation, retire]);

  const requestId = useRef(0);
  const fetchLp = useCallback(
    async (signal?: AbortSignal, bypassCache = false) => {
      const cur = paramsRef.current;
      if (!cur.capitalUsd) return;
      const id = ++requestId.current;
      setLoading(true);
      setData(null);
      setFailure(null);
      try {
        const params = new URLSearchParams({
          mint,
          capital: String(cur.capitalUsd),
          horizon: String(cur.horizonDays),
          lower: cur.lowerRatio.toFixed(4),
          upper: cur.upperRatio.toFixed(4),
        });
        const url = `/api/lp?${params.toString()}`;
        const cached = bypassCache ? null : readClientTabCache<LpApiResponse>(url);
        if (cached && matchesLpMint(cached, mint)) {
          setData(cached);
          notifyDeskSynced();
          return;
        }
        if (cached && expired(cached)) {
          clearClientTabCache(url);
          throw new Error(EXPIRED);
        }
        // Never roll back to a superseded APR after a failed refresh.
        clearClientTabCache(url);
        const json = await safeFetchJson<LpApiResponse>(url, { signal });
        if (signal?.aborted || id !== requestId.current) return;
        if (!matchesLpMint(json, mint)) {
          throw new Error('No current LP data for this mint. Please retry.');
        }
        writeClientTabCache(url, json);
        setData(json);
        notifyDeskSynced();
      } catch (e) {
        if (!signal?.aborted && id === requestId.current) {
          setData(null);
          setFailure({ mint, message: e instanceof Error ? e.message : 'LP evaluation failed' });
        }
      } finally {
        if (!signal?.aborted && id === requestId.current) setLoading(false);
      }
    },
    [mint]
  );

  useEffect(() => {
    if (!paramsRef.current.capitalUsd) return;
    const generation = requestId;
    const scheduled = ++generation.current;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      if (scheduled === generation.current) void fetchLp(ctrl.signal);
    }, 60);
    return () => {
      generation.current++;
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
    if (!data || !topCleanEval) return null;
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
    if (!data?.ohlcvBars?.length || !topCleanEval) return null;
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
    if (!data?.ohlcvBars?.length || !topCleanEval) return null;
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
    // A suspended tab may deliver the button or E shortcut before its timer.
    const generatedAtMs = Date.now();
    if (expired(data, generatedAtMs)) return retire(data);
    downloadDeskAuditBundle({
      desk: 'lp',
      generatedAtMs,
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
        // Market evidence and its original deadline stay immutable. Every
        // scenario-dependent value must belong to the inspector's active run.
        lp: {
          ...data, capitalUsd, horizonDays, lowerRatio, upperRatio, evaluations, ilCurve,
          hedgedCarry: liveHedgedCarry, empiricalReplay: liveEmpiricalReplay, rangeFrontier: liveRangeFrontier,
        },
        liveHedgedCarry,
        liveEmpiricalReplay,
        liveRangeFrontier,
      },
    });
  }, [loading, mint, capitalUsd, horizonDays, lowerPct, upperPct, data, retire, lowerRatio, upperRatio,
    evaluations, ilCurve, liveHedgedCarry, liveEmpiricalReplay, liveRangeFrontier]);

  useDeskCommandListener('lp', {
    onRefresh: () => void fetchLp(undefined, true),
    onExport: exportLpBundle,
  });

  return {
    mint, setMint,
    capitalUsd, capitalInput, setCapitalInput, capitalWarning, needsRefresh,
    setCapitalUsd: (n: number) => setCapitalInput(String(n)),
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
