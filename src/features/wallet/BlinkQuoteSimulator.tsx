'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, ExternalLink, Play, Send, Zap } from 'lucide-react';
import { PRESET_TOKENS, PRESET_WALLETS } from '@/domain/shared/presets';
import { shortAddr } from '@/domain/shared/format';
import { parseBoundedNumber } from '@/domain/shared/validation-ui';
import { safeFetchJson } from '@/features/shared/fetchClient';
import type { ConnectedBrowserWallet } from './solanaWallet';

export function BlinkQuoteSimulator({
  walletAddress,
  connectedWallet = null,
}: {
  walletAddress: string;
  connectedWallet?: ConnectedBrowserWallet | null;
}) {
  const [blinkMint, setBlinkMint] = useState(PRESET_TOKENS[0].mint);
  const [blinkAmountInput, setBlinkAmountInput] = useState('250');
  const [amountWarning, setAmountWarning] = useState<string | null>(null);
  const [signingTx, setSigningTx] = useState(false);
  const [blinkPayload, setBlinkPayload] = useState<{
    title?: string;
    description?: string;
    links?: unknown;
  } | null>(null);
  const [blinkDryRun, setBlinkDryRun] = useState<{
    type?: string;
    message?: string;
    transaction?: string;
  } | null>(null);
  const [dryRunning, setDryRunning] = useState(false);
  const [copiedBlink, setCopiedBlink] = useState(false);
  const dryRunCtrlRef = useRef<AbortController | null>(null);

  useEffect(() => () => dryRunCtrlRef.current?.abort(), []);

  const loadBlinkGet = useCallback(async (signal?: AbortSignal) => {
    try {
      const json = await safeFetchJson<{
        title?: string;
        description?: string;
        links?: unknown;
      }>(`/api/actions/quote/${blinkMint}`, { signal });
      setBlinkPayload(json);
    } catch {
      if (!signal?.aborted) setBlinkPayload(null);
    }
  }, [blinkMint]);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      void loadBlinkGet(ctrl.signal);
    }, 10);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [loadBlinkGet]);

  const runBlinkPostDryRun = async (usd: number) => {
    setBlinkAmountInput(String(usd));
    setAmountWarning(null);
    dryRunCtrlRef.current?.abort();
    const ctrl = new AbortController();
    dryRunCtrlRef.current = ctrl;
    setDryRunning(true);
    setBlinkDryRun(null);
    try {
      const json = await safeFetchJson<{
        type?: string;
        message?: string;
        transaction?: string;
        error?: string;
      }>(`/api/actions/quote/${blinkMint}?amountUsd=${usd}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: walletAddress || PRESET_WALLETS[0].address }),
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      setBlinkDryRun(json.error ? { type: 'error', message: json.error } : json);
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setBlinkDryRun({
        type: 'error',
        message: err instanceof Error ? err.message : 'Blink quote transaction build failed.',
      });
    } finally {
      if (!ctrl.signal.aborted) setDryRunning(false);
    }
  };

  const copyBlinkUrl = () => {
    const url = `${window.location.origin}/api/actions/quote/${blinkMint}`;
    void navigator.clipboard.writeText(url);
    setCopiedBlink(true);
    setTimeout(() => setCopiedBlink(false), 1800);
  };

  return (
    <div className="min-w-0 rounded-xl border border-tq-border bg-tq-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-amber-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-200">
            Solana Actions / Blinks v2.1.3 Interactive Simulator &amp; Swap Builder
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={blinkMint}
            onChange={(e) => {
              dryRunCtrlRef.current?.abort();
              setDryRunning(false);
              setBlinkDryRun(null);
              setBlinkMint(e.target.value);
            }}
            aria-label="Select Blink Token"
            className="min-h-[44px] rounded border border-tq-border bg-tq-surface-alt px-2.5 py-1 text-xs text-slate-200 lg:min-h-0 sm:px-2"
          >
            {PRESET_TOKENS.map((t) => (
              <option key={t.mint} value={t.mint}>
                {t.symbol} Blink ({shortAddr(t.mint)})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={copyBlinkUrl}
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-elevated px-2.5 py-1 text-xs text-slate-200 hover:border-emerald-500/50 lg:min-h-0"
          >
            <Copy className="h-3 w-3" />
            {copiedBlink ? 'Copied!' : 'Copy Blink URL'}
          </button>
          <a
            href="/.well-known/actions.json"
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[44px] items-center gap-1 rounded border border-tq-border bg-tq-elevated px-2.5 py-1 text-xs text-cyan-300 hover:border-cyan-500/50 lg:min-h-0"
          >
            actions.json <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-tq-border bg-tq-surface-alt p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
            Rendered Blink Action Card (GET)
          </div>
          <div className="mt-2 text-sm font-semibold text-white">
            {blinkPayload?.title || 'Loading Blink metadata...'}
          </div>
          <div className="mt-1 font-mono-num text-xs text-slate-300">
            {blinkPayload?.description || 'Fetching live CoinGecko spot & Jupiter slippage...'}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void runBlinkPostDryRun(100)}
              disabled={dryRunning}
              className="min-h-[44px] rounded-md bg-tq-elevated px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/20 disabled:opacity-50 lg:min-h-0"
            >
              Dry-Run $100 Swap Tx
            </button>
            <button
              type="button"
              onClick={() => void runBlinkPostDryRun(1000)}
              disabled={dryRunning}
              className="min-h-[44px] rounded-md bg-tq-elevated px-3 py-1.5 text-xs font-semibold text-cyan-300 ring-1 ring-cyan-500/40 hover:bg-cyan-500/20 disabled:opacity-50 lg:min-h-0"
            >
              Dry-Run $1,000 Swap Tx
            </button>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={250000}
                aria-invalid={Boolean(amountWarning)}
                value={blinkAmountInput}
                onChange={(e) => {
                  const raw = e.target.value;
                  setBlinkAmountInput(raw);
                  const v = parseBoundedNumber(raw, 1, 250_000, 'Blink Amount', '$');
                  setAmountWarning(v.warning);
                  if (v.valid) setAmountWarning(null);
                }}
                className={`min-h-[44px] w-20 rounded border bg-tq-bg px-2 py-1 font-mono-num text-xs text-slate-200 lg:min-h-0 ${
                  amountWarning ? 'border-rose-500 ring-1 ring-rose-500/50' : 'border-tq-border'
                }`}
              />
              <button
                type="button"
                onClick={() => {
                  const v = parseBoundedNumber(blinkAmountInput, 1, 250_000, 'Blink Amount', '$');
                  setAmountWarning(v.warning);
                  if (v.valid) void runBlinkPostDryRun(v.clampedValue);
                }}
                disabled={dryRunning}
                className="inline-flex min-h-[44px] items-center gap-1 rounded bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 lg:min-h-0"
              >
                <Play className="h-3 w-3" />
                Build Tx
              </button>
            </div>
          </div>

          {amountWarning && (
            <div role="alert" className="mt-2 rounded border border-rose-500/50 bg-rose-500/15 px-2.5 py-1.5 text-[11px] text-rose-300">
              {amountWarning}
            </div>
          )}

          {blinkDryRun && (
            <div
              role={blinkDryRun.type === 'error' ? 'alert' : undefined}
              className={`mt-3 rounded border p-2.5 text-xs ${
                blinkDryRun.type === 'error'
                  ? 'border-rose-500/40 bg-rose-500/10'
                  : 'border-emerald-500/30 bg-emerald-500/10'
              }`}
            >
              <div className={`font-semibold ${blinkDryRun.type === 'error' ? 'text-rose-300' : 'text-emerald-300'}`}>
                POST Response ({blinkDryRun.type}): {blinkDryRun.message}
              </div>
              {blinkDryRun.transaction && (
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="truncate font-mono-num text-[10px] text-slate-300">
                    Base64 Swap Tx ({blinkDryRun.transaction.length} chars):{' '}
                    {blinkDryRun.transaction.slice(0, 48)}...
                  </span>
                  <button
                    type="button"
                    disabled={signingTx || !connectedWallet}
                    title={connectedWallet ? `Sign & send transaction via ${connectedWallet.walletName}` : 'Connect wallet first'}
                    onClick={() => {
                      if (!connectedWallet) return;
                      void (async () => {
                        setSigningTx(true);
                        try {
                          const sig = await connectedWallet.signAndSendBase64Tx(blinkDryRun.transaction!);
                          setBlinkDryRun((prev) => ({
                            ...prev,
                            message: `Submitted via ${connectedWallet.walletName}: ${sig}`,
                          }));
                        } catch (err) {
                          setAmountWarning(err instanceof Error ? err.message : 'Wallet signing cancelled.');
                        } finally {
                          setSigningTx(false);
                        }
                      })();
                    }}
                    className={`inline-flex min-h-[44px] items-center gap-1 rounded px-2.5 py-1 text-[11px] font-semibold lg:min-h-0 ${
                      connectedWallet
                        ? 'bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-50'
                        : 'cursor-not-allowed border border-tq-border bg-tq-elevated text-slate-400 opacity-65'
                    }`}
                  >
                    <Send className="h-3 w-3" />
                    {signingTx
                      ? 'Signing...'
                      : connectedWallet
                        ? `Sign & Send via ${connectedWallet.walletName}`
                        : 'Sign & Send (Connect Wallet)'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <pre className="min-w-0 max-h-56 overflow-auto rounded-lg border border-tq-border bg-tq-bg p-3 font-mono-num text-[11px] text-emerald-300">
          {blinkPayload ? JSON.stringify(blinkPayload, null, 2) : 'Loading Solana Blink payload...'}
        </pre>
      </div>
    </div>
  );
}
