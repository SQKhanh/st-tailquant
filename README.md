# TailQuant v5.0 — Institutional Solana DEX Quant & Risk Workstation

> **Long Tail Hackathon Submission — Track: Trading & Financial Markets with CoinGecko Data**  
> **Track Lens:** *"The numbers must be right and the risk visible. You don't need to show profits."*

**TailQuant** is an institutional-grade quantitative backtesting, concentrated LP risk, execution frontier, and onchain portfolio stress workstation built on **100% live CoinGecko Analyst data**, **Solana Mainnet JSON-RPC**, **Jupiter Swap v1**, and **Solana Actions / Blinks v2.1.3**. Raw CoinGecko / Jupiter / RPC inputs are strictly separated from TailQuant's own verified risk models (audited in [`/methodology`](src/app/methodology/page.tsx) and summarized in [`/brief`](src/app/brief/page.tsx)).

Data provided by **[CoinGecko API](https://www.coingecko.com/en/api)** · On-chain DEX data by GeckoTerminal.

---

## Core Analytical Modules (v5.0)

1. **Tab 1 — Dead & Delisted Cohort Backtester (`src/lib/backtest.ts`)**
   - Tests quantitative rules (`EMA 9/21 Breakout`, `Z-Score Reversion`, `Volume Regime Filter`) across `24h`, `7d`, and `90d` CoinGecko OHLCV, exposing **Gross PnL vs. Fee + Dynamic Slippage Drag vs. Realized Net PnL**, **`95% VaR`**, **`99% CVaR`**, and **`1x/2x/3x` Illiquidity Stress**.
   - **Unbiased Cohort (`Live + Dead`, default `90d`):** Combines live surviving blue-chips with real delisted Solana coins from CoinGecko `/coins/list?status=inactive&include_platform=true` and `include_inactive_source=true` historical OHLCV — exposing **both Strategy Net Return Gap and Asset Buy-and-Hold Gap** with strict economic classification (`DEAD_DELISTED` vs. `DRAWDOWN_COLLAPSED` vs. `SURVIVOR`).

2. **Tab 2 — Concentrated LP Risk Lab (`src/lib/lp-math.ts`)**
   - Models realized 168h volatility, Top-10 Whale concentration (`/top_holders`), lognormal **Out-of-Range Breach Probability**, **Rebalance & Priority-Fee Drag**, and an instant `0ms` Spot Price-Shock Simulator flagging **100% Toxic Asset Conversion** below `Pa`.

3. **Tab 3 — Per-Step Jupiter Execution, Almgren-Chriss Frontier & US Session RWA Board (`src/lib/execution.ts`, `src/lib/rwa-session.ts`)**
   - Isolates **Cross-Venue Basis** (against fresh CoinGecko `/simple/price` & aggregated DEX spot with live `Updated Xs ago` age telemetry) from **Size-Induced Market Impact** relative to concurrent `$100` Jupiter quotes.
   - Audits **live Jupiter v1 routes at every Exit Ladder step** (`1×`, `4×`, `10×`, `25×`), computes **Volume-Paced Schedule Durations** (`5% / 10% / 20%` DEX volume), renders the zero-overlap **Almgren-Chriss 90% Drift Cone**, runs rolling **Historical Hourly Replay** over up to 720 CoinGecko hourly candles, and tracks **7 live Solana xStocks** annotated with real-time **NYSE/Nasdaq Market Session** status (`Open`, `Pre/After-Hours`, `Weekend Closed — Snap-Back Risk`).

4. **Tab 4 — Audited Wallet Integrity, Analyst PnL, 30d Empirical Beta & Non-Custodial Blinks (`src/lib/solana.ts`, `src/lib/wallet-risk.ts`)**
   - Prioritizes native/wrapped `SOL`, stables, LSTs, and CoinGecko `/onchain/wallets/{addr}/balances` **before** batch slicing — ensuring zero dropped SOL or major holdings on 250+ SPL wallets.
   - Scores **HHI Concentration**, computes **Empirical 30d OLS Beta vs. SOL**, measures **True Net Exit Value vs. Paper Marks**, surfaces **CoinGecko Wallet Analyst PnL** (`/onchain/wallets/{addr}/pnl`), and constructs **non-custodial (0 bps fee) Solana Blinks v2.1.3** swap transactions benchmarked against Top-Pool TVL.

5. **60-Second Executive Risk Memo (`/brief`) & Security Defense-in-Depth (`src/lib/security.ts`, `next.config.ts`)**
   - Live 4-proof institutional memo (`/brief`), HTTP security headers (`X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` preserving `/actions.json` CORS), strict base58 parameter validation, API rate limiting, and error-message credential scrubbing.

---

## Screenshots

### 1. Dead & Delisted Cohort Backtester (Survivor-Only Illusion vs. Live + Dead Universe)
![TailQuant Dead Cohort Backtester](docs/screenshots/tab1-backtester-basket.png)

### 2. Concentrated LP Risk Lab: Breach Probabilities, Toxic Alert & IL Curve
![TailQuant LP Risk Lab](docs/screenshots/tab2-lp-risk-lab.png)

### 3. Per-Step Jupiter Execution, Almgren-Chriss Drift Cone & 24/7 Solana RWAs
![TailQuant Execution & Drift Frontier](docs/screenshots/tab3-execution-rwa.png)

### 4. Whale Wallet Integrity, Historical PnL, 30d Empirical Beta & Blinks
![TailQuant Wallet Risk & Blink](docs/screenshots/tab4-wallet-blink.png)

---

## How CoinGecko API is Used

All CoinGecko Analyst calls execute **strictly server-side** in `src/lib/coingecko.ts` (`pro-api.coingecko.com/api/v3` via header `x-cg-pro-api-key`) with TTL caching, stale-while-error safety, and zero client key exposure.

| CoinGecko Analyst Endpoint | Purpose in TailQuant |
|---|---|
| `/coins/list?status=inactive&include_platform=true` | Tracks `3,800+` delisted Solana coins to eliminate survivorship bias |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/{tf}?include_inactive_source=true` | Historical candles for delisted/collapsed Solana coins |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{day\|hour\|minute}` | `90d` daily, `720h` hourly replay, `168h` realized vol, VaR/CVaR & 30d Beta |
| `/simple/price?ids=solana&include_last_updated_at=true` & `/simple/token_price` | Fresh SOL reference spot, valuation & cross-venue RWA basis |
| `/onchain/wallets/{address}/balances` & `/pnl?networks=solana` | Whale wallet balance cross-check & realized/unrealized PnL attribution |
| `/onchain/networks/solana/trending_pools`, `/new_pools`, `/search/pools` | Live Solana DEX discovery and search |
| `/onchain/networks/solana/pools/{pool}/trades` & `/tokens/{mint}/top_holders` | Live pool microstructure OFI/VWAP spread & Top-10 whale share |
| `/derivatives` & `/coins/markets?category=tokenized-stock` | Global perp funding/basis divergence & tokenized US equity RWAs |

---

## How Solana is Used

- **Solana Mainnet JSON-RPC (`src/lib/solana.ts`):** `getBalance`, `getTokenAccountsByOwner` (SPL Token + Token-2022), and batched `getMultipleAccounts` (`jsonParsed` mint/freeze authority audits).
- **Jupiter Swap API v1 (`src/lib/jupiter.ts`):** Parallel per-step execution quoting (`1×`, `4×`, `10×`, `25×` + `$100` concurrent baseline + custom order size) and non-custodial transaction generation (`0 bps` platform fee).
- **Solana Actions & Blinks v2.1.3 (`src/app/actions.json/route.ts`, `src/app/api/actions/quote/[mint]/route.ts`):** CORS-compliant `GET` metadata cards (`$1K Size Impact` + `Top Pool TVL`) and `POST` unsigned swap transactions.

---

## Local Setup & Reproducibility

### Prerequisites
- Node.js `>= 20` (verified on Node `v26.2.0`)
- CoinGecko Analyst/Pro API key (or Demo tier key with `COINGECKO_API_TIER=demo`)

### 1. Install & Configure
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
NEXT_PUBLIC_APP_URL=http://localhost:3002
```

### 2. Verify Math/Security Tests, Lint & Build
```bash
npm test
npm run lint
npm run build
```

### 3. Start Workstation
```bash
npm run start
```
Open **`http://localhost:3002`** (Interactive Terminal), **`http://localhost:3002/brief`** (60-Second Executive Risk Memo), and **`http://localhost:3002/methodology`** (Formulas & Audit Proof).
