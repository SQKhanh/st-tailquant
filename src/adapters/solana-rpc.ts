import { solanaSlot } from '@/domain/shared/slot';
import { isValidBase58 } from '@/domain/shared/security';
import { withTtlCache } from './cache';

const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const DEFAULT_RPC_URL = 'https://api.mainnet-beta.solana.com';
const PUBLIC_FALLBACK_RPC_URL = 'https://solana-rpc.publicnode.com';

export function getSolanaRpcUrls(): string[] {
  const configured = (process.env.SOLANA_RPC_URL || '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  const extra = (process.env.SOLANA_RPC_FALLBACK_URL || '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean);
  const combined = [...configured, ...extra, DEFAULT_RPC_URL, PUBLIC_FALLBACK_RPC_URL];
  return Array.from(new Set(combined));
}

function buildCombinedSignal(externalSignal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeoutSig = AbortSignal.timeout(timeoutMs);
  if (!externalSignal) return timeoutSig;
  if (typeof AbortSignal.any === 'function') {
    return AbortSignal.any([externalSignal, timeoutSig]);
  }
  return timeoutSig;
}

const MAX_CONCURRENT_RPC = 3;
let activeRpcCalls = 0;
const rpcWaiters: Array<() => void> = [];

async function withRpcSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (activeRpcCalls >= MAX_CONCURRENT_RPC) {
    await new Promise<void>((resolve) => rpcWaiters.push(resolve));
  }
  activeRpcCalls += 1;
  try {
    return await fn();
  } finally {
    activeRpcCalls -= 1;
    const next = rpcWaiters.shift();
    if (next) next();
  }
}

export async function rpcCall<T>(
  method: string,
  params: unknown[],
  signal?: AbortSignal
): Promise<T> {
  return withRpcSlot(() => executeRpcCall<T>(method, params, signal));
}

async function executeRpcCall<T>(
  method: string,
  params: unknown[],
  signal?: AbortSignal
): Promise<T> {
  const urls = getSolanaRpcUrls();
  const deadline = Date.now() + 10_000;
  let lastError: Error = new Error('Solana RPC unreachable');

  for (let urlIdx = 0; urlIdx < urls.length; urlIdx++) {
    const rpcUrl = urls[urlIdx];
    for (let attempt = 0; attempt < 2; attempt++) {
      if (signal?.aborted) throw new Error('Request aborted by client');
      const remMs = deadline - Date.now();
      if (remMs <= 200) throw lastError;
      try {
        const res = await fetch(rpcUrl, {
          method: 'POST',
          signal: buildCombinedSignal(signal, Math.min(3_500, remMs)),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
          cache: 'no-store',
        });
        if (res.status === 403) {
          lastError = new Error(`Solana RPC HTTP ${res.status}`);
          break;
        }
        if (res.status === 429 || res.status >= 500) {
          lastError = new Error(`Solana RPC HTTP ${res.status}`);
          if (attempt === 0 && !signal?.aborted && deadline - Date.now() > 500) {
            await new Promise((r) => setTimeout(r, 260 + Math.floor(Math.random() * 180)));
            continue;
          }
          break;
        }
        if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status}`);
        const json = (await res.json()) as { result?: T; error?: { message: string } };
        if (json.error) throw new Error(`Solana RPC error: ${json.error.message}`);
        return json.result as T;
      } catch (err) {
        if (signal?.aborted) throw new Error('Request aborted by client');
        lastError = err instanceof Error ? err : new Error(String(err));
        const isTimeout =
          lastError.name === 'TimeoutError' || /timeout|abort/i.test(lastError.message);
        if (isTimeout) break; // immediately fail over to next RPC mirror on timeout
        if (attempt === 0 && deadline - Date.now() > 400) {
          await new Promise((r) => setTimeout(r, 100 + Math.floor(Math.random() * 120)));
        }
      }
    }
  }
  throw lastError;
}

export interface ParsedTokenAccountItem {
  account?: {
    data?: {
      parsed?: {
        info?: { mint?: string; owner?: string; tokenAmount?: { uiAmount?: number | null; decimals?: number; amount?: string; uiAmountString?: string } };
      };
    };
  };
}

export async function getTokenMintAuthorities(mint: string): Promise<{
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  decimals: number;
}> {
  if (!isValidBase58(mint)) {
    throw new Error('Invalid mint');
  }
  const cached = await withTtlCache(`mintauth:v2:${mint}`, 120_000, async () => {
    const info = await rpcCall<{
      value?: {
        data?: {
          parsed?: {
            info?: { mintAuthority?: string | null; freezeAuthority?: string | null; decimals?: number };
          };
        };
      };
    }>('getAccountInfo', [mint, { encoding: 'jsonParsed' }]);

    const parsed = info?.value?.data?.parsed?.info;
    if (typeof parsed?.decimals !== 'number' || !Number.isInteger(parsed.decimals) ||
        parsed.decimals < 0 || parsed.decimals > 18) throw new Error('Mint decimals unavailable');
    return {
      mintAuthorityActive: Boolean(parsed.mintAuthority),
      freezeAuthorityActive: Boolean(parsed.freezeAuthority),
      decimals: parsed.decimals,
    };
  });
  return cached.data;
}

export async function getBatchMintAuthorities(
  mints: string[]
): Promise<
  Record<string, { mintAuthorityActive: boolean | null; freezeAuthorityActive: boolean | null; decimals: number }>
> {
  const valid = mints.filter((m) => isValidBase58(m)).slice(0, 15);
  if (valid.length === 0) return {};
  const cached = await withTtlCache(`batchmintauth:${valid.join(',')}`, 120_000, async () => {
    const info = await rpcCall<{
      value?: Array<{
        data?: {
          parsed?: {
            info?: { mintAuthority?: string | null; freezeAuthority?: string | null; decimals?: number };
          };
        };
      } | null>;
    }>('getMultipleAccounts', [valid, { encoding: 'jsonParsed' }]);

    const map: Record<
      string,
      { mintAuthorityActive: boolean | null; freezeAuthorityActive: boolean | null; decimals: number }
    > = {};
    valid.forEach((mint, idx) => {
      const parsed = info?.value?.[idx]?.data?.parsed?.info;
      if (parsed) {
        map[mint] = {
          mintAuthorityActive: Boolean(parsed.mintAuthority),
          freezeAuthorityActive: Boolean(parsed.freezeAuthority),
          decimals: Number(parsed.decimals ?? 6),
        };
      }
    });
    return map;
  });
  return cached.data;
}

function tokenLeg(result: PromiseSettledResult<{ value: ParsedTokenAccountItem[] }>, owner: string) {
  const rows = result.status === 'fulfilled' && result.value?.value;
  if (!Array.isArray(rows)) return { ok: false, accounts: [] };
  const accounts = rows.filter(row => {
    const info = row?.account?.data?.parsed?.info;
    const token = info?.tokenAmount;
    const raw = token?.amount;
    const amount = token?.uiAmount;
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) return false;
    if (raw !== undefined && (typeof raw !== 'string' || !/^\d{1,20}$/.test(raw) ||
        BigInt(raw) > 18_446_744_073_709_551_615n || (BigInt(raw) > 0n) !== (amount > 0))) return false;
    if (token?.uiAmountString !== undefined && (typeof token.uiAmountString !== 'string' ||
        !/^\d+(\.\d+)?$/.test(token.uiAmountString) || Number(token.uiAmountString) !== amount)) return false;
    return typeof info?.mint === 'string' && isValidBase58(info.mint) &&
      (info.owner === undefined || info.owner === owner);
  });
  return { ok: accounts.length === rows.length, accounts };
}

// Observe all three existing requests independently. Missing/malformed results
// are not empty arrays, and an absent native account says nothing about SPL.
export async function fetchWalletRawHoldings(cleanAddress: string, signal?: AbortSignal) {
  const tokens = (programId: string) => rpcCall<{ value: ParsedTokenAccountItem[] }>(
    'getTokenAccountsByOwner', [cleanAddress, { programId }, { encoding: 'jsonParsed' }], signal
  );
  const [account, classic, extensions] = await Promise.allSettled([
    rpcCall<{ value: { lamports: number; executable?: boolean } | null }>(
      'getAccountInfo', [cleanAddress, { encoding: 'base64' }], signal
    ),
    tokens(TOKEN_PROGRAM_ID),
    tokens(TOKEN_2022_PROGRAM_ID),
  ]);
  const value = account.status === 'fulfilled' ? account.value?.value : undefined;
  const lamports = value === null ? 0 : value?.lamports;
  const native = typeof lamports === 'number' && Number.isSafeInteger(lamports) && lamports >= 0;
  const spl = tokenLeg(classic, cleanAddress);
  const token2022 = tokenLeg(extensions, cleanAddress);
  return {
    rpc: { native, spl: spl.ok, token2022: token2022.ok },
    solBalance: native ? lamports / 1e9 : 0,
    isExecutableAccount: value?.executable === true,
    accounts: [...spl.accounts, ...token2022.accounts],
  };
}

export async function pingSolanaRpc(): Promise<{ ok: boolean; slot: number | null }> {
  try {
    const slot = solanaSlot(await rpcCall<unknown>('getSlot', []));
    return { ok: slot !== null, slot };
  } catch {
    return { ok: false, slot: null };
  }
}
