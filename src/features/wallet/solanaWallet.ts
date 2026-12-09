'use client';

export interface InjectedSolanaProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  publicKey?: { toBase58(): string; toString(): string } | null;
  connect?: (opts?: { onlyIfTrusted?: boolean }) => Promise<{
    publicKey?: { toBase58(): string; toString(): string };
  }>;
  disconnect?: () => Promise<void>;
  signAndSendTransaction?: (tx: unknown) => Promise<{ signature?: string } | string>;
  request?: (args: { method: string; params?: Record<string, unknown> }) => Promise<{
    signature?: string;
    publicKey?: string;
  }>;
}

interface StandardWalletAccount {
  address: string;
}

interface StandardWalletLike {
  name?: string;
  accounts?: readonly StandardWalletAccount[];
  features?: Record<
    string,
    {
      connect?: () => Promise<{ accounts?: readonly StandardWalletAccount[] }>;
      disconnect?: () => Promise<void>;
      signAndSendTransaction?: (
        ...inputs: Array<{ account: StandardWalletAccount; transaction: Uint8Array; chain: string }>
      ) => Promise<Array<{ signature: Uint8Array }>>;
    }
  >;
}

export interface ConnectedBrowserWallet {
  address: string;
  walletName: string;
  disconnect: () => Promise<void>;
  signAndSendBase64Tx: (base64Tx: string) => Promise<string>;
}

function decodeBase64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function connectBrowserSolanaWallet(): Promise<ConnectedBrowserWallet> {
  const win = window as unknown as {
    phantom?: { solana?: InjectedSolanaProvider };
    solflare?: InjectedSolanaProvider;
    backpack?: { solana?: InjectedSolanaProvider };
    solana?: InjectedSolanaProvider;
    navigator?: Navigator & { wallets?: { get?: () => StandardWalletLike[] } };
  };

  // 1. Prefer Wallet Standard Solana providers if registered in navigator
  const standardWallets = win.navigator?.wallets?.get?.() ?? [];
  const stdSol = standardWallets.find(
    (w) => Boolean(w.features?.['standard:connect'] && w.features?.['solana:signAndSendTransaction'])
  );
  if (stdSol?.features?.['standard:connect']?.connect) {
    const conn = await stdSol.features['standard:connect'].connect();
    const account = conn.accounts?.[0] ?? stdSol.accounts?.[0];
    if (account?.address) {
      return {
        address: account.address,
        walletName: stdSol.name || 'Solana Wallet',
        disconnect: async () => {
          await stdSol.features?.['standard:disconnect']?.disconnect?.();
        },
        signAndSendBase64Tx: async (b64: string) => {
          const sender = stdSol.features?.['solana:signAndSendTransaction']?.signAndSendTransaction;
          if (!sender) throw new Error('Connected wallet does not expose solana:signAndSendTransaction');
          const res = await sender({
            account,
            transaction: decodeBase64ToBytes(b64),
            chain: 'solana:mainnet',
          });
          const sigBytes = res?.[0]?.signature;
          return sigBytes ? btoa(String.fromCharCode(...sigBytes)) : 'Submitted via Wallet Standard';
        },
      };
    }
  }

  // 2. Fall back cleanly to injected Phantom / Solflare / Backpack / window.solana
  const candidates: Array<[string, InjectedSolanaProvider | undefined]> = [
    ['Phantom', win.phantom?.solana],
    ['Solflare', win.solflare],
    ['Backpack', win.backpack?.solana],
    ['Browser Wallet', win.solana],
  ];
  const match = candidates.find(([, p]) => Boolean(p?.connect));
  if (!match || !match[1]?.connect) {
    throw new Error(
      'No Solana browser wallet extension detected (Phantom / Solflare / Backpack). Paste any address above or test a whale preset.'
    );
  }

  const walletName = match[0];
  const provider = match[1];
  const connectFn = provider.connect;
  if (!connectFn) {
    throw new Error('Detected wallet provider does not implement connect().');
  }
  const res = await connectFn.call(provider);
  const pk = res?.publicKey ?? provider.publicKey;
  const address = pk?.toBase58?.() ?? pk?.toString?.() ?? '';
  if (!address) throw new Error('Wallet connection returned empty public key.');

  return {
    address,
    walletName,
    disconnect: async () => {
      await provider.disconnect?.();
    },
    signAndSendBase64Tx: async (b64: string) => {
      if (provider.request) {
        const sent = await provider.request({
          method: 'signAndSendTransaction',
          params: { message: b64 },
        });
        if (sent?.signature) return sent.signature;
      }
      throw new Error(
        `${walletName} connected (${address.slice(0, 4)}...${address.slice(-4)}), but raw message signing requires a Wallet Standard v2 extension or Wallet Blink viewer.`
      );
    },
  };
}
