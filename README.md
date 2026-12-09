# TailQuant v4.0 — Institutional Solana DEX Quant & Risk Workstation

> **Long Tail Hackathon Submission — Track: Trading & Financial Markets with CoinGecko Data**  
> **Live Production App:** https://st-tailquant.vercel.app  
> **Track Lens:** *"The numbers must be right and the risk visible. You don't need to show profits."*

**TailQuant** is a full-stack Next.js quantitative backtesting, concentrated LP risk, execution frontier, and onchain portfolio stress workstation built on **100% live CoinGecko Analyst data**, **Solana Mainnet JSON-RPC**, **Jupiter Swap v1**, and **Solana Actions / Blinks v2.1.3**. Every calculated metric explicitly separates raw CoinGecko / Jupiter / RPC observations from TailQuant's own analytical models (detailed in [`/methodology`](src/app/methodology/page.tsx)).

Data provided by **[CoinGecko API](https://www.coingecko.com/en/api)** · On-chain DEX data by GeckoTerminal.

---

## Core Analytical Modules (v4.0)

1. **Tab 1 — Dead & Delisted Cohort Backtester (`src/lib/backtest.ts`)**
   - Tests quantitative strategies (`EMA 9/21 Breakout`, `Z-Score Reversion`, `Volume Regime Filter`) on `24h` (`15m`), `7d` (`1h`), and `90d` (`1d`) live CoinGecko OHLCV, exposing **Gross PnL vs. Fee + Dynamic Slippage Drag vs. Realized Net PnL**, **`95% VaR`**, **`99% CVaR`**, and **`1x/2x/3x` Illiquidity Stress**.
   - **True Dead & Delisted Cohort (`Unbiased Cohort: Live + Dead`):** Pulls real delisted Solana tokens from CoinGecko `/coins/list?status=inactive&include_platform=true` and `include_inactive_source=true` historical token OHLCV alongside surviving blue-chips to plot **Survivor-Only Illusion** directly against **Unbiased Cohort Net Equity**.
   - One-click **CSV Trade Log** and **JSON Decision Log** export + cross-module jumps.

2. **Tab 2 — Concentrated LP Risk Lab & Price-Shock Simulator (`src/lib/lp-math.ts`)**
   - Derives realized volatility from 168h CoinGecko OHLCV and inspects Top-10 Whale supply concentration (`/top_holders`).
   - Instant `0ms` interactive `-60% .. +120%` **Spot Price-Shock Simulator** comparing **50/50 HODL** vs. **Full-Range CPMM** vs. **Concentrated CLMM `[Pa, Pb]`** using exact closed-form Constant-Product & Concentrated-Range formulas.
   - Evaluates Raydium, Orca, Meteora, and PumpSwap pools with **Actual vs. Breakeven Daily Turnover Hurdle** and spoof-reserve detection.

3. **Tab 3 — Per-Step Jupiter Execution Lab, Almgren-Chriss Drift Cone, Perp Basis & Solana RWAs (`src/lib/execution.ts`)**
   - Isolates **Cross-Venue Basis** (`Jupiter $100` vs. CoinGecko Spot) from **Size-Induced Market Impact** relative to Jupiter's concurrent `$100` baseline.
   - Queries **real live Jupiter quotes for every Exit Ladder step** (`1×`, `4×`, `10×`, `25×` + custom USD order size), computes **Volume-Paced Schedule Durations** (`5% / 10% / 20%` DEX volume cap), plots **Almgren-Chriss 90% Price-Drift Risk Cones**, and runs rolling **Historical Hourly Replay Win-Rates** across up to 720 CoinGecko hourly candles.
   - Tracks global **Perp Funding / OI / Basis Divergence** (`/derivatives`), **Live Pool Microstructure Flow** (`/trades`), and **7 Live Solana RWA / xStocks DEX Spreads** (`NVDAx`, `CRCLx`, `TSLAx`, `GOOGLx`, `MSTRX`, `STRCX`, `SPCXX`).

4. **Tab 4 — Solana Wallet Risk, Analyst PnL, 30d Empirical Beta & Blinks (`src/lib/wallet-risk.ts`)**
   - Reads native SOL + SPL + Token-2022 balances via **Solana Mainnet RPC** (`getBalance`, `getTokenAccountsByOwner`, batched `getMultipleAccounts`), scores **HHI Concentration**, computes **Empirical 30d OLS Beta vs. SOL** from CoinGecko daily OHLCV, measures **True Exit Value vs. Paper Marks**, and displays **CoinGecko Wallet Analyst Historical PnL** (`/onchain/wallets/{address}/pnl`).
   - Includes **Beta-Scaled Portfolio Stress Scenarios** and an **Interactive Solana Actions / Blinks v2.1.3** swap transaction dry-run builder.

---

## Screenshots

### 1. Dead & Delisted Cohort Backtester (Survivor-Only Illusion vs. Live + Dead Universe)
![TailQuant Dead Cohort Backtester](docs/screenshots/tab1-backtester-basket.png)

### 2. Concentrated LP Risk Lab & Exact CPMM/CLMM Shock Simulator
![TailQuant LP Risk Lab](docs/screenshots/tab2-lp-risk-lab.png)

### 3. Per-Step Jupiter Execution, Almgren-Chriss Drift Cone, Perps & Live Solana RWAs
![TailQuant Execution & Drift Frontier](docs/screenshots/tab3-execution-rwa.png)

### 4. Onchain Wallet PnL, 30d Empirical Beta Stress & Interactive Solana Blinks
![TailQuant Wallet Risk & Blink](docs/screenshots/tab4-wallet-blink.png)

---

## How CoinGecko API is Used

All CoinGecko Analyst calls run **strictly server-side** inside `src/lib/coingecko.ts` (`pro-api.coingecko.com/api/v3` via header `x-cg-pro-api-key`) with TTL caching and zero key exposure to client bundles. Raw CoinGecko fields are cleanly attributed and paired with TailQuant's quantitative analytics (clearly documented in `/methodology`).

| CoinGecko Analyst Endpoint | Purpose in TailQuant |
|---|---|
| `/coins/list?status=inactive&include_platform=true` | Live directory of delisted Solana coins (`3,800+` inactive tokens) eliminating survivorship bias |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/{timeframe}?include_inactive_source=true` | Historical candles for dead/delisted Solana coins even after liquidity collapse |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{day\|hour\|minute}` | `90d` daily, `720h` hourly replay, `168h` realized vol, VaR/CVaR & 30d OLS Beta |
| `/onchain/networks/solana/trending_pools`, `/new_pools`, `/search/pools` | Live Solana DEX pool discovery and arbitrary pool search |
| `/onchain/networks/solana/pools/{pool}/trades` & `/tokens/{mint}/top_holders` | Live pool microstructure OFI/VWAP spread and Top-10 whale supply control |
| `/onchain/simple/networks/solana/token_price/{mints}` & `/tokens/multi/{mints}` | Real-time Solana portfolio pricing, reference spot & token metadata |
| `/onchain/wallets/{address}/pnl?networks=solana` | Historical wallet realized & unrealized PnL + token-level trade attribution |
| `/derivatives` & `/coins/markets?category=tokenized-stock` | Global perp funding/basis divergence and tokenized equity / xStocks monitoring |

---

## How Solana is Used

- **Solana Mainnet JSON-RPC (`src/lib/solana.ts`):** Direct `getBalance`, `getTokenAccountsByOwner` (classic SPL + Token-2022), and batched `getMultipleAccounts` (`jsonParsed`) to inspect live wallet holdings and active mint/freeze authorities.
- **Jupiter Swap API v1 (`src/lib/jupiter.ts`):** Parallel per-step execution quoting across every Exit Ladder clip size (`1×`, `4×`, `10×`, `25×` + `$100` concurrent baseline + custom order size) and unsigned transaction generation.
- **Solana Actions & Blinks v2.1.3 (`src/app/actions.json/route.ts`, `src/app/api/actions/quote/[mint]/route.ts`):** Dialect/Blink-compatible `GET` action cards and `POST` swap transaction construction benchmarked against CoinGecko reference spot.

---

## Local Setup & Reproducibility

### Prerequisites
- Node.js `>= 20` (tested cleanly on Node `v26.2.0`)
- CoinGecko Analyst/Pro API key (or Demo tier key with `COINGECKO_API_TIER=demo`)

### 1. Install & Configure Environment
```bash
git clone https://github.com/SQKhanh/st-tailquant.git
cd st-tailquant
npm install
cp .env.example .env.local
```

Configure `.env.local` (gitignored by `.gitignore` — see [`.env.example`](.env.example)):
```env
COINGECKO_API_KEY=your_coingecko_api_key_here
COINGECKO_API_TIER=pro
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
NEXT_PUBLIC_APP_URL=http://localhost:3002
```

### 2. Verify Math Tests, Lint & Build
```bash
npm test
npm run lint
npm run build
```

### 3. Start Workstation
```bash
npm run start
```
Open **`http://localhost:3002`**.
