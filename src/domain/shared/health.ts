import { solanaSlot } from './slot';

// A probe is historical evidence, not a quote feed. The display budget is one
// poll interval from the server sample, never from the time a cache returned it.
export const PROBE_WINDOW_MS = 60_000;

export type HealthServices = {
  coingecko: { ok: boolean; tier: string; status: number };
  solanaRpc: { ok: boolean; slot: number | null };
  jupiter: { ok: boolean; solOutUsdc: number | null; observedAtMs?: number };
};

export interface HealthProbe {
  state: 'Checking' | 'Passed' | 'Partial' | 'Failed' | 'Unavailable' | 'Expired';
  at: number | null;
  slot: number | null;
  solOutUsdc: number | null;
  jupiterAt: number | null;
  coingecko: boolean;
  commitSha?: string;
}

export const checking: HealthProbe = {
  state: 'Checking', at: null, slot: null, solOutUsdc: null, jupiterAt: null, coingecko: false,
};
const unavailable: HealthProbe = { ...checking, state: 'Unavailable' };
const expired: HealthProbe = { ...checking, state: 'Expired' };

export function freshProbeTime(at: number | null, now: number): at is number {
  return at !== null && Number.isSafeInteger(at) && at > 0 && at <= now && now - at < PROBE_WINDOW_MS;
}

// Preserve independent services when only one provider fails a probe.
export function probeEvidence(services: Partial<HealthServices> | undefined, at: number, now: number) {
  const { coingecko: cg, solanaRpc: rpc, jupiter: jup } = services ?? {};
  const coingecko = cg?.ok === true && Number.isInteger(cg.status) && cg.status >= 200 && cg.status < 300;
  const slot = rpc?.ok === true ? solanaSlot(rpc.slot) : null;
  // Legacy probe payloads have only the report timestamp. New reports carry
  // the underlying quote time so the 30s Jupiter cache cannot reset its age.
  const rawAt = jup?.observedAtMs === undefined ? at : jup.observedAtMs;
  const out = jup?.solOutUsdc;
  const solOutUsdc = jup?.ok === true && freshProbeTime(rawAt, now) && rawAt <= at &&
    typeof out === 'number' && out >= 1e-6 && out <= Number(18446744073709551615n) / 1e6 ? out : null;
  return { coingecko, slot, solOutUsdc, jupiterAt: solOutUsdc === null ? null : rawAt };
}

export function readHealthProbe(input: unknown, status: number, now: number, floor = 0): HealthProbe {
  const body = input as {
    ok?: boolean; stale?: boolean; timestamp?: string; error?: unknown;
    commitSha?: string; services?: Partial<HealthServices>;
  } | null;
  if (!body || body.error || (status !== 200 && status !== 503) ||
      body.ok !== (status === 200) || typeof body.timestamp !== 'string') return unavailable;
  const at = Date.parse(body.timestamp);
  if (!Number.isFinite(at) || at <= 0 || at > now || new Date(at).toISOString() !== body.timestamp) return unavailable;
  if (at < floor || !freshProbeTime(at, now) || (body.stale !== undefined && body.stale !== false)) return expired;
  const evidence = probeEvidence(body.services, at, now);
  const n = [evidence.coingecko, evidence.slot, evidence.solOutUsdc].filter(Boolean).length;
  if ((!body.ok && n === 3) || (body.ok && n === 0)) return unavailable;
  return {
    ...evidence, at,
    state: n === 3 ? 'Passed' : n > 0 ? 'Partial' : 'Failed',
    commitSha: typeof body.commitSha === 'string' ? body.commitSha.slice(0, 12) : undefined,
  };
}
