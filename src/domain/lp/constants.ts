export const DEFAULT_LP_RANGE = {
  lowerRatio: 0.8,
  upperRatio: 1.25,
  lowerPct: -20,
  upperPct: 25,
} as const;

export const LP_DEPOSIT_ERROR = 'Enter a whole-dollar LP deposit from $100 to $10,000,000.';

// LP controls, permalinks and the API must describe exactly the same position.
export function parseLpCapital(raw: string | number): number | null {
  if (typeof raw === 'string' && !/^\d+(?:\.0+)?$/.test(raw.trim())) return null;
  const usd = Number(raw);
  return Number.isInteger(usd) && usd >= 100 && usd <= 10_000_000 ? usd : null;
}
