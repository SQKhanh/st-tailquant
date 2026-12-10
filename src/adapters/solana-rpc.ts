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

export async function rpcCall<T>(
  method: string,
  params: unknown[],
  signal?: AbortSignal
): Promise<T> {
  const urls = getSolanaRpcUrls();
  const deadline = Date.now() + 8_000;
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
          signal: buildCombinedSignal(signal, Math.min(3_000, remMs)),
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
          cache: 'no-store',
        });
        if (res.status === 429 || res.status >= 500) {
          lastError = new Error(`Solana RPC HTTP ${res.status}`);
          if (attempt === 0 && !signal?.aborted && deadline - Date.now() > 400) {
            await new Promise((r) => setTimeout(r, 120 + Math.floor(Math.random() * 140)));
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
        info?: { mint?: string; tokenAmount?: { uiAmount?: number | null; decimals?: number } };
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
    return { mintAuthorityActive: null, freezeAuthorityActive: null, decimals: 6 };
  }
  const cached = await withTtlCache(`mintauth:${mint}`, 120_000, async () => {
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
    if (!parsed) return { mintAuthorityActive: null, freezeAuthorityActive: null, decimals: 6 };
    return {
      mintAuthorityActive: Boolean(parsed.mintAuthority),
      freezeAuthorityActive: Boolean(parsed.freezeAuthority),
      decimals: Number(parsed.decimals ?? 6),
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

export async function fetchWalletRawHoldings(
  cleanAddress: string,
  signal?: AbortSignal
): Promise<{
  solBalance: number;
  isExecutableAccount: boolean;
  accounts: ParsedTokenAccountItem[];
}> {
  const [accRes, classicRes, tok22Res] = await Promise.all([
    rpcCall<{ value: { lamports?: number; executable?: boolean } | null }>(
      'getAccountInfo',
      [cleanAddress, { encoding: 'base64' }],
      signal
    ),
    rpcCall<{ value: ParsedTokenAccountItem[] }>(
      'getTokenAccountsByOwner',
      [cleanAddress, { programId: TOKEN_PROGRAM_ID }, { encoding: 'jsonParsed' }],
      signal
    ),
    rpcCall<{ value: ParsedTokenAccountItem[] }>(
      'getTokenAccountsByOwner',
      [cleanAddress, { programId: TOKEN_2022_PROGRAM_ID }, { encoding: 'jsonParsed' }],
      signal
    ).catch(() => ({ value: [] as ParsedTokenAccountItem[] })),
  ]);
  return {
    solBalance: (accRes?.value?.lamports ?? 0) / 1e9,
    isExecutableAccount: Boolean(accRes?.value?.executable),
    accounts: [...(classicRes?.value || []), ...(tok22Res?.value || [])],
  };
}

export async function pingSolanaRpc(): Promise<{ ok: boolean; slot: number | null }> {
  try {
    const slot = await rpcCall<number>('getSlot', []);
    return { ok: typeof slot === 'number', slot };
  } catch {
    return { ok: false, slot: null };
  }
}
