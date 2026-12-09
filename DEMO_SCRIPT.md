# TailQuant v2.0 — 3-Minute Demo Script (English)

> **Target Track:** Long Tail: Trading & Financial Markets with CoinGecko Data (`#1 = $3,000 USDC`)  
> **Core Thesis:** *"Are the numbers right, and is the risk handled?"* — Institutional Solana Quant Workstation powered by CoinGecko Analyst API, Solana Mainnet RPC, Jupiter v1, and Solana Actions/Blinks v2.1.3.

---

## [0:00 – 0:25] Hook & Workstation Telemetry
- **On Screen:** Open `TailQuant` live (`https://st-tailquant.vercel.app`). Point to top telemetry strip: **CoinGecko Analyst: LIVE**, **Solana RPC Slot**, **Jupiter v1 live SOL quote**.
- **Narration:**
  > "Most DeFi backtesters lie by omission. They cherry-pick surviving blue-chips, ignore liquidity-adjusted slippage, and quote fake LP APRs without volatility-adjusted impermanent loss.
  > **TailQuant v2.0** is an institutional Solana quant workstation built on CoinGecko Analyst data, Solana Mainnet RPC, and Jupiter v1 with one standard: **prove every number mathematically, and stress-test every tail risk.**"

## [0:25 – 1:15] Tab 1 — Multi-Horizon Backtester, 3-Strategy Matrix & Survivorship Basket
- **On Screen:** Switch horizon to **`1d × 90 bars (90d)`** on `SOL / USDC`, toggle **`2x` Slippage Stress**, and point to:
  1. Synchronized **Price + Entry/Exit Signals SVG Chart** + **Equity & Underwater Drawdown Chart**
  2. **All-3-Strategy Side-by-Side Matrix** showing Gross, Drag, Net, Max DD, **95% VaR**, and **99% CVaR**
  3. Click **Survivorship-Bias-Free Basket (6 Live Pools)**.
- **Narration:**
  > "Across 90 days of real CoinGecko OHLCV, you see every buy and stop-loss fill on price alongside our Equity & Underwater Drawdown curves, historical 95% VaR, 99% CVaR, and all 3 rules benchmarked under a 2x illiquidity shock.
  > Switching to **Survivorship-Bias-Free Basket** tests 6 live Solana pools simultaneously—mixing blue-chips with trending and micro-cap long-tail pools capped at 10% of pool reserve—exposing the exact gap between the survivor-only illusion and unbiased reality. You can export the full CSV trade log or JSON decision audit in one click."

## [1:15 – 1:55] Tab 2 — Concentrated LP Risk Lab & Price-Shock Simulator
- **On Screen:** Switch to **LP Risk Lab** (`JUP`), drag the **Simulated Spot Price Move slider (`-40%` -> `+50%`)**, highlight **Top-10 Whale Control** (`/top_holders`) and **Turnover vs Required Breakeven Hurdle** (`Clears IL` vs `IL > Fees`).
- **Narration:**
  > "In the **LP Risk Lab**, we measure annualized realized volatility directly from CoinGecko 168-hour candles, check top-10 whale concentration, and compute exact constant-product (`2√r/(1+r) - 1`) and CLMM range impermanent loss. Dragging the spot-shock slider immediately shows USD outcomes for HODL vs CPMM vs CLMM—and our cross-DEX table flags which Raydium, Orca, or Meteora pools actually clear their breakeven turnover hurdle versus spoofed-TVL traps."

## [1:55 – 2:30] Tab 3 — Execution Slippage, Perp Funding/Basis & RWA Arbitrage
- **On Screen:** Switch to **Execution, Perps & RWA** (`WIF`), point to `$100..$25K` slippage curve (**10 TWAP clips saving $448+**), type a custom stress order size, scroll to **Perpetual Funding, OI & Solana DEX Spot-Basis Monitor** (`/derivatives`), and **Tokenized Stocks & RWA Board** (`NVDAx` cross-checked on Solana).
- **Narration:**
  > "Before routing size on `WIF`, Jupiter quotes reveal 194 bps slippage at $25K—and TailQuant recommends a 10-clip TWAP saving over $440. Just below, we pull CoinGecko `/derivatives` across Binance, OKX, and Bybit to detect funding and Solana DEX spot-basis divergence, audit 300 live prints, and track Tokenized Stocks like `NVDAx` against global spot."

## [2:30 – 3:00] Tab 4 — Wallet Stress Tests & Live Blink Builder
- **On Screen:** Switch to **Wallet Risk & Blink** (`Jupiter v6 Authority`), show **HHI 4,967**, `CASH (1:1) SETTLEMENT` stablecoins, **Portfolio Macro Stress Tests**, and click **`Dry-Run $100 Swap Tx`** on the interactive **Solana Blink v2.1.3** builder.
- **Narration:**
  > "Finally, paste any Solana wallet to read live SPL and Token-2022 balances from Mainnet RPC, score HHI concentration, run Flash Crash and 2x Liquidity Freeze stress tests, and dry-run a live slippage-audited **Solana Blink** swap transaction via Jupiter.
  > 16 unit tests, 100% live data, zero fake alpha. Thank you!"
