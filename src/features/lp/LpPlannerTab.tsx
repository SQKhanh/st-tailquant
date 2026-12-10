'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ImpermanentLossChart } from '@/components/charts/ImpermanentLossChart';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { MetricCard } from '@/components/ui/MetricCard';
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
import { fmtNegPct, fmtPct } from '@/domain/shared/format';
import type { TailQuantPermalinkState } from '@/domain/shared/permalink';
import { PRESET_TOKENS } from '@/domain/shared/presets';
import { isValidBase58 } from '@/domain/shared/security';
import type { OhlcvBar, SolanaPoolSummary, WhaleHolderSummary } from '@/domain/shared/types';
import type { VolatilityEstimatorReport } from '@/domain/shared/volatility';
import { readClientTabCache, safeFetchJson, writeClientTabCache } from '@/features/shared/fetchClient';
import { LpControlsBar } from './LpControlsBar';
import { LpPathFrontierPanel } from './LpPathFrontierPanel';
import { LpPoolsTable } from './LpPoolsTable';
import { LpShockSimulator } from './LpShockSimulator';
import { LpWhaleHoldersSection } from './LpWhaleHoldersSection';
import { VolatilityAndCarryPanel } from './VolatilityAndCarryPanel';

interface LpApiResponse {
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

export function LpPlannerTab({
  selectedMintOverride,
  initialPermalink,
  isActive = true,
  onScanHolderWallet,
}: {
  selectedMintOverride?: string | null;
  initialPermalink?: TailQuantPermalinkState | null;
  isActive?: boolean;
  onScanHolderWallet?: (address: string) => void;
}) {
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

  const fetchLp = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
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
        const cached = readClientTabCache<LpApiResponse>(url, 30_000);
        if (cached) {
          setData(cached);
          setLoading(false);
          return;
        }
        const json = await safeFetchJson<LpApiResponse>(url, { signal });
        writeClientTabCache(url, json);
        setData(json);
      } catch (e) {
        if (!signal?.aborted) {
          setData(null);
          setError(e instanceof Error ? e.message : 'LP evaluation failed');
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [mint]
  );

  useEffect(() => {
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
      bars: data.ohlcvBars, lowerRatio, upperRatio, capitalUsd,
      fullRangeFeeAprPct: topCleanEval.fullRangeFeeAprPct,
      feeTierBps: data.referencePool?.feeTierBps ?? 25,
      reserveUsd: data.referencePool?.reserveUsd ?? 0, horizonDays,
    });
  }, [data, topCleanEval, lowerRatio, upperRatio, capitalUsd, horizonDays]);

  const liveRangeFrontier = useMemo(() => {
    if (!data?.ohlcvBars?.length || !topCleanEval) return data?.rangeFrontier ?? null;
    return buildRangeWidthFrontier({
      bars: data.ohlcvBars, capitalUsd,
      fullRangeFeeAprPct: topCleanEval.fullRangeFeeAprPct,
      feeTierBps: data.referencePool?.feeTierBps ?? 25,
      reserveUsd: data.referencePool?.reserveUsd ?? 0, horizonDays,
    });
  }, [data, topCleanEval, capitalUsd, horizonDays]);

  return (
    <div className="space-y-4">
      <LpControlsBar
        mint={mint}
        setMint={setMint}
        capitalUsd={capitalUsd}
        setCapitalUsd={setCapitalUsd}
        horizonDays={horizonDays}
        setHorizonDays={setHorizonDays}
        lowerPct={lowerPct}
        setLowerPct={setLowerPct}
        upperPct={upperPct}
        setUpperPct={setUpperPct}
        loading={loading}
        onRefresh={() => void fetchLp()}
        isActive={isActive}
        permalinkState={{
          tab: 'lp',
          mint,
          lower: lowerPct,
          upper: upperPct,
          cap: capitalUsd,
          horizon: (horizonDays === 7 || horizonDays === 30 || horizonDays === 90 ? horizonDays : 30) as 7 | 30 | 90,
        }}
      />

      {error && <ErrorBanner message={error} onRetry={() => void fetchLp()} />}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <MetricCard
              label="Realized Vol (Ann.)"
              value={`${data.volatility.annualizedVolPct.toFixed(1)}%`}
              sub={`Daily σ ${data.volatility.dailyVolPct.toFixed(2)}% (${data.volatility.ohlcvBars}h bars)`}
              tone="amber"
            />
            <MetricCard
              label="Range Fee APR"
              value={topCleanEval ? `${topCleanEval.effectiveRangeFeeAprPct.toFixed(1)}%` : '—'}
              sub={topCleanEval ? `${topCleanEval.clmmEfficiencyMultiplier.toFixed(2)}x CLMM · ${topCleanEval.timeInRangeProbPct.toFixed(0)}% in-range` : ''}
              tone="emerald"
            />
            <MetricCard
              label="1st-Passage Breach"
              value={topCleanEval ? `${topCleanEval.firstPassageTouchProbPct.toFixed(0)}% Touch` : '—'}
              sub={
                topCleanEval
                  ? `Terminal ${topCleanEval.terminalOutOfRangeProbPct.toFixed(0)}% (↓${topCleanEval.lowerBreachProbPct.toFixed(0)}% ↑${topCleanEval.upperBreachProbPct.toFixed(0)}%)`
                  : '—'
              }
              tone="rose"
              tooltip={{
                label: 'Continuous First-Passage Touch vs Terminal Breach',
                summary:
                  'Reflection Principle barrier probability guarantees Continuous Path Touch Prob ≥ Terminal Expiry Breach Prob under GBM diffusion.',
                formula: 'P_touch(τ) ≥ P_terminal(τ)',
              }}
            />
            <MetricCard
              label="LVR-Adjusted Edge"
              value={topCleanEval ? fmtPct(topCleanEval.netClmmEdgeAfterLvrPct) : '—'}
              sub={
                topCleanEval
                  ? `LVR ${fmtNegPct(topCleanEval.expectedLvrCostPct)} · Rebal ${fmtNegPct(topCleanEval.rebalanceDragPct)}`
                  : '$0'
              }
              tone={(topCleanEval?.netClmmEdgeAfterLvrPct ?? 0) >= 0 ? 'emerald' : 'rose'}
              tooltip={{
                label: 'Milionis LVR & Sigma-Coupled Rebalance Cost',
                summary:
                  'Separates ongoing Loss-Versus-Rebalancing (σ² arbitrage bleed) from discrete range-reset gas/slippage drag.',
                formula: 'Net_LVR = Fees − LVR(σ²,√t) − Rebal_Drag',
              }}
            />
            <MetricCard
              label="Top-10 Whales"
              value={data.whaleHolders ? `${data.whaleHolders.top10Pct.toFixed(1)}%` : 'N/A'}
              sub={data.whaleHolders ? `Top 1 wallet: ${data.whaleHolders.top1Pct.toFixed(1)}%` : 'CoinGecko /top_holders'}
              tone={(data.whaleHolders?.top10Pct ?? 0) > 50 ? 'rose' : 'cyan'}
              className="col-span-2 md:col-span-1"
            />
          </div>

          {topCleanEval && (
            <LpShockSimulator
              capitalUsd={capitalUsd} horizonDays={horizonDays}
              lowerPct={lowerPct} upperPct={upperPct}
              shockPct={shockPct} setShockPct={setShockPct}
              fullRangeFeeAprPct={topCleanEval.fullRangeFeeAprPct}
              effectiveRangeFeeAprPct={topCleanEval.effectiveRangeFeeAprPct}
            />
          )}

          <ImpermanentLossChart curve={ilCurve} lowerRatio={lowerRatio} upperRatio={upperRatio} />
          <VolatilityAndCarryPanel volEstimators={data.volEstimators} hedgedCarry={liveHedgedCarry} />
          <LpPathFrontierPanel
            replay={liveEmpiricalReplay}
            frontier={liveRangeFrontier}
            lowerPct={lowerPct}
            upperPct={upperPct}
            onApplyPresetWidth={(l, u) => {
              setLowerPct(l);
              setUpperPct(u);
            }}
          />
          <LpPoolsTable evaluations={evaluations} horizonDays={horizonDays} mint={mint} />
          <LpWhaleHoldersSection
            whaleHolders={data.whaleHolders}
            onScanHolderWallet={onScanHolderWallet}
          />
        </>
      )}
    </div>
  );
}
