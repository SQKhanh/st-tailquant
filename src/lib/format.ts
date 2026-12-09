export function fmtUsd(v: number, compact = false): string {
  if (!Number.isFinite(v) || Math.abs(v) < 1e-12) return '$0.00';
  if (compact) {
    const abs = Math.abs(v);
    const sign = v < 0 ? '-' : '';
    if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
    if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  }
  const abs = Math.abs(v);
  if (abs > 0 && abs < 0.01) {
    return `${v < 0 ? '-' : ''}$${abs.toPrecision(4)}`;
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(v);
}

export function fmtPrice(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return '$0.00';
  if (v >= 100) return `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (v >= 1) return `$${v.toFixed(4)}`;
  if (v >= 0.001) return `$${v.toFixed(6)}`;
  return `$${v.toExponential(3)}`;
}

export function fmtPct(v: number, signed = true, decimals = 2): string {
  if (!Number.isFinite(v)) return `${(0).toFixed(decimals)}%`;
  const threshold = 0.5 * 10 ** -decimals;
  const clean = Math.abs(v) < threshold ? 0 : v;
  const prefix = signed && clean > 0 ? '+' : '';
  return `${prefix}${clean.toFixed(decimals)}%`;
}

export function fmtNum(v: number, decimals = 2): string {
  if (!Number.isFinite(v)) return '0';
  const threshold = 0.5 * 10 ** -decimals;
  const clean = Math.abs(v) < threshold ? 0 : v;
  return clean.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function shortAddr(addr: string, head = 4, tail = 4): string {
  if (!addr || addr.length <= head + tail + 2) return addr;
  return `${addr.slice(0, head)}...${addr.slice(-tail)}`;
}
