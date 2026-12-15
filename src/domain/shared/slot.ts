// Solana Mainnet getSlot is an integer observation. Do not round an invalid
// response or coerce a numeric-looking string into a different block reference.
export function solanaSlot(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

export function pastUtc(value: unknown, now = Date.now()): string | null {
  if (typeof value !== 'string') return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms) || ms <= 0 || ms > now) return null;
  const iso = new Date(ms).toISOString();
  return value === iso || value === iso.replace('.000Z', 'Z') ? value : null;
}

// A Brief is a historical report. The observation is when its RPC request
// resolved, not a block timestamp, dashboard health probe or report-build time.
export function briefSlot(value: unknown, observed: unknown, generated: unknown, now = Date.now()) {
  const slot = solanaSlot(value);
  const report = pastUtc(generated, now);
  const at = slot !== null && report ? pastUtc(observed, Date.parse(report)) : null;
  const note = slot === null ? 'RPC observation unavailable' :
    at ? 'RPC observed ' + at : 'RPC time unavailable';
  return { slot, at, note };
}
