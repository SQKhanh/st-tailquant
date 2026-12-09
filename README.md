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

TailQuant strictly distinguishes **raw CoinGecko API market feeds** (historical OHLCV, inactive coin directories, trade prints, holder distributions, wallet balances/PnL, derivatives tickers, tokenized equity spot) from **TailQuant's own quantitative analytical models** (`EMA/Z-Score/Volume` execution backtests, `60/40 Walk-Forward IS/OOS` & `3×3 Sensitivity`, `95% VaR / 99% CVaR`, Continuous 1st-Passage Breach Probabilities & `Milionis LVR` bleed, Almgren-Chriss execution drift cones, empirical `30d OLS β` regressions, executable RWA net arb spread, and portfolio `HHI`). Every model equation and assumption is published openly in [`/methodology`](src/app/methodology/page.tsx) and mechanically verified via `npm run check:arch` (**39 Vitest specs across 4 test files** + Dependency Cruiser + ESLint `max-lines <= 300`).

---

## Core Risk Desk Modules (`v7.0` Clean Modular Architecture)

1. **Tab 1 — Dead & Custom-Injected Cohort Backtester ([`src/domain/backtest/`](src/domain/backtest/engine.ts), [`src/domain/export/serializers.ts`](src/domain/export/serializers.ts))**
   - Evaluates systematic rules (`EMA 9/21 Breakout`, `Z-Score Reversion`, `Volume Regime Filter`) with **Bar Close** or **Next-Bar Open** timing on `24h`, `7d`, and `90d` CoinGecko OHLCV, showing **Gross PnL vs. Fee + Slippage Drag vs. Realized Net PnL**, **`95% VaR`**, **`99% CVaR`**, **60/40 Walk-Forward IS/OOS Drift**, and a **3×3 Parameter Stability Neighborhood Grid**.
   - **Unbiased Cohort (`Live + Dead + Paste-Any-Pool Injection`, default `90d`):** Queries live delisted Solana coins from `/coins/list?status=inactive&include_platform=true` and `include_inactive_source=true` candles alongside surviving blue-chips, plus arbitrary custom pool injection (`?customPools=...`).

2. **Tab 2 — Concentrated LP Risk & LVR Lab ([`src/domain/lp/`](src/domain/lp/evaluator.ts))**
   - Estimates annualized realized volatility from `168h` CoinGecko OHLCV and inspects Top-10 Whale concentration (`/top_holders`).
   - Separates **Continuous First-Passage Touch Probability (Reflection Principle)** from Terminal Expiry Breach (`P_touch >= P_terminal`), isolates ongoing **LVR Arbitrage Bleed** from discrete Rebalance Drag, and halts fee accrual (`$0`) on out-of-range breach with **100% Toxic Base-Asset Conversion** warnings.

3. **Tab 3 — Multi-Asset Execution Depth Matrix, Almgren-Chriss Frontier & RWA Net Arb ([`src/domain/execution/`](src/domain/execution/matrix.ts), [`src/domain/shared/rwa-session.ts`](src/domain/shared/rwa-session.ts))**
   - **Multi-Asset Execution Depth Matrix (`/api/execution/matrix`):** Live side-by-side benchmark across **SOL, WIF, BONK, JUP & NVDAx** at custom notional tiers — ranking `1×` Impact, Optimal TWAP Splits & Savings, `1h` Realized Vol, `90%` Almgren-Chriss Drift Cone, and Fillability Tiers.
   - Queries **real Jupiter Swap v1 routes at every Exit Ladder step**, runs rolling **720h Historical Replay**, and adjusts tokenized equity premiums for **Executable Net Arb Spread (`max(0, |Gross_bps| - RoundTrip_Cost_bps)`)** alongside live NYSE/Nasdaq session detection.

4. **Tab 4 — Audited Wallet Integrity, Anti-Spoof Quarantine & Non-Custodial Blinks ([`src/domain/portfolio/`](src/domain/portfolio/risk-engine.ts), [`src/services/blink.service.ts`](src/services/blink.service.ts))**
   - Fuses Solana Mainnet RPC (`getBalance`, SPL, Token-2022, batched `getMultipleAccounts`) with CoinGecko `/onchain/wallets/{address}/balances` and `/pnl`, prioritizing core holdings ahead of batch caps while **Anti-Spoof & Unicode Homoglyph Defense** isolates Latin/Cyrillic/Greek lookalike ticks and `$0`-volume phantom airdrops.
   - Computes **HHI Concentration**, **Empirical 30d OLS Beta vs. SOL**, **True Net Exit Value**, and non-custodial (`0 bps` platform fee) **Solana Actions / Blinks v2.1.3** swap transactions.

5. **Unified Executive Brief BFF & Dynamic OpenGraph Previews ([`/brief`](src/app/brief/page.tsx), [`/api/brief`](src/app/api/brief/route.ts), `/opengraph-image`)**
   - Single server-side `/api/brief` BFF endpoint aggregates all 4 risk desks + Solana RPC slot with `Cache-Control: public, s-maxage=30, stale-while-revalidate=120`, resilient partial timeouts, and one-click **Copy MD / Export CSV / Print PDF**.

---

## Engineering Specifications & Harness Architecture

| Spec Document | Purpose |
|---|---|
| [`docs/01-PRD.md`](docs/01-PRD.md) | Product Requirements, Non-Goals & Success Metrics |
| [`docs/02-THEORY-AND-BENCHMARK.md`](docs/02-THEORY-AND-BENCHMARK.md) | Mathematical Models, Quant Upgrades (WF, LVR, Net Arb) & Invariants |
| [`docs/03-ARCHITECTURE.md`](docs/03-ARCHITECTURE.md) | 4-Layer DDD Boundaries (`domain`, `adapters`, `services`, `features`) & `/api/brief` BFF |
| [`docs/04-UX-CONTRACT.md`](docs/04-UX-CONTRACT.md) | Bloomberg Dark Institutional Spec, Precision Rules & Responsive Guarantees |
| [`docs/05-OPERATIONS-RUNBOOK.md`](docs/05-OPERATIONS-RUNBOOK.md) | Cache/Redis Store, Structured Telemetry, Security Boundaries & Rollout |
| [`docs/06-EXECUTION-PLAN.md`](docs/06-EXECUTION-PLAN.md) | Atomic Slice Roadmap & Mechanical Harness Gates (`npm run check:arch`) |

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

All CoinGecko Analyst calls run **strictly server-side** inside [`src/adapters/coingecko/`](src/adapters/coingecko/index.ts) (`pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`) backed by bounded LRU (`1,000` keys) / optional Upstash Redis TTL caching, `15m` stale-while-error fallback, and zero keys leaked into client bundles.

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

- **Solana Mainnet JSON-RPC ([`src/adapters/solana-rpc.ts`](src/adapters/solana-rpc.ts)):** Live `getBalance`, `getTokenAccountsByOwner` (classic SPL Token + Token-2022), and batched `getMultipleAccounts` (`jsonParsed` mint/freeze authority audits).
- **Jupiter Swap API v1 ([`src/adapters/jupiter.ts`](src/adapters/jupiter.ts)):** Parallel per-step execution quoting (`1×`, `4×`, `10×`, `25×` + `$100` concurrent baseline + custom order size) and non-custodial unsigned swap transaction generation (`0 bps` platform fee).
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

### 2. Verify Architectural Boundaries & Math Tests (39 Vitest Specs), Lint & Build
```bash
npm run check:arch
npm run build
```

### 3. Run Locally
```bash
npm run start
```
Open TailQuant on **`http://localhost:3002`** (`/`, `/brief`, `/methodology`).
