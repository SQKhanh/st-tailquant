'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ImpermanentLossChart } from '@/components/charts/ImpermanentLossChart';
import { ErrorBanner } from '@/components/ui/ErrorBanner';
import { MetricCard } from '@/components/ui/MetricCard';
import type { BreakEvenVolatilityReport, DeltaHedgedCarryReport } from '@/domain/lp/carry-hedging';
import { evaluateLpPools } from '@/domain/lp/evaluator';
import { buildIlCurve } from '@/domain/lp/math';
import { fmtPct } from '@/domain/shared/format';
import { PRESET_TOKENS } from '@/domain/shared/presets';
import { isValidBase58 } from '@/domain/shared/security';
import type { SolanaPoolSummary, WhaleHolderSummary } from '@/domain/shared/types';
import type { VolatilityEstimatorReport } from '@/domain/shared/volatility';
import { readClientTabCache, safeFetchJson, writeClientTabCache } from '@/features/shared/fetchClient';
import { LpControlsBar } from './LpControlsBar';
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
  hedgedCarry?: (BreakEvenVolatilityReport & DeltaHedgedCarryReport) | null;
  whaleHolders: WhaleHolderSummary | null;
  error?: string;
}

export function LpPlannerTab({
  selectedMintOverride,
  onScanHolderWallet,
}: {
  selectedMintOverride?: string | null;
  onScanHolderWallet?: (address: string) => void;
}) {
  const initialMint =
    selectedMintOverride && isValidBase58(selectedMintOverride)
      ? selectedMintOverride
      : PRESET_TOKENS[0].mint;
  const [mint, setMint] = useState(initialMint);
  const [capitalUsd, setCapitalUsd] = useState(10_000);
  const [horizonDays, setHorizonDays] = useState(30);
  const [lowerPct, setLowerPct] = useState(-15);
  const [upperPct, setUpperPct] = useState(20);
  const [shockPct, setShockPct] = useState(-20);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<LpApiResponse | null>(null);

  const fetchLp = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const url = `/api/lp?mint=${encodeURIComponent(mint)}`;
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

  const lowerRatio = Math.max(0.05, 1 + lowerPct / 100);
  const upperRatio = Math.max(lowerRatio + 0.01, 1 + upperPct / 100);

  const evaluations = useMemo(() => {
    if (!data?.pools?.length) return [];
    const annVol = data.volatility.annualizedVol ?? Math.max(0.05, data.volatility.annualizedVolPct / 100);
    return evaluateLpPools(data.pools, annVol, capitalUsd, horizonDays, lowerRatio, upperRatio);
  }, [data, capitalUsd, horizonDays, lowerRatio, upperRatio]);

  const ilCurve = useMemo(() => buildIlCurve(lowerRatio, upperRatio), [lowerRatio, upperRatio]);
  const topCleanEval = evaluations.find((e) => !e.isAnomalyFlagged) ?? evaluations[0];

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
                  ? `LVR -${topCleanEval.expectedLvrCostPct.toFixed(2)}% · Rebal -${topCleanEval.rebalanceDragPct.toFixed(2)}%`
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
              capitalUsd={capitalUsd}
              horizonDays={horizonDays}
              lowerPct={lowerPct}
              upperPct={upperPct}
              shockPct={shockPct}
              setShockPct={setShockPct}
              fullRangeFeeAprPct={topCleanEval.fullRangeFeeAprPct}
              effectiveRangeFeeAprPct={topCleanEval.effectiveRangeFeeAprPct}
            />
          )}

          <ImpermanentLossChart curve={ilCurve} lowerRatio={lowerRatio} upperRatio={upperRatio} />
          <VolatilityAndCarryPanel volEstimators={data.volEstimators} hedgedCarry={data.hedgedCarry} />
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
