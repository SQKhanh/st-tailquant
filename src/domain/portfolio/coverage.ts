import { fmtUsd } from '../shared/format';
import type { WalletRiskReport } from './types';

export interface WalletCoverage {
  status: 'complete' | 'empty' | 'partial' | 'unavailable';
  rpc: { native: boolean; spl: boolean; token2022: boolean };
  coinGecko: 'available' | 'fallback' | 'unavailable';
  unpriced: number;
  observed?: { mint: string; amount: number; priceUsd: number | null }[];
}

type Subtotal = Pick<WalletRiskReport, 'address' | 'totalValueUsd' | 'pricedTokenCount' |
  'unpricedTokenCount' | 'rpcDegraded' | 'cgBalancesMerged' | 'isEmptyWallet' |
  'isExecutableAccount' | 'spoofFilteredCount' | 'spoofFilteredPhantomUsd'> & {
    solBalance: number | null;
  };
export interface WalletObservation {
  coverage: WalletCoverage;
  report: WalletRiskReport | Subtotal | null;
}

export function allAccounts(rpc: WalletCoverage['rpc']) {
  return rpc.native === true && rpc.spl === true && rpc.token2022 === true;
}

export function unavailableWallet(): WalletObservation {
  return { report: null, coverage: {
    status: 'unavailable', rpc: { native: false, spl: false, token2022: false },
    coinGecko: 'unavailable', unpriced: 0,
  } };
}

// Do not serialize stress, diversification or modeled exits on an incomplete portfolio.
export function observeWallet(report: WalletRiskReport, rpc: WalletCoverage['rpc'],
  coinGecko: WalletCoverage['coinGecko']): WalletObservation {
  const unpriced = report.unpricedTokenCount;
  const coverage: WalletCoverage = { rpc, coinGecko, unpriced, status: 'unavailable' };
  const { address, totalValueUsd, pricedTokenCount, isExecutableAccount, solBalance,
    cgBalancesMerged, spoofFilteredCount, spoofFilteredPhantomUsd } = report;
  const complete = allAccounts(rpc);
  const empty = complete && report.isEmptyWallet === true && totalValueUsd === 0 && !unpriced;
  if (!empty && (!Number.isFinite(totalValueUsd) || totalValueUsd <= 0 || !pricedTokenCount)) {
    return { coverage, report: null };
  }
  if (!empty && complete && !unpriced) return {
    coverage: { ...coverage, status: 'complete' }, report: { ...report, rpcDegraded: false },
  };
  return {
    coverage: { ...coverage, status: empty ? 'empty' : 'partial' },
    report: { address, totalValueUsd, pricedTokenCount, unpricedTokenCount: unpriced,
      isEmptyWallet: empty, rpcDegraded: !complete, isExecutableAccount: rpc.native ? isExecutableAccount : undefined,
      solBalance: rpc.native || solBalance > 0 ? solBalance : null, cgBalancesMerged,
      spoofFilteredCount, spoofFilteredPhantomUsd },
  };
}

// Only snapshots carrying positive coverage evidence can claim an empty account.
export function readWallet(input?: Partial<WalletObservation> & { stale?: boolean }): WalletObservation {
  const c = input?.coverage, r = input?.report;
  if (!c || input?.stale || !c.rpc || ![c.rpc.native,c.rpc.spl,c.rpc.token2022].every(v => typeof v === 'boolean') ||
    !Number.isSafeInteger(c.unpriced) || c.unpriced < 0 ||
    !['available','fallback','unavailable'].includes(c.coinGecko)) return unavailableWallet();
  if (c.observed !== undefined && (!Array.isArray(c.observed) || c.observed.some(x => !x ||
    typeof x.mint !== 'string' || !Number.isFinite(x.amount) || x.amount <= 0 ||
    (x.priceUsd !== null && (!Number.isFinite(x.priceUsd) || x.priceUsd <= 0))))) return unavailableWallet();
  if (c.status === 'unavailable') return { coverage: c, report: null };
  if (!r || (c.rpc.native && r.solBalance === null) || r.rpcDegraded !== !allAccounts(c.rpc) || r.unpricedTokenCount !== c.unpriced ||
    !Number.isSafeInteger(r.pricedTokenCount) || r.pricedTokenCount < 0 ||
    (r.solBalance !== null && (!Number.isFinite(r.solBalance) || r.solBalance < 0))) return unavailableWallet();
  const priced = Number.isFinite(r.totalValueUsd) && r.totalValueUsd > 0 && r.pricedTokenCount > 0 && r.isEmptyWallet === false;
  if (c.status === 'complete' && priced && !c.unpriced && !r.rpcDegraded && 'holdings' in r &&
      Array.isArray(r.holdings) && r.holdings.length && [r.trueExitValueUsd,r.hhiIndex,r.portfolioBetaVsSol].every(Number.isFinite)) {
    return { coverage: c, report: r };
  }
  if (c.status === 'empty' && !r.rpcDegraded && r.isEmptyWallet === true && !c.observed?.length && !r.pricedTokenCount &&
      !c.unpriced && r.solBalance === 0 && r.totalValueUsd === 0) return { coverage: c, report: r };
  if (c.status === 'partial' && priced && (c.unpriced || r.rpcDegraded)) return { coverage: c, report: r };
  return unavailableWallet();
}

export function walletUsd(value: number) {
  return value > 0 && value < 0.01 ? '<$0.01' : fmtUsd(value);
}

export function walletEvidence(report?: WalletObservation['report'], coverage?: WalletCoverage) {
  const { coverage: c, report: r } = readWallet({ coverage, report });
  const full = c.status === 'complete' && r && 'holdings' in r ? r : null;
  const missing = [!c.rpc.native && 'native SOL', !c.rpc.spl && 'SPL', !c.rpc.token2022 && 'Token-2022'].filter(Boolean);
  const label = full ? 'Clean Paper NAV' : c.status === 'partial' ? 'Partial wallet · priced subtotal'
    : c.status === 'empty' ? 'Verified empty' : 'Wallet unavailable';
  const amount = r ? walletUsd(r.totalValueUsd) : 'N/A';
  const note = [missing.length ? 'Missing RPC: ' + missing.join(', ') : 'Native SOL, SPL and Token-2022 checked',
    c.coinGecko === 'fallback' && 'CoinGecko fallback', c.unpriced > 0 && c.unpriced + ' unpriced or excluded',
    !full && 'Whole-wallet risk not evaluated'].filter(Boolean).join(' · ');
  return { label, amount, note, full };
}
