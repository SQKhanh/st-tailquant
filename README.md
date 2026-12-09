# TailQuant — Institutional Solana DEX Quant & Risk Workstation

> **Long Tail Hackathon Submission · Track: Trading & Financial Markets with CoinGecko Data**  
> **Track Lens:** *"The numbers must be right and the risk visible. You don't need to show profits."*

- **Live Production App:** [https://st-tailquant.vercel.app](https://st-tailquant.vercel.app)
- **60-Second Executive Risk Memo:** [https://st-tailquant.vercel.app/brief](https://st-tailquant.vercel.app/brief)
- **Verification Ledger & Formulas:** [https://st-tailquant.vercel.app/methodology](https://st-tailquant.vercel.app/methodology)
- **Public Repository:** [https://github.com/SQKhanh/st-tailquant](https://github.com/SQKhanh/st-tailquant)
- **Demo Video (<= 3 min):** *Recording / uploading prior to Superteam Earn submission*

**TailQuant** is an institutional quantitative backtesting, concentrated LP diffusion risk, execution frontier, and onchain portfolio stress workstation built on **100% live CoinGecko Analyst data**, **Solana Mainnet JSON-RPC**, **Jupiter Swap v1**, and **Solana Actions / Blinks v2.1.3**.

---

## CoinGecko Attribution & Model Independence Notice

**Data provided by [CoinGecko API](https://www.coingecko.com/en/api)** · On-chain DEX pool data by GeckoTerminal.

TailQuant strictly distinguishes **raw CoinGecko API market feeds** (historical OHLCV, inactive coin directories, trade prints, holder distributions, wallet balances/PnL, derivatives tickers, tokenized equity spot) from **TailQuant's own quantitative analytical models** (`EMA/Z-Score/Volume` execution backtests, `95% VaR / 99% CVaR`, lognormal CLMM out-of-range breach probabilities & rebalance drag, Almgren-Chriss execution drift cones, empirical `30d OLS β` covariance regressions, and portfolio `HHI`). Every model equation and assumption is published openly in [`/methodology`](src/app/methodology/page.tsx) and unit-tested in [`src/lib/quant.test.ts`](src/lib/quant.test.ts).

---

## Core Risk Desk Modules (`v6.0`)

1. **Tab 1 — Dead & Custom-Injected Cohort Backtester (`src/lib/backtest.ts`, `src/lib/export-utils.ts`)**
   - Evaluates systematic trading rules (`EMA 9/21 Breakout`, `Z-Score Reversion`, `Volume Regime Filter`) on real `24h`, `7d`, and `90d` CoinGecko OHLCV, showing **Gross PnL vs. Fee + Dynamic Slippage Drag vs. Realized Net PnL**, **`95% VaR`**, **`99% CVaR`**, **`1x/2x/3x` Illiquidity Stress**, and structured **Cohort CSV / Decision Log JSON** exports.
   - **Unbiased Cohort (`Live + Dead + Paste-Any-Pool Injection`, default `90d`):** Queries live delisted Solana coins from CoinGecko `/coins/list?status=inactive&include_platform=true` and `include_inactive_source=true` historical candles alongside surviving blue-chips, AND lets users **paste ANY Solana pool address or search via CoinGecko `/search/pools` to inject custom live pools directly into the cohort (`?customPools=...`)** — exposing both Strategy Survivorship Bias Gap and Asset Buy-and-Hold Gap (`DEAD_DELISTED` vs. `DRAWDOWN_COLLAPSED` vs. `SURVIVOR`).

2. **Tab 2 — Concentrated LP Risk Lab (`src/lib/lp-math.ts`)**
   - Estimates annualized realized volatility from `168h` CoinGecko OHLCV and inspects Top-10 Whale concentration (`/top_holders`).
   - Models lognormal **Out-of-Range Breach Probability**, **Rebalance & Priority-Fee Drag**, and an instant `0ms` Spot Price-Shock Simulator that strictly halts fee accrual (`$0` instant fee credit) on breach and flags **100% Toxic Base-Asset Conversion** below `Pa`.

3. **Tab 3 — Multi-Asset Execution Depth Matrix, Almgren-Chriss Frontier & US Session RWA Board (`src/lib/execution.ts`, `src/lib/execution-matrix.ts`, `src/lib/rwa-session.ts`)**
   - **Multi-Asset Execution Depth Matrix (`/api/execution/matrix`):** Side-by-side live liquidity benchmark across **SOL, WIF, BONK, JUP & NVDAx** at `$10K`, `$25K`, and `$100K` order sizes — ranking 1-Clip Impact (`bps` & `$`), Optimal TWAP Clips & Savings, `1h` Realized Vol, `90%` Almgren-Chriss Drift, and Cross-Venue Basis with 1-click curve drilling.
   - Queries **real Jupiter Swap v1 routes at every Exit Ladder step** (`1×`, `4×`, `10×`, `25×` + custom order size), runs rolling **Historical Hourly Replay** over up to `720h` CoinGecko OHLCV, and monitors **7 live Solana xStocks** annotated with real-time **NYSE/Nasdaq Market Session** status.

4. **Tab 4 — Audited Wallet Integrity, Anti-Spoof Quarantine, Analyst PnL & Non-Custodial Blinks (`src/lib/solana.ts`, `src/lib/wallet-risk.ts`)**
   - Fuses Solana Mainnet RPC (`getBalance`, SPL, Token-2022, batched `getMultipleAccounts`) with CoinGecko `/onchain/wallets/{address}/balances`, prioritizing `SOL_MINT`, stablecoins, and top USD holdings ahead of batch slicing (`prioritizeWalletMintsForPricing`), while **Anti-Spoof Quarantine** automatically isolates `>= $5,000` phantom airdrop marks lacking active `/onchain/simple/token_price` liquidity (`< $100` 24h DEX vol).
   - Computes **HHI Concentration**, **Empirical 30d OLS Beta vs. SOL**, **True Net Exit Value vs. Paper Marks**, **CoinGecko Wallet Analyst Historical PnL**, and non-custodial (`0 bps` platform fee) **Solana Actions / Blinks v2.1.3** swap transactions.

5. **Executive Risk Memo Export & Dynamic OpenGraph Previews (`/brief`, `/opengraph-image`, `/brief/opengraph-image`)**
   - One-click institutional reporting toolbar on `/brief`: **Copy Markdown Risk Memo**, **Export CSV**, and **Print / Save PDF** (`@media print` print layout), paired with dynamic `1200×630` OpenGraph card rendering (`ImageResponse`).

---

## Screenshots

### 1. Dead & Custom-Injected Cohort Backtester (Survivor Illusion vs. Live + Dead Universe)
![TailQuant Dead Cohort Backtester](docs/screenshots/tab1-backtester-basket.png)

### 2. Concentrated LP Risk Lab: Breach Probabilities, Toxic Alert & Shock Reality
![TailQuant LP Risk Lab](docs/screenshots/tab2-lp-risk-lab.png)

### 3. Per-Step Jupiter Frontier & Multi-Asset Execution Depth Matrix (SOL · WIF · BONK · JUP · NVDAx)
![TailQuant Execution & Drift Frontier](docs/screenshots/tab3-execution-rwa.png)

### 4. Whale Wallet Integrity, Anti-Spoof Quarantine, Historical PnL & Blinks
![TailQuant Wallet Risk & Blink](docs/screenshots/tab4-wallet-blink.png)

---

## How CoinGecko API is Used

All CoinGecko Analyst calls run **strictly server-side** inside [`src/lib/coingecko.ts`](src/lib/coingecko.ts) (`pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`) with TTL caching, stale-while-error fallback, and zero keys leaked into client bundles.

| CoinGecko Analyst Endpoint | Purpose in TailQuant |
|---|---|
| `/coins/list?status=inactive&include_platform=true` | Live directory of `3,800+` delisted Solana coins eliminating survivorship bias |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/{tf}?include_inactive_source=true` | Historical candles for delisted/collapsed Solana coins |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{day\|hour\|minute}` | `90d` daily cohorts, `720h` hourly replay, `168h` realized vol, VaR/CVaR & `30d` Beta |
| `/simple/price?ids=solana&include_last_updated_at=true` & `/simple/token_price` | Fresh SOL spot benchmark, token valuation & Solana xStocks arbitrage basis |
| `/onchain/wallets/{address}/balances` & `/pnl?networks=solana` | Priority wallet valuation cross-check & realized/unrealized PnL attribution |
| `/onchain/networks/solana/trending_pools`, `/new_pools`, `/search/pools` | Live Solana DEX pool discovery and arbitrary pool search |
| `/onchain/networks/solana/pools/{pool}/trades` & `/tokens/{mint}/top_holders` | Live pool microstructure OFI/VWAP spread & Top-10 whale concentration |
| `/derivatives` & `/coins/markets?category=tokenized-stock` | Global perp funding/basis divergence & tokenized US equity RWAs |

---

## How Solana is Used

- **Solana Mainnet JSON-RPC ([`src/lib/solana.ts`](src/lib/solana.ts)):** Live `getBalance`, `getTokenAccountsByOwner` (classic SPL Token + Token-2022), and batched `getMultipleAccounts` (`jsonParsed` mint/freeze authority audits).
- **Jupiter Swap API v1 ([`src/lib/jupiter.ts`](src/lib/jupiter.ts)):** Parallel per-step execution quoting (`1×`, `4×`, `10×`, `25×` + `$100` concurrent baseline + custom order size) and non-custodial unsigned swap transaction generation (`0 bps` platform fee).
- **Solana Actions & Blinks v2.1.3 ([`src/app/actions.json/route.ts`](src/app/actions.json/route.ts), [`src/app/api/actions/quote/[mint]/route.ts`](src/app/api/actions/quote/[mint]/route.ts)):** CORS-compliant `GET` Blink metadata cards (`$1K Impact` + `Top Pool TVL`) and `POST` unsigned transaction construction.

---

## Local Setup & Reproducibility

### Prerequisites
- Node.js `>= 20` (tested on Node `v26.2.0`)
- CoinGecko Analyst/Pro API key (or Demo tier key with `COINGECKO_API_TIER=demo`)

### 1. Install & Configure Environment
```bash
git clone https://github.com/SQKhanh/st-tailquant.git
cd st-tailquant
npm install
cp .env.example .env.local
```

Configure `.env.local` (gitignored — see [`.env.example`](.env.example)):
```env
COINGECKO_API_KEY=your_coingecko_api_key_here
COINGECKO_API_TIER=pro
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
NEXT_PUBLIC_APP_URL=https://st-tailquant.vercel.app
```

### 2. Verify Math/Security Tests (27 Vitest Specs), Lint & Build
```bash
npm test
npm run lint
npm run build
```

### 3. Run Locally
```bash
npm run start
```
Open TailQuant on **`http://localhost:3002`** (`/`, `/brief`, `/methodology`).
