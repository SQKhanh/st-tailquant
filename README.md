# TailQuant v3.0 — Institutional Solana DEX Quant & Risk Workstation

> **Long Tail Hackathon Submission — Track: Trading & Financial Markets with CoinGecko Data**  
> **Track Lens:** *"Are the numbers right, and is the risk handled?"*

**TailQuant** is a full-stack Next.js quantitative research, stress-testing, and execution workstation for Solana traders, liquidity providers, and onchain treasuries. Rather than showing cherry-picked backtests or opaque APRs, TailQuant surfaces **Gross vs. Cost-Adjusted Net PnL**, **95% VaR / 99% CVaR**, **1x/2x/3x Illiquidity Stress**, **Survivorship Bias across Live Long-Tail Pools**, **Exact CPMM/CLMM Impermanent Loss & Shock Simulation**, **Perpetual Funding vs. Solana DEX Spot-Basis Divergence**, **Live Jupiter Slippage Curves**, and **Onchain Portfolio HHI & Macro Stress Tests** — powered **100% by live data** from **CoinGecko Analyst API**, **Solana Mainnet RPC**, **Jupiter Swap v1**, and **Solana Actions/Blinks v2.1.3**.

Data powered by [CoinGecko API](https://www.coingecko.com/en/api) · On-chain DEX data by GeckoTerminal.

---

## v2.0 Flagship Workstation Modules

1. **Tab 1 — DEX Backtester & Strategy Stress Lab (`src/lib/backtest.ts`)**
   - Multi-horizon live CoinGecko OHLCV (`15m × 96 = 24h`, `1h × 168 = 7d`, and **`1d × 90 = 90d Multi-Month`**), including tokenized equity **`NVDAx / USDC`** alongside blue-chips and long-tail pools.
   - Synchronized **Spot Price + Trade Entry/Exit Signal SVG Chart** paired with **Equity & Underwater Drawdown Chart**.
   - **All-3-Strategy Side-by-Side Matrix** (`EMA 9/21 Breakout`, `Z-Score Reversion`, `Volume Regime Filter`) ranked under identical fee/slippage friction with **`95% Historical VaR`**, **`99% CVaR (Expected Shortfall)`**, **Sharpe/Sortino**, and **`1x / 2x / 3x` Illiquidity Stress Multiplier**.
   - **Survivorship-Bias-Free Basket Mode (6 Live Pools):** Tests Blue-Chips + `/trending_pools` + `/megafilter` micro-cap long-tail pools simultaneously (enforcing a realistic `10%` pool-reserve order cap), plotting **Survivor-Only Illusion** vs. **Unbiased All-Pool Net Equity** with dynamic copy.
   - One-click **CSV Trade Log** and **JSON Decision Log** export + cross-tab jump into LP Risk Lab & Execution Auditor.

2. **Tab 2 — Concentrated LP Risk Lab & Shock Simulator (`src/lib/lp-math.ts`)**
   - Computes **Annualized Realized Volatility** from 168h CoinGecko OHLCV + **Top-10 Whale Concentration** (`/top_holders`).
   - **Interactive Spot Price-Shock Simulator (`-60% .. +120%` slider):** Real-time USD comparison of **50/50 HODL** vs. **Full-Range CPMM** vs. **Concentrated CLMM `[Pa, Pb]`** with live `IN RANGE / OUT OF RANGE` detection.
   - Evaluates Raydium, Orca, Meteora, and PumpSwap pools with **Actual vs. Breakeven Daily Turnover Hurdle (`Clears IL` vs. `IL > Fees`)** and flags reserve/volume spoof pools.

3. **Tab 3 — Execution Auditor, Exit Ladder, Perp Funding/Basis & RWA Arbitrage (`src/lib/execution.ts`, `src/lib/derivatives.ts`)**
   - Strictly separates **Cross-Venue Basis** (`Jupiter $100` vs. CoinGecko Spot) from **Size-Induced Market Impact** (incremental degradation relative to concurrent `$100` Jupiter baseline).
   - Audits live **Jupiter v1** quotes across `$100 / $1K / $5K / $25K` plus **any custom USD order size** with a unified **Optimal TWAP & Stairwell Exit Ladder Simulator** (`1 / 5 / 10 / 25` clips sharing the exact same interpolator).
   - **Perpetual Funding, Open Interest & Solana DEX Basis Monitor (`/derivatives`):** Benchmarks global perpetual venues (Binance, OKX, Bybit, Gate, Hyperliquid `XYZ:NVDA-USD`, etc.) against onchain Solana DEX spot.
   - Analyzes **300 live pool prints** and monitors **Tokenized Stocks & RWAs** across **7+ live Solana xStocks** (`NVDAx`, `CRCLx`, `TSLAx`, `GOOGLx`, `MSTRX`, `STRCX`, `SPCXX`).

4. **Tab 4 — Solana Wallet Risk, 30d Empirical Beta Stress & Interactive Blinks (`src/lib/wallet-risk.ts`)**
   - Reads native SOL + SPL + Token-2022 balances via **Solana Mainnet RPC**, prices holdings via CoinGecko `/simple/token_price`, scores **HHI Concentration (`0–10,000`)**, measures **Empirical 30-Day OLS Beta vs SOL** ($\text{Cov}(r_i, r_{\text{SOL}})/\text{Var}(r_{\text{SOL}})$) from daily CoinGecko OHLCV, labels quote stablecoins as `CASH (1:1)` (`SETTLEMENT`), and checks mint/freeze authorities.
   - **Beta-Scaled Portfolio Stress Matrix:** Simulates `SOL -30%`, `SOL -25% + 2x Liquidity Freeze`, and `SOL -50%` shocks scaled by each holding's empirical 30d Beta.
   - **Dedicated `/methodology` Page, Interactive `Quick Tour` & `@floating-ui/react` Tooltips:** Formula + plain-English tooltips on every metric and a 4-step spotlight walkthrough.
   - **Interactive Solana Actions / Blinks v2.1.3 Simulator:** Preview live `GET` Action card and run **`Dry-Run POST Swap Tx`** to construct real Jupiter swap transactions audited against CoinGecko spot.

---

## Screenshots

### 1. DEX Backtester: Price Signals, Equity/Underwater Chart & 3-Strategy Benchmark (`90d` / `7d`)
![TailQuant Backtester Single](docs/screenshots/tab1-backtester-single.png)

### 2. Survivorship-Bias-Free 6-Pool Basket & Unbiased Net Equity
![TailQuant Survivorship-Bias-Free Basket](docs/screenshots/tab1-backtester-basket.png)

### 3. Concentrated LP Risk Lab: Price-Shock Simulator, IL Curve & Whale Concentration
![TailQuant Concentrated LP Risk Lab](docs/screenshots/tab2-lp-risk-lab.png)

### 4. Execution Slippage Auditor, Perp Funding/Basis Monitor & Tokenized Stocks / RWA
![TailQuant Execution & Perps](docs/screenshots/tab3-execution-rwa.png)

![TailQuant Tokenized Stocks & RWA Board](docs/screenshots/tab3b-rwa-board.png)

### 5. Solana Wallet Risk, Macro Stress Scenarios & Interactive Blink Tx Builder
![TailQuant Wallet Risk & Blink](docs/screenshots/tab4-wallet-blink.png)

---

## How CoinGecko API is Used

All CoinGecko requests execute **strictly server-side** in `src/lib/coingecko.ts` (`pro-api.coingecko.com/api/v3` with `x-cg-pro-api-key` and `45–90s` TTL cache + stale-while-error fallback). Zero keys are exposed to the client bundle.

| CoinGecko Endpoint | Purpose in TailQuant |
|---|---|
| `/onchain/networks/solana/pools/{pool}/ohlcv/{day\|hour\|minute}` | `90d` daily, `7d` hourly & `24h` 15m candles for backtesting, VaR/CVaR & realized vol |
| `/onchain/networks/solana/trending_pools`, `/new_pools`, `/pools/megafilter` | Live discovery & survivorship-bias-free 6-pool basket testing |
| `/onchain/search/pools?query=...&network=solana` | Instant search across any Solana DEX pool |
| `/onchain/networks/solana/pools/{pool}/trades` | Up to 300 live prints for OFI, VWAP spread & whale flow |
| `/onchain/networks/solana/tokens/{mint}/pools` & `/top_holders` | Cross-DEX LP fee/IL comparison & top-10 whale supply control |
| `/onchain/simple/networks/solana/token_price/{mints}` & `/tokens/multi/{mints}` | Portfolio valuation, Jupiter spot benchmark & RWA Solana cross-check |
| `/derivatives` | Global perp funding rates, OI & spot-vs-perp basis divergence |
| `/coins/markets?category=tokenized-stock` | Tokenized equities & RWA monitor |

Attribution: **Data powered by CoinGecko API** (`https://www.coingecko.com/en/api`).

---

## How Solana is Used

- **Solana Mainnet JSON-RPC (`src/lib/solana.ts`):** Live `getBalance`, `getTokenAccountsByOwner` (SPL Token + Token-2022), and `getAccountInfo` (`jsonParsed` mint/freeze authorities).
- **Jupiter Swap API v1 (`src/lib/jupiter.ts`):** Multi-tier & custom order-size quote routing (`lite-api.jup.ag/swap/v1/quote`) and Blink swap transaction construction (`/swap/v1/swap`).
- **Solana Actions & Blinks v2.1.3 (`src/app/actions.json/route.ts`, `src/app/api/actions/quote/[mint]/route.ts`):** CORS-compliant Blink action metadata (`GET`) and live slippage-audited swap transaction generation (`POST`).

---

## Local Setup & Running from Scratch

### Prerequisites
- Node.js `>= 20` (tested on Node `v26.2.0`)
- CoinGecko Analyst/Pro (or Demo) API key

### 1. Install & Configure
```bash
git clone https://github.com/SQKhanh/st-tailquant.git
cd st-tailquant
npm install
cp .env.example .env.local
```

Set `.env.local` (never committed — ignored by `.gitignore`):
```env
COINGECKO_API_KEY=your_coingecko_api_key_here
COINGECKO_API_TIER=pro
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
NEXT_PUBLIC_APP_URL=http://localhost:3002
```

### 2. Run Math Tests, Lint & Build
```bash
npm test
npm run lint
npm run build
```

### 3. Start Locally
```bash
npm run dev
# or production:
npm run start
```
Open **`http://localhost:3002`**.
