import { unavailableWallet } from '@/domain/portfolio/coverage';
import { briefSlot, solanaSlot } from '@/domain/shared/slot';
import { withTtlCache } from '@/adapters/cache';
import { pingSolanaRpc } from '@/adapters/solana-rpc';
import { DEFAULT_LP_RANGE } from '@/domain/lp/constants';
import { PRESET_WALLETS, SOL_MINT } from '@/domain/shared/presets';
import { clampInt, isValidBase58, sanitizeErrorMessage } from '@/domain/shared/security';
import { runBacktestService, type BasketBacktestResponse } from './backtest.service';
import { orderNotional } from './execution-input';
import { runExecutionService, type ExecutionServiceResult } from './execution.service';
import { runLpService, type LpServiceResult } from './lp.service';
import { runExecutionMatrixService, type MatrixServiceResult } from './matrix.service';
import { ServiceHttpError, type TelemetryContext } from './telemetry';
import { runWalletAuditService, type WalletAuditServiceResult } from './wallet-audit.service';

export interface BriefQueryInput {
  omitBasket?: boolean;
  wallet?: string | null;
  executionOrderUsd?: string | number | null;
  capitalUsd?: string | number | null;
}

export interface BriefSectionState<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface ExecutiveBriefPayload {
  generatedAtIso: string;
  solanaSlot: number | null;
  solanaSlotObservedAtIso: string | null;
  basket: BriefSectionState<BasketBacktestResponse> & { omitted?: true };
  lp: BriefSectionState<LpServiceResult>;
  execution: BriefSectionState<ExecutionServiceResult>;
  matrix: BriefSectionState<MatrixServiceResult>;
  wallet: BriefSectionState<WalletAuditServiceResult>;
  partialFailures: string[];
  latencyMs: number;
  cached: boolean;
  stale: boolean;
}

function settleSection<T>(
  name: string,
  settled: PromiseSettledResult<T>,
  partialFailures: string[]
): BriefSectionState<T> {
  if (settled.status === 'fulfilled') {
    return { ok: true, data: settled.value };
  }
  partialFailures.push(name);
  return {
    ok: false,
    error: sanitizeErrorMessage(settled.reason, `${name} unavailable`),
  };
}

export async function buildExecutiveBriefData(
  params: { walletAddress: string; orderUsd: number; capitalUsd: number; omitBasket?: boolean },
  telemetry?: TelemetryContext
): Promise<Omit<ExecutiveBriefPayload, 'cached' | 'stale'>> {
  const startedAt = Date.now();
  telemetry?.addUpstream('coingecko');
  telemetry?.addUpstream('jupiter');
  telemetry?.addUpstream('solana-rpc');

  const [slotSettled, basketSettled, lpSettled, execSettled, matrixSettled, walletSettled] =
    await Promise.allSettled([
      pingSolanaRpc().then(probe => {
        const slot = probe?.ok === true ? solanaSlot(probe.slot) : null;
        return slot === null ? null : { slot, at: new Date().toISOString() };
      }),
      // A held or missing desk run must never be replaced by a default sample.
      params.omitBasket ? null : runBacktestService({ mode: 'basket', capital: params.capitalUsd }, telemetry),
      runLpService(
        {
          mint: SOL_MINT,
          capital: params.capitalUsd,
          lower: DEFAULT_LP_RANGE.lowerRatio,
          upper: DEFAULT_LP_RANGE.upperRatio,
        },
        telemetry
      ),
      runExecutionService(
        { mint: SOL_MINT, orderUsd: params.orderUsd, includeDerivatives: true, includeRwa: true },
        telemetry
      ),
      runExecutionMatrixService({ sizeUsd: params.orderUsd, direction: 'buy' }, telemetry),
      runWalletAuditService(params.walletAddress, telemetry),
    ]);

  const partialFailures: string[] = [];
  if (basketSettled.status === 'fulfilled' && basketSettled.value?.mode === 'basket' &&
      (basketSettled.value.basket.cohortMeta?.partial || basketSettled.value.stale)) {
    partialFailures.push('basket inputs');
  }
  if (execSettled.status === 'fulfilled' && execSettled.value.curve?.some(p => p.error)) {
    partialFailures.push('execution inputs');
  }
  if (matrixSettled.status === 'fulfilled') {
    if (matrixSettled.value.stale) partialFailures.push('stale execution matrix');
    if (matrixSettled.value.matrix.rows.some(r => r.unavailableReason)) partialFailures.push('matrix inputs');
  }
  const receipt = slotSettled.status === 'fulfilled' ? slotSettled.value : null;

  const wallet = settleSection('wallet', walletSettled, partialFailures);
  if (wallet.ok && (!wallet.data?.coverage || wallet.data.coverage.status === 'unavailable')) {
    wallet.ok = false;
    wallet.error = 'Wallet unavailable';
    partialFailures.push('wallet');
  } else if (wallet.data?.coverage?.status === 'partial') partialFailures.push('wallet coverage');
  return {
    generatedAtIso: new Date().toISOString(),
    solanaSlot: receipt?.slot ?? null,
    solanaSlotObservedAtIso: receipt?.at ?? null,
    basket: params.omitBasket ? { ok: false, omitted: true } : settleSection(
      'basket',
      basketSettled as PromiseSettledResult<BasketBacktestResponse>,
      partialFailures
    ),
    lp: settleSection('lp', lpSettled, partialFailures),
    execution: settleSection('execution', execSettled, partialFailures),
    matrix: settleSection('matrix', matrixSettled, partialFailures),
    wallet,
    partialFailures,
    latencyMs: Date.now() - startedAt,
  };
}

export async function runExecutiveBriefService(
  input: BriefQueryInput,
  telemetry?: TelemetryContext
): Promise<ExecutiveBriefPayload> {
  const rawWallet = (input.wallet || PRESET_WALLETS[0].address).trim();
  if (!isValidBase58(rawWallet)) {
    throw new ServiceHttpError(400, 'Invalid Solana wallet address for Executive Brief');
  }

  const orderUsd = orderNotional(input.executionOrderUsd);
  if (input.capitalUsd !== undefined && input.capitalUsd !== null && input.capitalUsd !== '') {
    const c = Number(input.capitalUsd);
    if (!Number.isFinite(c) || c < 100) {
      throw new ServiceHttpError(400, 'Invalid capitalUsd for Executive Brief');
    }
  }

  const capitalUsd = clampInt(input.capitalUsd, 100, 10_000_000, 10_000);
  const omitBasket = input.omitBasket === true;
  const cacheKey = `brief:v8:${omitBasket ? 'markets' : 'full'}:${rawWallet}:${orderUsd}:${capitalUsd}`;

  const cachedRes = await withTtlCache(cacheKey, 30_000, () =>
    buildExecutiveBriefData({ walletAddress: rawWallet, orderUsd, capitalUsd, omitBasket }, telemetry),
    { shouldCache: brief => brief.partialFailures.length === 0 }
  );
  telemetry?.recordCacheState(cachedRes);
  // Also normalize older cache entries, without a new RPC or an expensive
  // re-fetch of independent market sections when only slot metadata is absent.
  const data = cachedRes.data;
  const source = data.wallet.data;
  const age = source ? Date.now() - source.fetchedAt : 0;
  // A 30s Brief may have started from a cached 45s audit. Do not renew
  // its observation clock, or re-run the unrelated sections at this boundary.
  const expired = source && (cachedRes.stale || source.stale || !source.coverage ||
    !Number.isFinite(source.fetchedAt) || age < 0 || age >= 45_000);
  const receipt = briefSlot(data.solanaSlot, data.solanaSlotObservedAtIso, data.generatedAtIso);

  return {
    ...data,
    ...(expired && { wallet: { ok: false, error: 'Wallet unavailable', data: {
      ...source, ...unavailableWallet(), historicalPnl: null, stressScenarios: [], stale: true,
      provenance: { ...source.provenance, stale: true },
    } }, partialFailures: [...new Set([...data.partialFailures, 'wallet'])] }),
    solanaSlot: receipt.slot,
    solanaSlotObservedAtIso: receipt.at,
    cached: cachedRes.cached,
    stale: cachedRes.stale || Boolean(data.basket.data?.stale),
  };
}
