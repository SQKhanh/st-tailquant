import { isValidBase58 } from '@/domain/shared/security';
import { withTtlCache } from './cache';

const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

function getSolanaRpcUrl(): string {
  return process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
}

export async function rpcCall<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(getSolanaRpcUrl(), {
    method: 'POST',
    signal: AbortSignal.timeout(9_000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Solana RPC HTTP ${res.status}`);
  const json = (await res.json()) as { result?: T; error?: { message: string } };
  if (json.error) throw new Error(`Solana RPC error: ${json.error.message}`);
  return json.result as T;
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

export async function fetchWalletRawHoldings(cleanAddress: string): Promise<{
  solBalance: number;
  accounts: ParsedTokenAccountItem[];
}> {
  const [balRes, classicRes, tok22Res] = await Promise.all([
    rpcCall<{ value: number }>('getBalance', [cleanAddress]),
    rpcCall<{ value: ParsedTokenAccountItem[] }>('getTokenAccountsByOwner', [
      cleanAddress,
      { programId: TOKEN_PROGRAM_ID },
      { encoding: 'jsonParsed' },
    ]),
    rpcCall<{ value: ParsedTokenAccountItem[] }>('getTokenAccountsByOwner', [
      cleanAddress,
      { programId: TOKEN_2022_PROGRAM_ID },
      { encoding: 'jsonParsed' },
    ]).catch(() => ({ value: [] as ParsedTokenAccountItem[] })),
  ]);
  return {
    solBalance: (balRes?.value ?? 0) / 1e9,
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
