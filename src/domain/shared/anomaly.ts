export const STABLE_MINTS = new Set([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  'USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA', // USDS
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', // PYUSD
  'HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr', // EURC
  '2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH', // USDG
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
  'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp', // AAPLx
  'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W', // SPYx
]);

/**
 * Detects homoglyph spoofing across Cyrillic, Armenian, Greek (e.g. MASΚ / LΑΥER),
 * mathematical stylized Unicode, Fullwidth ASCII, and zero-width / bidi override sequences.
 */
export function detectUnicodeConfusable(text: string): { flagged: boolean; reason?: string } {
  if (!text) return { flagged: false };
  const hasCyrillicOrArmenian = /[\u0400-\u04FF\u0530-\u058F]/.test(text);
  const hasGreekConfusable = /[\u0370-\u03FF]/.test(text);
  const hasMixedScriptLatin = /[A-Za-z]/.test(text) && /[\u0370-\u058F\u13A0-\u13FF\u2160-\u2188\uFF01-\uFF5E]/.test(text);
  const hasMathStyled = /[\u{1D400}-\u{1D7FF}]/u.test(text);
  const hasFullwidth = /[\uFF01-\uFF5E]/.test(text);
  const hasInvisibleOrBidi = /[\u061C\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE00-\uFE0F\uFEFF]/.test(text);
  const nfkcShifted = text.normalize('NFKC') !== text && (hasFullwidth || hasMathStyled);
  if (
    hasCyrillicOrArmenian ||
    hasGreekConfusable ||
    hasMixedScriptLatin ||
    hasMathStyled ||
    hasFullwidth ||
    hasInvisibleOrBidi ||
    nfkcShifted
  ) {
    return {
      flagged: true,
      reason: 'Unicode homoglyph, mixed-script, fullwidth, or invisible spoof sequence detected',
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
 * Quarantine unsolicited spoof / phantom airdrops claiming inflated paper value
 * while carrying < $100 24h DEX volume, exceeding pool reserve by >2.5x on dead volume,
 * or disguising ASCII tickers with Unicode confusables / zero-width characters.
 */
export function isPhantomAirdropMark(
  mint: string,
  rawValueUsd: number,
  volume24hUsd: number | null,
  symbol?: string,
  poolReserveUsd?: number | null
): boolean {
  if (SOL_LST_MINTS.has(mint) || STABLE_MINTS.has(mint) || RWA_MINTS.has(mint)) {
    return false;
  }
  if (symbol && detectUnicodeConfusable(symbol).flagged) {
    return true;
  }
  const hasLowVol = volume24hUsd !== null && Number.isFinite(volume24hUsd) && volume24hUsd < 100;
  if (hasLowVol && poolReserveUsd !== null && poolReserveUsd !== undefined && poolReserveUsd > 0 && rawValueUsd >= 250) {
    if (rawValueUsd / poolReserveUsd > 2.5) return true;
  }
  if (!(rawValueUsd >= 5_000)) return false;
  return hasLowVol;
}
