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

TailQuant strictly distinguishes **raw CoinGecko API market feeds** (historical OHLCV, inactive coin directories, trade prints, holder distributions, wallet balances/PnL, global + exchange derivatives tickers, tokenized equity spot) from **TailQuant's own quantitative analytical models** (`EMA/RSI/Donchian/Z-Score/Volume` execution backtests, `DSR` / `MinBTL` / `MinTRL`, `Cornish-Fisher mVaR/mES` with `Maillard` monotonicity guard, `60/40 Walk-Forward IS/OOS` & `3×3 Sensitivity`, `Yang-Zhang` 14× vol, Continuous 1st-Passage Breach Probabilities & `Milionis σ*` / `0.5× Short-Perp Carry`, Empirical CLMM Path Replay, Cross-Venue Cash-and-Carry Net Carry, Almgren-Chriss drift cones, Cross-DEX net arb, lazy RWA `SOL Q25` crash-tail correlation matrix, empirical `30d OLS β` regressions, consolidated multi-wallet mint-level HHI & custom monotonic stress). Every model equation and assumption is published openly in [`/methodology`](src/app/methodology/page.tsx) and mechanically verified via `npm run check:arch` (**95 Vitest specs across 15 test files** + Dependency Cruiser + ESLint `max-lines <= 300`).

---

## Core Risk Desk Modules (`v13.2` — Chart-First Institutional Workstation, 720h Candlestick Replay & `.tq-btn-primary`)

1. **Tab 1 — Dead & Custom-Injected Cohort Backtester, DSR & Cornish-Fisher Tail Risk ([`src/domain/backtest/`](src/domain/backtest/engine.ts), [`src/domain/backtest/statistics.ts`](src/domain/backtest/statistics.ts))**
   - Evaluates **6 strategy families** (`EMA 9/21 Breakout`, `RSI Mean-Reversion`, `Donchian Channel Breakout`, `Z-Score Reversion`, `Volume Regime Filter`, `Buy & Hold`) with **Bar Close** or **Next-Bar Open (VWAP)** timing on `24h`, `7d`, and `90d` CoinGecko OHLCV, showing **Gross PnL vs. Fee + Slippage Drag vs. Realized Net PnL**, **Bailey–López de Prado Deflated Sharpe Ratio (`DSR`)**, **`MinBTL` / `MinTRL`**, **Boudt et al. (2008) 4-Moment Cornish-Fisher `mVaR/mES` + Maillard Monotonicity check**, **Seeded 500-iter Bootstrap 95% CIs**, **3-Regime PnL Attribution**, **60/40 Walk-Forward IS/OOS Drift**, and **`UNPROFITABLE (0/9)`-aware 3×3 Parameter Stability Neighborhood Grid** displaying true OOS trade counts (or explicit **`N/A · BENCHMARK`** for parameter-free `Buy & Hold` + uncapped 100%-capital benchmark tracking even on dead `$7` TVL pools).
   - **Unbiased Cohort (`Live + Dead + Terminal Carry-Forward`, trailing `90d` daily window):** Queries live delisted Solana coins from `/coins/list?status=inactive&include_platform=true` and `include_inactive_source=true` alongside dynamic CoinGecko pool candidates, carrying dead terminal NAV forward cleanly across the trailing 90-day window.

2. **Tab 2 — Yang-Zhang Volatility, Concentrated LP Risk & `0.5×` Delta-Hedged Carry Lab ([`src/domain/lp/`](src/domain/lp/evaluator.ts), [`src/domain/lp/carry-hedging.ts`](src/domain/lp/carry-hedging.ts))**
   - Compares **Close-to-Close (1×)** vs **Parkinson (5.2×)**, **Garman-Klass (7.4×)** & **Yang-Zhang (14×)** range volatility on `168h` CoinGecko OHLCV (with thin-pool zero-range fallback) alongside Top-10 Whale concentration (`/top_holders`).
   - Calibrates **active-pool CLMM concentration density** (`10×` for `<=5 bps` tiers, `6×` otherwise) with own-capital dilution `Reserve / (Reserve + Capital)` and unified asymmetric/out-of-range **`evaluateClmmRatio`** alongside **Milionis Break-Even Volatility `σ*`** vs realized `σ`, **Delta-Hedged LP Carry (`Fee_APR − LVR − Rebal + 0.5 × AnnPerpFunding` — staying Unhedged when no direct perp exists)**, Continuous First-Passage Touch Probability (`P_touch >= P_terminal`), and `0` out-of-range fees.
   - **`v12.0` Empirical Historical LP Path Replay & Range-Width Frontier ([`src/domain/lp/path-replay.ts`](src/domain/lp/path-replay.ts)):** Replays `7d`/`30d` (`168h`–`720h`) real CoinGecko pair-ratio candles through the active band, measuring actual time-in-range %, boundary crossings, empirical fees (`0%` when OOR), realized IL, rebalance slippage, and ranking `±2%..Full-Range` net frontier APR.

3. **Tab 3 — Multi-Asset Execution Matrix, Cash-and-Carry Scanner & Lazy RWA Correlation ([`src/domain/execution/`](src/domain/execution/carry-scanner.ts), [`src/domain/portfolio/correlation.ts`](src/domain/portfolio/correlation.ts))**
   - **Multi-Asset Execution Depth Matrix (`/api/execution/matrix`) & Cross-DEX Dislocation Audit:** Benchmarks **SOL, WIF, BONK, JUP & NVDAx** and audits **Orca / Raydium / Meteora** spread dislocations net of LP fees, `$5K` depth impact & `2 bps` priority tips.
   - **`v12.1` Cross-Venue Cash-and-Carry Net Yield Scanner (`/api/execution/carry`):** Joins OI-weighted perpetual funding across CoinGecko global + Binance Futures + Bybit + OKX Swap against live Jupiter v1 entry+exit round-trip slippage at selected order size (`SOL, cbBTC, wETH, JUP, BONK, WIF, RAY, PYTH, JTO`, strictly excluding xStocks), surfacing **Net Annualized Carry %** (net of `10 bps` perp taker) and **Break-Even Holding Days** (or honest `N/A (Negative Carry)` / `UNROUTABLE` states).
   - **Lazy Crash-Tail Correlation Matrix (`/api/correlation`, Tab 3 only):** Fetches aligned 30d–90d daily returns only when Tab 3 opens, computing **Pearson (`ρ`)**, **Spearman Rank**, and conditional **SOL Bottom-25% Crash-Tail Beta (`Q25`)** across crypto & Solana xStocks (`NVDAx`, `TSLAx`, `AAPLx`, `COINx`, `SPYx`).

4. **Tab 4 — Audited Wallet Integrity, Multi-Wallet Rollup, Monotonic Stress & Non-Custodial Blinks ([`src/domain/portfolio/`](src/domain/portfolio/rollup.ts), [`src/services/blink.service.ts`](src/services/blink.service.ts))**
   - Evaluates **100% of valued holdings (`<= 150` accounts)** with CoinGecko fallback on RPC degradation, classifies `EURC`/`USDG` as zero-beta `STABLE` assets, enforces strict **32-byte Ed25519 Base58 validation**, blocks Fullwidth/Zero-Width/Cyrillic/Greek homoglyph spoofs & reserve-ratio phantom airdrops, preserves monotonic `0 <= Severe <= Moderate+Freeze <= Base <= TrueExit <= PaperNAV` stress ordering, and adds **Realized Execution-Quality Forensics (`/api/wallet/forensics`)** computing Implementation Shortfall vs CoinGecko 1m/1h arrival OHLCV.
   - **`v12.1` Multi-Wallet DAO Treasury Rollup (`1–3` Wallets, `/api/wallet/rollup`) & Custom Stress Sliders:** Deduplicates up to 3 addresses, merges balances per mint BEFORE calculating **Consolidated HHI** & **True Exit Haircut**, and runs real-time interactive **SOL Shock (`-80%..+50%`)**, **Liquidity Freeze (`1x..5x`)**, and **Stablecoin Depeg (`0%..-15%`)** stress sliders.
   - **`v12.1` Power-User Terminal Ergonomics:** Global keyboard shortcuts (`1–4`, `/`, `R`, `E`, `?`), opt-in `Auto-Refresh (30s)` toggle + `Synced Xs ago` clock, `localStorage` Saved Presets (`<= 8` entries), `Copy Permalink`, and reproducible `JSON Audit Bundle` export across all 4 Desks.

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

### 5. Multi-DEX Arbitrage Dislocation & Lazy Crypto-vs-RWA Crash-Tail Correlation Matrix (`v13.2`)
![TailQuant RWA Crash-Tail Matrix](docs/screenshots/v8-correlation-matrix.png)

### 6. Dual-Theme Institutional Research Paper Mode (`Alabaster Paper` `/brief` Executive Memo · `v13.2`)
![TailQuant Light Paper Executive Brief](docs/screenshots/v8-brief-light.png)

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
| `/derivatives` & `/derivatives/exchanges/{id}` | Global + Binance/Bybit/OKX perp funding, OI & spot-carry divergence |
| `/coins/markets?category=tokenized-stock` | Tokenized US equity & ETF RWAs on Solana (`xStocks`, `Ondo`) |

---

## How Solana is Used

- **Solana Mainnet JSON-RPC ([`src/adapters/solana-rpc.ts`](src/adapters/solana-rpc.ts)):** Live `getBalance`, `getTokenAccountsByOwner` (classic SPL Token + Token-2022), and batched `getMultipleAccounts` (`jsonParsed` mint/freeze authority audits).
- **Jupiter Swap API v1 ([`src/adapters/jupiter.ts`](src/adapters/jupiter.ts)):** Parallel per-step execution quoting (`1×`, `4×`, `10×`, `25×` + `$100` concurrent baseline + custom order size) and non-custodial unsigned swap transaction generation (`0 bps` platform fee).
- **Solana Actions & Blinks v2.1.3 ([`src/app/actions.json/route.ts`](src/app/actions.json/route.ts), [`src/app/.well-known/actions.json/route.ts`](src/app/.well-known/actions.json/route.ts), [`src/app/api/actions/quote/[mint]/route.ts`](src/app/api/actions/quote/[mint]/route.ts)):** CORS-compliant `GET` Blink metadata cards (`$1K Impact` + `Top Pool TVL`), non-custodial `POST` unsigned transaction construction, and browser **Wallet Standard / Phantom / Solflare** connection (`Connect Wallet` + `Sign & Send`).
- **System Telemetry (`GET /api/health`):** Exposes `{ ok, version: "13.2.0", commitSha, cacheBackend, upstashConfigured, services }` with positive-only 30s TTL caching (`no-store` on `503`), strict Nonce + SHA-256 `Content-Security-Policy` headers (`src/middleware.ts`, zero `'unsafe-inline'` in `script-src`), and route-namespaced `X-RateLimit-*` + `X-RateLimit-Reset` headers.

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
NEXT_PUBLIC_APP_URL=http://localhost:3002
```

### 2. Verify Architectural Boundaries & Math Tests (95 Vitest Specs), Lint & Build
```bash
npm run check:arch
npm run build
```

### 3. Run Locally
```bash
npm run start
```
Open TailQuant on **`http://localhost:3002`** (`/`, `/brief`, `/methodology`).
