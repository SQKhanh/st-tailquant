import { withTtlCache } from '@/adapters/cache';
import { getPoolOhlcv, getTokenOhlcv } from '@/adapters/coingecko';
import {
  computeCorrelationAndTailMatrix,
  type AssetReturnSeries,
  type CorrelationMatrixResult,
} from '@/domain/portfolio/correlation';
import { DEFAULT_SOLANA_RWA_MINTS, PRESET_TOKENS } from '@/domain/shared/presets';
import { clampInt } from '@/domain/shared/security';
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
  freshUntil: number;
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

export async function buildCorrelationMatrixData(days: number) {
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

  // Recheck after the slowest feed: an early read can expire during assembly.
  const now = Date.now();
  let fetchedAt = now;
  let freshUntil = Infinity;
  targets.forEach((t, idx) => {
    const result = settled[idx];
    const r = result.status === 'fulfilled' ? result.value : null;
    if (!r || r.stale !== false || !Number.isSafeInteger(r.fetchedAt) || r.fetchedAt > now || r.data.length < 10) {
      skippedSymbols.push(t.symbol);
      return;
    }
    const ttl = t.kind === 'pool' ? 60_000 : 90_000;
    const deadline = Math.min(r.fetchedAt + ttl, r.expiresAt ?? Infinity);
    if (!Number.isSafeInteger(deadline) || deadline <= now) {
      skippedSymbols.push(t.symbol);
      return;
    }
    fetchedAt = Math.min(fetchedAt, r.fetchedAt);
    freshUntil = Math.min(freshUntil, deadline);
    series.push({ symbol: t.symbol, isRwa: t.isRwa, bars: r.data });
  });

  if (!series.some(s => s.symbol === 'SOL')) {
    throw new ServiceHttpError(502, 'SOL benchmark unavailable for this window. Please reload.');
  }

  if (series.length < 3) {
    throw new ServiceHttpError(502, 'Insufficient overlapping daily OHLCV series for correlation matrix');
  }

  return {
    matrix: computeCorrelationAndTailMatrix(series, 'SOL'),
    skippedSymbols, fetchedAt, freshUntil,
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

  const days = clampInt(input.days, 14, 180, 60);
  telemetry?.addUpstream('coingecko');

  const result = await withTtlCache(`correlation:matrix:v3:${days}`, 180_000,
    () => buildCorrelationMatrixData(days), { expiresAt: r => r.freshUntil });
  const now = Date.now();
  const { fetchedAt, freshUntil } = result.data;
  const stale = result.stale || !Number.isSafeInteger(fetchedAt) || now < fetchedAt ||
    !Number.isSafeInteger(freshUntil) || now >= freshUntil;
  telemetry?.recordCacheState({ cached: result.cached, stale });
  return {
    days, ...result.data, cached: result.cached, stale,
    ageSeconds: Math.max(0, Math.round((now - fetchedAt) / 1000)),
  };
}

export function correlationHeaders({ stale, freshUntil }: Pick<CorrelationServiceResult, 'stale' | 'freshUntil'>) {
  const seconds = Math.min(30, Math.floor((freshUntil - Date.now()) / 1000));
  return { 'Cache-Control': !stale && seconds > 0
    ? `public, s-maxage=${seconds}, must-revalidate` : 'no-store' };
}
