# TailQuant — Institutional Solana DEX Quant & Risk Terminal

> **Live Demo:** https://st-tailquant.vercel.app  
> **Long Tail Hackathon Submission — Track: Trading & Financial Markets with CoinGecko Data**  
> **Track Lens:** *"Are the numbers right, and is the risk handled?"*

**TailQuant** is a full-stack Next.js quantitative risk and execution terminal for Solana traders, liquidity providers, and onchain treasuries. Instead of cherry-picking winning tokens or hiding trading friction, TailQuant surfaces **Gross vs. Cost-Adjusted Net PnL**, **Survivorship Bias across Live Long-Tail Pools**, **Exact CPMM/CLMM Impermanent Loss vs. Realized Volatility**, **Live Jupiter Slippage Curves**, and **Onchain Portfolio HHI & Exit Liquidity Risk** — powered **100% by live data** from **CoinGecko Analyst API**, **Solana Mainnet RPC**, **Jupiter Swap v1**, and **Solana Actions/Blinks v2**.

Powered by [CoinGecko API](https://www.coingecko.com/en/api).

---

## Core Modules

1. **Tab 1 — Survivorship-Bias-Free DEX Backtester (`src/lib/backtest.ts`)**
   - Backtests `EMA (9/21) Momentum Breakout`, `Rolling Z-Score Mean Reversion`, and `Volume-Regime Filter` on live CoinGecko pool OHLCV (`1h × 168 bars` or `15m × 96 bars`).
   - Shows **Gross PnL** side-by-side with exact **Swap Fee Drag** and **Dynamic Liquidity Slippage Drag** (`size / poolReserveUsd`), **Max Drawdown**, **Annualized Sharpe & Sortino Ratios**, **Profit Factor**, dual-panel **Equity + Underwater Drawdown SVG Chart**, and **CSV / JSON Decision Log Export**.
   - **Survivorship-Bias-Free Basket Mode (6 Live Pools):** Evaluates the exact same quantitative rule across a live basket of Blue-Chips + `/trending_pools` + `/new_pools` (including distressed / `>40%` drawdown / thin-TVL pools), directly plotting **Survivor-Only Illusion** vs. **Unbiased All-Pool Net Equity** and exposing the **Survivorship Bias Gap (%)**.

2. **Tab 2 — Concentrated LP Risk & Impermanent Loss Lab (`src/lib/lp-math.ts`)**
   - Computes **Annualized Realized Volatility** from 168-hour live CoinGecko OHLCV returns.
   - Numerically integrates **Exact Constant-Product IL** (`2√r/(1+r) − 1`, unit-tested `-5.7191%` at `2.0x`) and **Concentrated CLMM IL** over custom `[Pa, Pb]` bounds across Raydium, Orca, Meteora, and PumpSwap pools.
   - Flags anomalous reserve-to-volume spoof pools (`> $100M` reserve with `< 1%` daily turnover or homoglyph tickers) so LPs never chase fake TVL.

3. **Tab 3 — Execution Slippage Auditor, 300-Trade Flow & RWA Board (`src/lib/execution.ts`)**
   - Benchmarks live **Jupiter v1** swap quotes across `$100`, `$1,000`, `$5,000`, and `$25,000` notional tiers against CoinGecko reference spot prices to compute hidden slippage (`bps` and `USD`) and recommend **Optimal TWAP Child Split Counts**.
   - Analyzes up to **300 live pool trades** for Order Flow Imbalance (OFI), Buy vs. Sell VWAP Spread, Median/P95 print sizes, Whale flow share (`>= $5K`), and CoinGecko anomalous print flags.
   - Tracks **Tokenized Stocks & RWAs** (`/coins/markets?category=tokenized-stock`) cross-checked with Solana onchain DEX prices (`xStocks`) to surface onchain premium/discount in `bps`.

4. **Tab 4 — Solana Wallet Risk Scanner & Slippage-Audited Blinks (`src/lib/wallet-risk.ts`)**
   - Queries **Solana Mainnet RPC** (`getBalance`, `getTokenAccountsByOwner` across both SPL Token & Token-2022, and `getAccountInfo` mint/freeze authorities) for any wallet (with 4 instant 1-click preset wallets).
   - Batch-prices holdings via CoinGecko `/simple/token_price` to compute the **HHI Concentration Index (`0–10,000`)**, asset bucket allocation (`SOL/LST`, `Stables`, `RWA`, `Long-Tail`), and **Exit Liquidity Impact (`positionUsd / poolReserveUsd`)**.
   - Exposes **Solana Actions / Blinks v2.1.3** (`/actions.json` + `/api/actions/quote/[mint]`) returning live CoinGecko spot + Jupiter `$1K` slippage audits and executable Jupiter swap transactions.

---

## Screenshots

### 1. Survivorship-Bias-Free DEX Backtester (6-Pool Basket & Equity/Underwater Chart)
![TailQuant Survivorship-Bias-Free DEX Backtester](docs/screenshots/tab1-backtester-basket.png)

### 2. Concentrated LP Risk Lab (Realized Volatility & CPMM vs. CLMM IL Curve)
![TailQuant Concentrated LP Risk Lab](docs/screenshots/tab2-lp-risk-lab.png)

### 3. Execution Slippage Auditor & 300-Trade Microstructure Flow
![TailQuant Execution Slippage Auditor](docs/screenshots/tab3-execution-rwa.png)

### 3b. Tokenized Stocks & RWA Liquidity Monitor (Cross-Checked on Solana)
![TailQuant Tokenized Stocks & RWA Board](docs/screenshots/tab3b-rwa-board.png)

### 4. Solana Wallet Risk Scanner (HHI & Cash Settlement) & Live Blink v2.1.3
![TailQuant Wallet Risk & Blink](docs/screenshots/tab4-wallet-blink.png)

---

## How CoinGecko API is Used

All CoinGecko calls run **exclusively server-side** inside `src/lib/coingecko.ts` (`pro-api.coingecko.com/api/v3` with `x-cg-pro-api-key` header and a `45–90s` TTL cache + stale-while-error fallback). No API key is ever exposed to the browser.

| CoinGecko Endpoint | Purpose in TailQuant |
|---|---|
| `/onchain/networks/solana/trending_pools` & `/new_pools` | Live pool discovery & survivorship-bias-free multi-pool basket testing |
| `/onchain/search/pools?query=...&network=solana` | Instant search across any Solana DEX pool |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{hour\|minute}` | Real historical candles (`1h×168` / `15m×96`) for DEX backtesting & realized volatility |
| `/onchain/networks/solana/pools/{pool}/trades` | Up to 300 real prints for OFI, VWAP spread, whale flow & anomaly detection |
| `/onchain/networks/solana/tokens/{mint}/pools` | Cross-DEX pool comparison (Raydium, Orca, Meteora, PumpSwap) for LP planning |
| `/onchain/simple/networks/solana/token_price/{mints}` | Batch portfolio valuation, Jupiter slippage spot reference & RWA Solana cross-check |
| `/onchain/networks/solana/tokens/multi/{mints}` | Onchain token metadata and reserve liquidity for exit-impact scoring |
| `/coins/markets?category=tokenized-stock` | Tokenized equities & RWA monitor |

Market data attribution: **Powered by CoinGecko API** (`https://www.coingecko.com/en/api`).

---

## How Solana is Used

- **Solana Mainnet JSON-RPC (`src/lib/solana.ts`):** Direct live calls to `getBalance`, `getTokenAccountsByOwner` (covering both Classic SPL `Tokenkeg...` and `Token-2022` `TokenzQd...` mints), and `getAccountInfo` (`jsonParsed`) to inspect live `mintAuthority` and `freezeAuthority` flags.
- **Jupiter Swap API v1 (`src/lib/jupiter.ts`):** Live multi-tier quote routing across `$100 / $1K / $5K / $25K` (`lite-api.jup.ag/swap/v1/quote`) and Blink swap transaction construction (`/swap/v1/swap`).
- **Solana Actions & Blinks v2.1.3 (`src/app/actions.json/route.ts`, `src/app/api/actions/quote/[mint]/route.ts`):** Full CORS-compliant Blink metadata (`GET`) and transaction generation (`POST`) audited against CoinGecko spot reference prices.

---

## Local Setup & Running from Scratch

### Prerequisites
- Node.js `>= 20` (tested on Node `v26.2.0`)
- A CoinGecko Analyst/Pro (or Demo) API key

### 1. Install & Configure Environment
```bash
git clone https://github.com/SQKhanh/st-tailquant.git
cd st-tailquant
npm install
cp .env.example .env.local
```

Edit `.env.local` (never commit `.env.local` — it is ignored by `.gitignore`):
```env
COINGECKO_API_KEY=your_coingecko_api_key_here
COINGECKO_API_TIER=pro
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
NEXT_PUBLIC_APP_URL=http://localhost:3002
```

### 2. Verify Math Unit Tests, Linting & Build
```bash
npm test
npm run lint
npm run build
```

### 3. Start the Terminal
```bash
npm run dev
# or production mode:
npm run start
```
Open **`http://localhost:3002`** in your browser.
