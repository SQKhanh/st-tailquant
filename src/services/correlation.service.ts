import { withTtlCache } from '@/adapters/cache';
import { getPoolOhlcv, getTokenOhlcv } from '@/adapters/coingecko';
import {
  computeCorrelationAndTailMatrix,
  type AssetReturnSeries,
  type CorrelationMatrixResult,
} from '@/domain/portfolio/correlation';
import { DEFAULT_SOLANA_RWA_MINTS, PRESET_TOKENS } from '@/domain/shared/presets';
import { clampNumber } from '@/domain/shared/security';
import { ServiceHttpError, type TelemetryContext } from './telemetry';

export interface CorrelationQueryInput {
  days?: string | number | null;
}

export interface CorrelationServiceResult {
  days: number;
  matrix: CorrelationMatrixResult;
  skippedSymbols: string[];
  cached: boolean;
  stale: boolean;
  fetchedAt: number;
  ageSeconds: number;
}

interface TargetAssetSpec {
  symbol: string;
  isRwa: boolean;
  kind: 'pool' | 'token';
  address: string;
}

function buildCorrelationTargets(): TargetAssetSpec[] {
  const poolTargets: TargetAssetSpec[] = PRESET_TOKENS.filter((t) =>
    ['SOL', 'JUP', 'BONK', 'WIF', 'NVDAx'].includes(t.symbol)
  ).map((t): TargetAssetSpec => ({
    symbol: t.symbol,
    isRwa: t.symbol === 'NVDAx',
    kind: 'pool',
    address: t.defaultPool,
  }));

  const extraRwas: TargetAssetSpec[] = [
    {
      symbol: 'TSLAx',
      isRwa: true,
      kind: 'token' as const,
      address: DEFAULT_SOLANA_RWA_MINTS['tesla-xstock'],
    },
    {
      symbol: 'GOOGLx',
      isRwa: true,
      kind: 'token' as const,
      address: DEFAULT_SOLANA_RWA_MINTS['alphabet-xstock'],
    },
  ].filter((x) => Boolean(x.address));

  return [...poolTargets, ...extraRwas];
}

export async function buildCorrelationMatrixData(days: number): Promise<{
  matrix: CorrelationMatrixResult;
  skippedSymbols: string[];
}> {
  const targets = buildCorrelationTargets();
  const settled = await Promise.allSettled(
    targets.map((t) =>
      t.kind === 'pool'
        ? getPoolOhlcv(t.address, 'day', 1, days)
        : getTokenOhlcv(t.address, 'day', 1, days, true)
    )
  );

  const series: AssetReturnSeries[] = [];
  const skippedSymbols: string[] = [];

  targets.forEach((t, idx) => {
    const r = settled[idx];
    if (r && r.status === 'fulfilled' && r.value.data.length >= 10) {
      series.push({ symbol: t.symbol, isRwa: t.isRwa, bars: r.value.data });
    } else {
      skippedSymbols.push(t.symbol);
    }
  });

  if (series.length < 3) {
    throw new ServiceHttpError(502, 'Insufficient overlapping daily OHLCV series for correlation matrix');
  }

  return {
    matrix: computeCorrelationAndTailMatrix(series, 'SOL'),
    skippedSymbols,
  };
}

export async function runCorrelationService(
  input: CorrelationQueryInput,
  telemetry?: TelemetryContext
): Promise<CorrelationServiceResult> {
  if (input.days !== undefined && input.days !== null && input.days !== '') {
    const parsed = Number(input.days);
    if (!Number.isFinite(parsed) || parsed < 14 || parsed > 180) {
      throw new ServiceHttpError(400, 'Correlation days parameter must be between 14 and 180');
    }
  }

  const days = clampNumber(input.days, 14, 180, 60);
  telemetry?.addUpstream('coingecko');

  const cachedRes = await withTtlCache(`correlation:matrix:v1:${days}`, 180_000, () =>
    buildCorrelationMatrixData(days)
  );
  telemetry?.recordCacheState(cachedRes);

  return {
    days,
    matrix: cachedRes.data.matrix,
    skippedSymbols: cachedRes.data.skippedSymbols,
    cached: cachedRes.cached,
    stale: cachedRes.stale,
    fetchedAt: cachedRes.fetchedAt,
    ageSeconds: cachedRes.ageSeconds,
  };
}
