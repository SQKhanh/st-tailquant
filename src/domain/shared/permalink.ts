import type { BacktestStrategyId } from '../backtest/types';
import { parseLpCapital } from '../lp/constants';
import { isValidBase58 } from './security';

export type PermalinkTabId = 'backtester' | 'lp' | 'execution' | 'wallet';

export interface TailQuantPermalinkState {
  tab?: PermalinkTabId;
  mode?: 'single' | 'basket';
  pool?: string;
  customPools?: string[];
  strategy?: BacktestStrategyId;
  timeframe?: 'hour' | '4h' | 'day' | 'minute';
  timing?: 'close' | 'next_open';
  cap?: number;
  invalidLpCapital?: boolean;
  fee?: number;
  sl?: number;
  mult?: number;
  mint?: string;
  lower?: number;
  upper?: number;
  horizon?: 7 | 30 | 90;
  sizeUsd?: number;
  dir?: 'buy' | 'sell';
  address?: string;
}

const VALID_STRATEGIES = new Set<BacktestStrategyId>([
  'ema_breakout',
  'rsi_reversion',
  'donchian_breakout',
  'zscore_reversion',
  'volume_regime',
  'buy_and_hold',
]);

const VALID_TIMEFRAMES = new Set(['hour', '4h', 'day', 'minute']);

function finiteIntInRange(raw: string | null, min: number, max: number): number | undefined {
  if (!raw || raw.length > 24 || /[^\d.-]/.test(raw.trim())) return undefined;
  const n = Number(raw.trim());
  if (!Number.isFinite(n)) return undefined;
  const rounded = Math.round(n);
  return rounded >= min && rounded <= max ? rounded : undefined;
}

function finiteFloatInRange(raw: string | null, min: number, max: number): number | undefined {
  if (!raw || raw.length > 24 || /[^\d.-]/.test(raw.trim())) return undefined;
  const n = Number(raw.trim());
  return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
}

/** Parse and strictly sanitize bookmarkable TailQuant URL parameters against XSS, NaN & invalid Base58. */
export function parsePermalinkSearchParams(search: string): TailQuantPermalinkState {
  const sp = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const out: TailQuantPermalinkState = {};

  const rawTab = (sp.get('tab') || '').trim().toLowerCase();
  if (rawTab === 'backtest' || rawTab === 'backtester') out.tab = 'backtester';
  else if (rawTab === 'lp' || rawTab === 'execution' || rawTab === 'wallet') out.tab = rawTab;

  const rawMode = sp.get('mode');
  if (rawMode === 'single' || rawMode === 'basket') out.mode = rawMode;

  const custom = [...new Set((sp.get('customPools') || '').split(',').filter(isValidBase58))].slice(0, 6);
  if (custom.length) out.customPools = custom;

  const pool = sp.get('pool')?.trim() || '';
  if (pool && isValidBase58(pool)) out.pool = pool;

  const mint = sp.get('mint')?.trim() || '';
  if (mint && isValidBase58(mint)) out.mint = mint;

  const address = (sp.get('address') || sp.get('wallet') || '').trim();
  if (address && isValidBase58(address)) out.address = address;

  const strat = sp.get('strategy') as BacktestStrategyId | null;
  if (strat && VALID_STRATEGIES.has(strat)) out.strategy = strat;

  const tf = sp.get('timeframe');
  if (tf && VALID_TIMEFRAMES.has(tf)) out.timeframe = tf as TailQuantPermalinkState['timeframe'];

  const timing = sp.get('timing');
  if (timing === 'close' || timing === 'next_open') out.timing = timing;

  const amount = sp.get('cap') ?? sp.get('capital');
  if (out.tab === 'lp' && amount !== null) {
    const cap = parseLpCapital(amount);
    if (cap === null) out.invalidLpCapital = true;
    else out.cap = cap;
  } else {
    const cap = finiteIntInRange(sp.get('cap') || sp.get('capital'), 100, 10_000_000);
    if (cap !== undefined) out.cap = cap;
  }

  const fee = finiteIntInRange(sp.get('fee'), 0, 500);
  if (fee !== undefined) out.fee = fee;

  const sl = finiteIntInRange(sp.get('sl'), 1, 50);
  if (sl !== undefined) out.sl = sl;

  const mult = finiteIntInRange(sp.get('mult'), 1, 5);
  if (mult !== undefined) out.mult = mult;

  const sizeUsd = finiteIntInRange(sp.get('sizeUsd') || sp.get('orderUsd'), 100, 5_000_000);
  if (sizeUsd !== undefined) out.sizeUsd = sizeUsd;

  const dir = sp.get('dir') || sp.get('direction');
  if (dir === 'buy' || dir === 'sell') out.dir = dir;

  const horizonNum = finiteIntInRange(sp.get('horizon'), 7, 90);
  if (horizonNum === 7 || horizonNum === 30 || horizonNum === 90) out.horizon = horizonNum;

  const lower = finiteFloatInRange(sp.get('lower'), -95, 500);
  const upper = finiteFloatInRange(sp.get('upper'), -90, 900);
  if (lower !== undefined && upper !== undefined && lower < upper) {
    out.lower = lower;
    out.upper = upper;
  }

  return out;
}

/** Serialize active Desk parameters into a canonical clean URL query string. */
export function buildPermalinkSearchString(state: TailQuantPermalinkState): string {
  const sp = new URLSearchParams();
  if (state.tab) {
    sp.set('tab', state.tab === 'backtester' ? 'backtest' : state.tab);
  }
  if (state.mode) sp.set('mode', state.mode);
  if (state.mode === 'basket' && state.customPools?.length) {
    sp.set('customPools', state.customPools.filter(isValidBase58).slice(0, 6).join(','));
  }
  if (state.pool && isValidBase58(state.pool)) sp.set('pool', state.pool);
  if (state.mint && isValidBase58(state.mint)) sp.set('mint', state.mint);
  if (state.address && isValidBase58(state.address)) sp.set('address', state.address);
  if (state.strategy && VALID_STRATEGIES.has(state.strategy)) sp.set('strategy', state.strategy);
  if (state.timeframe && VALID_TIMEFRAMES.has(state.timeframe)) sp.set('timeframe', state.timeframe);
  if (state.timing) sp.set('timing', state.timing);
  if (state.tab === 'lp' && (state.invalidLpCapital || state.cap !== undefined)) {
    sp.set('cap', state.invalidLpCapital ? '' : String(state.cap));
  } else if (state.cap !== undefined && Number.isFinite(state.cap)) sp.set('cap', String(Math.round(state.cap)));
  if (state.fee !== undefined && Number.isFinite(state.fee)) sp.set('fee', String(Math.round(state.fee)));
  if (state.sl !== undefined && Number.isFinite(state.sl)) sp.set('sl', String(Math.round(state.sl)));
  if (state.mult !== undefined && Number.isFinite(state.mult)) sp.set('mult', String(Math.round(state.mult)));
  if (state.lower !== undefined && Number.isFinite(state.lower)) sp.set('lower', String(state.lower));
  if (state.upper !== undefined && Number.isFinite(state.upper)) sp.set('upper', String(state.upper));
  if (state.horizon) sp.set('horizon', String(state.horizon));
  if (state.sizeUsd !== undefined && Number.isFinite(state.sizeUsd)) {
    sp.set('sizeUsd', String(Math.round(state.sizeUsd)));
  }
  if (state.dir) sp.set('dir', state.dir);
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}
