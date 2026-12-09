# TailQuant — 3-Minute Demo Script (English)

> **Target Track:** Long Tail: Trading & Financial Markets with CoinGecko Data (`#1 = $3,000 USDC`)  
> **Core Thesis:** *"Are the numbers right, and is the risk handled?"* — Live, zero-fake-alpha Solana DEX analytics powered by CoinGecko Analyst API, Solana Mainnet RPC, Jupiter v1, and Solana Actions/Blinks v2.

---

## [0:00 – 0:25] Hook & Terminal Overview
- **On Screen:** Open `TailQuant` live app (`http://localhost:3002` / deployed URL). Point to the top telemetry strip showing **CoinGecko Analyst: LIVE**, **Solana RPC Slot**, and **Jupiter v1 live SOL quote**.
- **Narration:**
  > "Most Solana backtesters lie to traders. They test strategies only on surviving blue-chip tokens, ignore dynamic pool slippage, and hide impermanent loss behind inflated APRs.
  > **TailQuant** is an institutional Solana quant terminal built on CoinGecko Analyst data, Solana Mainnet RPC, and Jupiter quotes with one rule: **make every number mathematically verifiable, and make every risk impossible to miss.**"

## [0:25 – 1:15] Tab 1 — Survivorship-Bias-Free DEX Backtester
- **On Screen:** Show the auto-loaded **SOL / USDC (Orca Whirlpool)** backtest (`1h × 168 bars` live CoinGecko OHLCV):
  - Point to **Gross PnL** vs **Fee + Slippage Drag** vs **Net PnL**, **Max Drawdown**, **Sharpe/Sortino**, and the dual-panel **Equity & Underwater Drawdown SVG Chart**.
- **Action:** Click **"Survivorship-Bias-Free Basket (6 Live Pools)"** and run.
- **Narration:**
  > "Here on SOL/USDC, you immediately see Gross PnL next to exact swap fee drag and reserve-based slippage drag, plus our underwater drawdown panel.
  > Now let's eliminate survivorship bias. When I click **Survivorship-Bias-Free Basket**, TailQuant pulls 6 live Solana pools from CoinGecko Analyst `/trending_pools`, `/new_pools`, and blue-chips simultaneously. Watch the amber dashed line—that's the **Survivor-Only Illusion** if you drop distressed pools—versus the solid green **Unbiased Net Equity** across the entire basket, exposing the exact **Survivorship Bias Gap**."
- **Action:** Click **Export CSV** / **Decision Log JSON** to highlight timestamp-traceable audit trails.

## [1:15 – 1:55] Tab 2 — Concentrated LP Risk & Impermanent Loss Lab
- **On Screen:** Switch to **LP Risk Lab**, click `JUP` or `BONK`, adjust the CLMM range slider (e.g., `-15% / +20%`).
- **Narration:**
  > "In the **LP Risk Lab**, we compute **annualized realized volatility** directly from CoinGecko 168-hour OHLCV candles, then numerically integrate **exact constant-product (`2√r/(1+r) - 1`)** and **concentrated CLMM Impermanent Loss** across Raydium, Orca, and Meteora pools. We even flag pools with spoofed reserve-to-volume ratios so LPs never chase fake TVL."

## [1:55 – 2:30] Tab 3 — Execution Slippage Auditor, 300-Trade Flow & RWA Board
- **On Screen:** Switch to **Execution & RWA** (`BONK` or `JUP`), highlight the `$100 / $1K / $5K / $25K` Jupiter vs CoinGecko slippage curve, the **Optimal TWAP Split** box, the **300-Trade Live Microstructure Flow**, and the **Tokenized Stocks & RWA Monitor**.
- **Narration:**
  > "Before firing size, traders audit real execution cost. TailQuant compares live Jupiter v1 quotes at `$100` to `$25,000` against CoinGecko reference spot, calculates hidden slippage in basis points, recommends optimal **TWAP child splits**, analyzes order-flow imbalance across 300 real pool prints, and monitors **Solana Tokenized Stocks (xStocks)** premiums against global spot."

## [2:30 – 3:00] Tab 4 — Solana Wallet Risk & Live Blink v2 + Wrap-Up
- **On Screen:** Switch to **Wallet Risk & Blink**, click **Orca Protocol Treasury** or **Pump.fun Fee Vault**, show **HHI Concentration Index**, exit-liquidity traps, and the live **Solana Action / Blink v2.1.3** payload (`/api/actions/quote/[mint]`).
- **Narration:**
  > "Finally, paste any Solana wallet or click a preset treasury. TailQuant reads native SOL, SPL, and Token-2022 balances straight from Solana Mainnet RPC, prices them via CoinGecko batch token prices, scores **HHI concentration**, flags thin-liquidity exit traps, and generates a live **Solana Blink** pre-audited for execution slippage.
  > All formulas are unit-tested, 100% live data, and ready to run in seconds. Thanks for watching."
