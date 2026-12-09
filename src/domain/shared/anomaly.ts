export const STABLE_MINTS = new Set([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  'USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA', // USDS
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', // PYUSD
]);

export const SOL_LST_MINTS = new Set([
  'So11111111111111111111111111111111111111112', // SOL / WSOL
  'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So', // mSOL
  'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn', // JitoSOL
  'bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1', // bSOL
  'jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v', // jupSOL
]);

export const RWA_MINTS = new Set([
  'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', // NVDAx
  'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB', // TSLAx
  'XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN', // GOOGLx
  'XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1', // CRCLx
  'Xs78JED6PFZxWc2wCEPspZW9kL3Se5J7L5TChKgsidH', // STRCx
  'XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ', // MSTRX
  'Xs3oZwbHvqis4NYcf4YKWmEia2eC84wSiVrcYcTqpH8', // SPCXX
  'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp', // AAPLx
  'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W', // SPYx
]);

/**
 * Detects homoglyph spoofing across Cyrillic, Armenian, Greek (e.g. MASΚ / LΑΥER),
 * and mathematical stylized Unicode blocks masquerading as ASCII tickers.
 */
export function detectUnicodeConfusable(text: string): { flagged: boolean; reason?: string } {
  if (!text) return { flagged: false };
  const hasCyrillicOrArmenian = /[\u0400-\u04FF\u0530-\u058F]/.test(text);
  const hasGreekConfusable = /[\u0370-\u03FF]/.test(text);
  const hasMathStyled = /[\u{1D400}-\u{1D7FF}]/u.test(text);
  if (hasCyrillicOrArmenian || hasGreekConfusable || hasMathStyled) {
    return {
      flagged: true,
      reason: 'Unicode homoglyph / spoofed script detected (Cyrillic, Greek, or Armenian confusable)',
    };
  }
  return { flagged: false };
}

export function detectPoolAnomaly(
  name: string,
  reserveUsd: number,
  volume24hUsd: number
): { flagged: boolean; reason?: string } {
  const unicodeCheck = detectUnicodeConfusable(name);
  if (unicodeCheck.flagged) {
    return unicodeCheck;
  }
  if (reserveUsd > 100_000 && volume24hUsd < Math.min(100, reserveUsd * 0.0001)) {
    return {
      flagged: true,
      reason: 'Zero/near-zero 24h trading volume relative to >$100K reserve (phantom liquidity)',
    };
  }
  if (reserveUsd > 100_000_000 && volume24hUsd < reserveUsd * 0.01) {
    return {
      flagged: true,
      reason: 'Anomalous reserve-to-volume ratio (> $100M reserve, < 1% daily turnover)',
    };
  }
  return { flagged: false };
}

/**
 * Quarantine unsolicited spoof / phantom airdrops claiming >= $5,000 paper value
 * while carrying < $100 24h DEX volume (or symbol confusable script).
 */
export function isPhantomAirdropMark(
  mint: string,
  rawValueUsd: number,
  volume24hUsd: number | null,
  symbol?: string
): boolean {
  if (SOL_LST_MINTS.has(mint) || STABLE_MINTS.has(mint) || RWA_MINTS.has(mint)) {
    return false;
  }
  if (symbol && detectUnicodeConfusable(symbol).flagged && rawValueUsd >= 100) {
    return true;
  }
  if (!(rawValueUsd >= 5_000)) return false;
  return volume24hUsd !== null && Number.isFinite(volume24hUsd) && volume24hUsd < 100;
}
