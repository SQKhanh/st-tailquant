import { withTtlCache } from '@/adapters/cache';
import { pingSolanaRpc } from '@/adapters/solana-rpc';
import { DEFAULT_LP_RANGE } from '@/domain/lp/constants';
import { PRESET_WALLETS, SOL_MINT } from '@/domain/shared/presets';
import { clampInt, isValidBase58, sanitizeErrorMessage } from '@/domain/shared/security';
import { runBacktestService, type BasketBacktestResponse } from './backtest.service';
import { runExecutionService, type ExecutionServiceResult } from './execution.service';
import { runLpService, type LpServiceResult } from './lp.service';
import { runExecutionMatrixService, type MatrixServiceResult } from './matrix.service';
import { ServiceHttpError, type TelemetryContext } from './telemetry';
import { runWalletAuditService, type WalletAuditServiceResult } from './wallet-audit.service';

export interface BriefQueryInput {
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
  basket: BriefSectionState<BasketBacktestResponse>;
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
  params: { walletAddress: string; orderUsd: number; capitalUsd: number },
  telemetry?: TelemetryContext
): Promise<Omit<ExecutiveBriefPayload, 'cached' | 'stale'>> {
  const startedAt = Date.now();
  telemetry?.addUpstream('coingecko');
  telemetry?.addUpstream('jupiter');
  telemetry?.addUpstream('solana-rpc');

  const [slotSettled, basketSettled, lpSettled, execSettled, matrixSettled, walletSettled] =
    await Promise.allSettled([
      pingSolanaRpc(),
      runBacktestService({ mode: 'basket', capital: params.capitalUsd }, telemetry),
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
  if (basketSettled.status === 'fulfilled' && basketSettled.value.mode === 'basket' &&
      (basketSettled.value.basket.cohortMeta?.partial || basketSettled.value.stale)) {
    partialFailures.push('basket inputs');
  }
  const solanaSlot = slotSettled.status === 'fulfilled' ? slotSettled.value.slot : null;

  return {
    generatedAtIso: new Date().toISOString(),
    solanaSlot,
    basket: settleSection(
      'basket',
      basketSettled as PromiseSettledResult<BasketBacktestResponse>,
      partialFailures
    ),
    lp: settleSection('lp', lpSettled, partialFailures),
    execution: settleSection('execution', execSettled, partialFailures),
    matrix: settleSection('matrix', matrixSettled, partialFailures),
    wallet: settleSection('wallet', walletSettled, partialFailures),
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

  if (input.executionOrderUsd !== undefined && input.executionOrderUsd !== null && input.executionOrderUsd !== '') {
    const o = Number(input.executionOrderUsd);
    if (!Number.isFinite(o) || o < 100) {
      throw new ServiceHttpError(400, 'Invalid executionOrderUsd for Executive Brief');
    }
  }
  if (input.capitalUsd !== undefined && input.capitalUsd !== null && input.capitalUsd !== '') {
    const c = Number(input.capitalUsd);
    if (!Number.isFinite(c) || c < 100) {
      throw new ServiceHttpError(400, 'Invalid capitalUsd for Executive Brief');
    }
  }

  const orderUsd = clampInt(input.executionOrderUsd, 1_000, 5_000_000, 25_000);
  const capitalUsd = clampInt(input.capitalUsd, 100, 10_000_000, 10_000);
  const cacheKey = `brief:v3:${rawWallet}:${orderUsd}:${capitalUsd}`;

  const cachedRes = await withTtlCache(cacheKey, 30_000, () =>
    buildExecutiveBriefData({ walletAddress: rawWallet, orderUsd, capitalUsd }, telemetry)
  );
  telemetry?.recordCacheState(cachedRes);

  return {
    ...cachedRes.data,
    cached: cachedRes.cached,
    stale: cachedRes.stale || Boolean(cachedRes.data.basket.data?.stale),
  };
}
