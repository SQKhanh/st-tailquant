export function fmtNum(n: number | null, decimals = 2): string {
  if (n === null) return 'N/A';
  if (!Number.isFinite(n)) return '0';
  const threshold = 0.5 * 10 ** -decimals;
  const clean = Math.abs(n) < threshold ? 0 : n;
  return clean.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function fmtUsd(n: number, compact = false): string {
  if (!Number.isFinite(n)) return '$0.00';
  const clean = Math.abs(n) < 0.005 ? 0 : n;
  const abs = Math.abs(clean);
  const sign = clean < 0 ? '-' : '';
  if (compact) {
    if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  }
  return `${sign}$${abs.toLocaleString('en-US', {
    minimumFractionDigits: abs > 0 && abs < 1 ? 4 : 2,
    maximumFractionDigits: abs > 0 && abs < 1 ? 4 : 2,
  })}`;
}

/**
 * Formats a signed USD delta cleanly (+$X.XX, -$X.XX, or $0.00).
 * Structurally prevents invalid "+-$" concatenation across any input.
 */
export function formatSignedUsd(n: number, compact = false): string {
  if (!Number.isFinite(n) || Math.abs(n) < 0.005) return '$0.00';
  if (n < 0) return fmtUsd(n, compact);
  return `+${fmtUsd(n, compact)}`;
}

export function fmtNegUsd(n: number, compact = false): string {
  if (!Number.isFinite(n) || Math.abs(n) < 0.005) return '$0.00';
  return `-${fmtUsd(Math.abs(n), compact)}`;
}

export function fmtPct(n: number | null, showSign = true): string {
  if (n === null) return 'N/A';
  if (!Number.isFinite(n)) return '0.00%';
  const clean = Math.abs(n) < 0.005 ? 0 : n;
  if (clean === 0) return '0.00%';
  const sign = showSign && clean > 0 ? '+' : '';
  return `${sign}${clean.toFixed(2)}%`;
}

/**
 * Formats a difference between two percentage returns in percentage points (pp).
 */
export function fmtPp(n: number | null, showSign = true): string {
  if (n === null) return 'N/A';
  if (!Number.isFinite(n)) return '0.00 pp';
  const clean = Math.abs(n) < 0.005 ? 0 : n;
  if (clean === 0) return '0.00 pp';
  const sign = showSign && clean > 0 ? '+' : '';
  return `${sign}${clean.toFixed(2)} pp`;
}

export function fmtNegPct(n: number, decimals = 2): string {
  const threshold = 0.5 * 10 ** -decimals;
  if (!Number.isFinite(n) || Math.abs(n) < threshold) {
    return `${(0).toFixed(decimals)}%`;
  }
  return `-${Math.abs(n).toFixed(decimals)}%`;
}

export function fmtPrice(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '$0.00';
  if (n >= 100) return `$${n.toFixed(2)}`;
  if (n >= 1) return `$${n.toFixed(4)}`;
  if (n >= 0.001) return `$${n.toFixed(6)}`;
  return `$${n.toExponential(3)}`;
}

export function shortAddr(addr: string, head = 4, tail = 4): string {
  if (!addr) return '';
  if (addr.length <= head + tail + 3) return addr;
  return `${addr.slice(0, head)}...${addr.slice(-tail)}`;
}

const POOL_CATEGORY_LABELS: Record<string, string> = {
  bluechip: 'Bluechip',
  trending: 'Trending',
  new_longtail: 'New Tail',
  delisted_dead: 'CG Delisted',
};

export function formatPoolCategoryLabel(category?: string): string {
  if (!category) return 'Pool';
  return POOL_CATEGORY_LABELS[category] ?? category;
}
