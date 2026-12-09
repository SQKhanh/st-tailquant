# 03 — Architectural Constitution, Refactoring Plan & ADRs

> **Mandate:** Enforce clean **Hexagonal / Layered Separation** between pure deterministic quantitative math (`src/domain/`), external data adapters (`src/adapters/`), API orchestration (`src/services/`), and thin React views (`src/ui/`). Eliminate God-files, reverse dependencies, and mutable module globals.

---

## 1. Target System Architecture & Unidirectional Dependency Graph

**Strict Dependency Rule:**
`ui/* -> api routes (/api/*) -> services/* -> { domain/*, adapters/* }`
- **`domain/*`** MUST have **zero imports** from `next/*`, `fetch`, `process.env`, `adapters/*`, or `ui/*`. Every quantitative engine must run deterministically in `< 5ms` under Vitest with pure inputs.
- **`adapters/*`** NEVER import from `domain/backtest` or other sibling engines! Shared pure primitives (such as OHLCV sorting/cleaning) live at `domain/series.ts` or `lib/ohlcv-clean.ts`.

```mermaid
flowchart LR
    subgraph Client["Next.js App Router UI (<= 250 LOC/file)"]
        Tabs["4 Desk Views + /brief + /methodology"]
        Primitives["Shared UI: MetricCard, DataTable, ChartFrame"]
        Tabs --> Primitives
    end

    subgraph EdgeAPI["API Boundary (/api/* — Zod/Base58 Validation + Rate Limit)"]
        R1["/api/backtest"]
        R2["/api/lp"]
        R3["/api/execution & /matrix"]
        R4["/api/wallet & /actions/quote/[mint]"]
        R5["/api/brief (Proposed Unified BFF)"]
    end

    subgraph Domain["Pure Quantitative Core (100% Deterministic, Vitest Locked)"]
        D0["series.ts (OHLCV Clean/Sort + Stats)"]
        D1["backtest/ (Engine, Walk-Forward IS/OOS, Cohort)"]
        D2["lp/ (CPMM, CLMM, First-Passage, LVR, Shock)"]
        D3["execution/ (Impact, Almgren-Chriss, Matrix, OFI)"]
        D4["portfolio/ (Priority Merge, HHI, Beta, Anti-Spoof)"]
        D5["export/ (Markdown, RFC-4180 CSV)"]
        D1 & D2 & D3 & D4 --> D0
    end

    subgraph Adapters["External I/O Adapters (Server-Only Secrets + Cache Interface)"]
        C["CacheStore (InMemory / Upstash Redis Interface)"]
        CG["adapters/coingecko/* (Pools, OHLCV, Inactive, Wallet, RWA)"]
        SOL["adapters/solana-rpc.ts (getBalance, SPL/T22, Authorities)"]
        JUP["adapters/jupiter.ts (Swap v1 Quote & Unsigned Tx)"]
        CG & SOL & JUP --> C
    end

    Client --> EdgeAPI
    EdgeAPI --> Domain
    EdgeAPI --> Adapters
```

### Critical Dependency Bugs Observed in `v6.1` That Must Be Reversed
1. `src/lib/coingecko.ts:2` (`adapter`) imports `sortAndCleanOhlcv` from `./backtest` (`domain`) — **Layer Inversion**. Fix: extract `sortAndCleanOhlcv` into `src/domain/quant/ohlcv.ts`.
2. `src/lib/coingecko.ts:409` mutates module-scoped constant `SOLANA_RWA_MINTS[r.value.id] = ...` during request handling — **Concurrent Shared-State Mutation**. Fix: merge discovered mints into a request-scoped `Map` cloned from immutable defaults.
3. `src/lib/solana.ts` directly calls `coingecko.ts` (`getWalletAnalystBalances`, `getFreshSolSpotUsd`, `getPoolOhlcv`, `getBatchSolanaTokenPrices`, `getTokenMetadataBatch`) AND invokes `buildWalletRiskReport` — mixing Solana RPC adapter with multi-provider portfolio orchestration. Fix: isolate pure RPC calls in `adapters/solana-rpc.ts` and move fusion logic to `services/wallet-audit.service.ts`.

---

## 2. God-File Deconstruction Plan (`<= 300 LOC/file` Target)

Measured line counts in `repo/src` show 8 oversized files that combine state management, network orchestration, mathematical helpers, CSV exporters, and verbose JSX in single modules:

| Current God File (`v6.1` LOC) | Coupling / Problems Identified | Target Decomposition Modules (Each `<= 300 LOC`) |
|---|---|---|
| **`BacktesterTab.tsx` (`1,076`)** | Mixes state fetch, custom pool validator, cohort CSV/JSON download, KPI grids, 3 sub-tables (strategy benchmark, cohort breakdown, trade log) | - `features/backtester/BacktesterTab.tsx` (~220): layout & hook wiring<br>- `features/backtester/useBacktestState.ts` (~160): fetch/export state<br>- `features/backtester/CohortControls.tsx` (~180): mode/param/pool injector<br>- `features/backtester/CohortBreakdownTable.tsx` (~200)<br>- `features/backtester/TradeAuditTable.tsx` (~180) |
| **`ExecutionTab.tsx` (`950`)** | Combines `/api/execution` & `/api/execution/matrix` polling, Almgren-Chriss cards, Depth Matrix, Perp table, Trade flow, and RWA table | - `features/execution/ExecutionTab.tsx` (~200)<br>- `features/execution/DepthMatrixPanel.tsx` (~210)<br>- `features/execution/ExitLadderPanel.tsx` (~220)<br>- `features/execution/PerpsAndFlowPanel.tsx` (~200)<br>- `features/execution/RwaMonitorTable.tsx` (~160) |
| **`coingecko.ts` (`783`)** | 12+ endpoints + pool anomaly detector + mutable `SOLANA_RWA_MINTS` + inactive cohort discovery + wallet PnL/balances in 1 file | - `adapters/coingecko/client.ts` (~110): `cgFetch`, headers, retry/backoff<br>- `adapters/coingecko/pools.ts` (~200): discovery, search, OHLCV, trades<br>- `adapters/coingecko/inactive-cohort.ts` (~160): inactive directory + dead OHLCV<br>- `adapters/coingecko/tokens-rwa.ts` (~170): batch price, RWA board, top holders<br>- `adapters/coingecko/wallet-pnl.ts` (~150): `/wallets/{addr}/balances` & `/pnl` |
| **`WalletRiskTab.tsx` (`745`)** | Base58 validation, spoof alert banner, KPI strip, stress grid, historical PnL table, holdings table, AND Blink simulator in one file | - `features/wallet/WalletRiskTab.tsx` (~220)<br>- `features/wallet/WalletKpiOverview.tsx` (~180)<br>- `features/wallet/WalletPnlAndHoldings.tsx` (~220)<br>- `features/wallet/BlinkQuoteSimulator.tsx` (~180) |
| **`QuantCharts.tsx` (`732`)** | Hand-rolls 5 custom SVG viewports (`PriceSignals`, `EquityDrawdown`, `ILCurve`, `SlippageCurve`, `ExecutionFrontier`) without shared axes/grid helpers | - `components/charts/ChartPrimitives.tsx` (~140): SVG grid, axis ticks, clamping<br>- Split into 5 focused chart modules (`<= 170` lines each) |
| **`backtest.ts` (`605`)** | Combines EMA/Z-score/Vol signal math, fill simulator, tail VaR/CVaR, multi-strategy comparison, and basket aggregator | - `domain/quant/ohlcv.ts` (~70): `sortAndCleanOhlcv`, periods estimator<br>- `domain/backtest/indicators.ts` (~110)<br>- `domain/backtest/engine.ts` (~240): core fill engine + dynamic slippage + VaR/CVaR<br>- `domain/backtest/basket.ts` (~190): `classifyCohortPool`, `runBasketBacktest`, `IS/OOS` evaluator |
| **`LpPlannerTab.tsx` (`603`)** | Combines shock slider state, whale holder bars, CLMM simulation cards, and multi-pool evaluator table | - `features/lp/LpPlannerTab.tsx` (~220)<br>- `features/lp/LpShockSimulator.tsx` (~190)<br>- `features/lp/LpPoolsTable.tsx` (~190) |
| **`brief/page.tsx` (`532`)** | Fires 6 client fetches instead of unified BFF; inline `StatBox` & print layout | - `app/api/brief/route.ts` (~120): single aggregated cache-aware brief endpoint<br>- `features/brief/BriefReportView.tsx` (~260) |

**Pruning Candidates (`Delete / Consolidate`):**
- Remove `driver.js` + `QuickTourController.tsx` (`106` lines) + `70` lines of `.driver-popover` CSS overrides from `globals.css` -> replace with crisp 1-line inline quick-hint pills & `/brief` executive flow (cuts ~15KB client JS/CSS and removes brittle CSS selector timers).
- Consolidate duplicate per-tab `KpiCard` & error boxes into `src/components/ui/MetricCard.tsx` and `src/components/ui/ErrorBanner.tsx`.

---

## 3. Formal Mathematical & Accounting Invariants (`Must Stay Locked in CI`)

Every rule below MUST be encoded as deterministic assertions in automated tests (`vitest run`):

1. **Backtest Conservation Law:** For every simulated trade and aggregate portfolio run:
   $$\text{NetPnL} \equiv \text{GrossPnL} - \text{FeeDrag} - \text{SlippageDrag} \quad (\text{error } < 10^{-8})$$
   And per-trade notional MUST obey $0 < \text{SizeUsd} \le 0.10 \times \text{PoolReserveUsd}$ on liquidity-constrained pools.
2. **Coherent Tail Risk Ordering:** Historical Expected Shortfall MUST dominate Value-at-Risk: $\text{cvar99Pct} \ge \text{var95Pct} \ge 0$.
3. **Positive-Return Cohort Immunity:** `classifyCohortPool(pool, underlyingReturnPct, maxDd)` MUST NEVER classify any pool with `underlyingReturnPct > 0` (when not `DEAD_DELISTED`) as `DRAWDOWN_COLLAPSED`.
4. **Custom Injection Isolation & Integrity:** Every injected pool in `customPools` maintains `isCustomInjected === true`, increments `customInjectedCount` accurately, avoids duplicate counting if already in discovery presets, and passes the identical friction/classification pipeline.
5. **Closed-Form CPMM & CLMM Benchmarks:**
   - $\mathrm{IL}_{\text{CPMM}}(1) = 0$; $\mathrm{IL}_{\text{CPMM}}(2) = \frac{2\sqrt{2}}{3} - 1 \approx -5.7190958\%$.
   - Inside bounded range $[P_a, P_b] \ni 1$, any large shock yields $|\mathrm{IL}_{\text{CLMM}}(r)| \ge |\mathrm{IL}_{\text{CPMM}}(r)|$.
6. **Out-of-Range Fee Accrual Strict Halt:** In `simulateLpScenario`, whenever `r <= lowerRatio` or `r >= upperRatio` (`inRange === false`), `clmmFeesAccruedUsd === 0` strictly (zero credit of multi-day range fees onto an instantaneous out-of-range crash), and `clmmBasePct` snaps cleanly to `100` on lower breach / `0` on upper breach.
7. **Execution Slippage Monotonicity & Decomposition:** Basis (`Jupiter $100 vs CoinGecko spot`) MUST remain mathematically independent from `slippageBps(size)` (`$100` size tier yields `0 bps` marginal size impact; impact increases non-strictly with tier size along valid curve; `savingsVsSingleClipUsd === max(0, cost_1x - cost_k)` matching the Exit Ladder table identically).
8. **Multi-Asset Depth Matrix Deterministic Rank:** `rows[0].rank === 1`, ranks sequential `1..N`, monotonic non-decreasing in `singleClipImpactBps` (tie-broken by `optimalTwapImpactBps`, `-reserveUsd`), and `dispersionBps === rows[N-1].singleClipImpactBps - rows[0].singleClipImpactBps`.
9. **Portfolio Zero-Drop Priority (`250+` Accounts):** `prioritizeWalletMintsForPricing` MUST ALWAYS place native/wrapped `SOL`, canonical LSTs (`mSOL`, `JitoSOL`, `bSOL`, `jupSOL`), and settlement stables (`USDC`, `USDT`, `USDS`, `PYUSD`) BEFORE any pricing batch limit `limit`.
10. **Net Exit Solvency Bound & HHI Domain:** `0 <= trueExitValueUsd <= totalValueUsd`, `0 <= hhiIndex <= 10,000` (with 100% single holding -> `10,000`), and `solPct + stablePct + rwaPct + longTailPct ≈ 100` when `totalValueUsd > 0`.
11. **Anti-Spoof NAV Quarantine Boundedness:** `isPhantomAirdropMark(mint, rawUsd, vol24)` MUST return `true` when `rawUsd >= 5000` and live DEX `vol24 < 100` (including `0` when absent from live `/onchain/simple/token_price`), while returning `false` for all whitelisted canonical `SOL/LST/STABLE/RWA` mints and genuine high-volume tokens (`EURC` `$3.4M+` daily volume).
12. **Zero Negative-Zero Formatting & CSV Formula Safety:** `fmtPct(-0.0001) === '0.00%'`, `fmtNum(-0.0001, 2) === '0.00'`, `fmtUsd(-1e-13) === '$0.00'`; `escapeCsvCell('=SUM(A1)')` neutralizes Excel injection (`"'=SUM(A1)"`) while preserving signed decimals (`escapeCsvCell(-1.25) === '-1.25'`).

---

## 4. API Route Contracts, Error Envelope, Caching & Threat Model

### 4.1 Unified HTTP Endpoint Inventory (`v6.1` Baseline)

| Endpoint | Query / Body Params | Primary Upstream Sources | Cache TTL | Rate Limit / IP |
|---|---|---|---|---|
| `GET /api/health` | — | CoinGecko `/ping`, Solana `getSlot`, Jupiter `$10` quote | Live (`0s`) | Uncapped (lightweight) |
| `GET /api/pools` | `q` (optional `2..64` chars) | CoinGecko `/trending_pools`, `/new_pools`, `/megafilter`, `/pools/multi`, `/search/pools` | `45–60s` | `120 req/min` |
| `GET /api/backtest` | `mode`, `pool`, `customPools` (`<=4` b58), `strategy`, `timeframe`, `capitalUsd`, `positionPct`, `feeBps`, `stopLossPct`, `stressMultiplier` | CoinGecko `/pools/{addr}`, `/ohlcv/{tf}`, `/coins/list?status=inactive` (`1h`), `/tokens/{mint}/ohlcv` | `60–120s` (`1h` inactive) | `120 req/min` |
| `GET /api/lp` | `mint` (b58), `pool` (opt b58), `capitalUsd`, `horizonDays`, `lowerPct`, `upperPct` | CoinGecko `/tokens/{mint}/pools`, `/ohlcv/hour?limit=168`, `/top_holders` | `60–90s` | `120 req/min` |
| `GET /api/execution` | `mint` (b58), `pool` (b58), `direction`, `customOrderUsd` | CoinGecko `/simple/price`, `/simple/token_price`, `/pools/{p}/trades`, `/ohlcv`, `/derivatives`, `/coins/markets?category=tokenized-stock`, Jupiter quotes, Solana authorities | `20–90s` | `120 req/min` |
| `GET /api/execution/matrix` | `sizeUsd` (`1K..250K`), `direction` (`buy\|sell`) | CoinGecko batch prices + 5 pool details + 5×168h OHLCV, staggered Jupiter curves | `45s` (`exec_matrix:v1`) | `90 req/min` |
| `GET /api/wallet` | `address` (b58) | Solana RPC `getBalance`, SPL + T22 `getTokenAccountsByOwner`, `getMultipleAccounts`; CoinGecko `/wallets/{addr}/balances`, `/pnl`, `/simple/token_price`, `/tokens/multi`, 30d OHLCV | `45–60s` (`wallet:v3`) | `90 req/min` |
| `GET/POST /api/actions/quote/[mint]` | `amountUsd` (`1..250K`), body `{ account }` | CoinGecko spot/meta, Solana authorities, Jupiter quote + `/swap/v1/swap` (`0 bps` fee) | `20–90s` | `60 req/min` (POST) |

**Standard Error Envelope (`4xx/5xx`):**
- Standard JSON routes: `{ "error": string }` (Solana Actions `/api/actions/*` use Blinks spec `{ "message": string }`).
- **Rule:** NEVER return stack traces, env var names, raw RPC keys in URLs, or `CG-*` tokens (`sanitizeErrorMessage` enforces strict regex scrubbing across all routes).

### 4.2 Threat Model & Security Controls

| Threat Vector | Concrete Control Implemented | Verified Residual Gap (`Target Fix`) |
|---|---|---|
| **API Key Leakage to Client Bundle** | Server-only `COINGECKO_API_KEY` read in `coingecko.ts`; `window !== 'undefined'` guard; `.gitignore` `.env*` | Keep zero `NEXT_PUBLIC_*` secret vars; automated CI regex scan on `.next/static` & `git log` |
| **SSRF / Path Traversal via Pool/Mint Inputs** | Strict Base58 regex `/^[1-9A-HJ-NP-Za-km-z]{32,44}$/` on every pool/mint/wallet/account param + `clampNumber` bounds | `/api/pools?q=` encodes parameter but client `classifyPoolSearchQuery` now blocks malformed address-like strings (`not-a-valid-pool`) |
| **Spoofed Airdrop Inflation & Ticker Homoglyphs** | `isPhantomAirdropMark` quarantines `$0`-vol / zero-onchain-market `$5K+` marks; `detectPoolAnomaly` flags Cyrillic/Armenian homoglyphs & `<0.01%` turnover ratio | Broaden homoglyph check in `detectPoolAnomaly` beyond Cyrillic/Armenian to cover Greek lookalikes (e.g., `MASΚ`, `LΑΥER` seen live on `AW4jYy`!) |
| **Multi-Lambda Rate Limit Bypass & Cache Cold-Storm** | Sliding-window per-IP rate limits (`checkRateLimit`) + `inflight` promise coalescing in `withTtlCache` | **In-memory `Map` resets across Vercel lambdas.** Target `CacheStore` / `RateLimiter` adapter backed by Upstash Redis REST for multi-instance production |
| **Clickjacking / MIME Sniffing** | `next.config.ts`: `X-Frame-Options: DENY` on all non-Blink routes, `nosniff`, `Referrer-Policy`, `Permissions-Policy` | Add explicit `Content-Security-Policy` (`script-src`, `connect-src`, `img-src`) in `next.config.ts` |

---

## 5. Architecture Decision Records (ADRs)

### ADR-001: Server-Side Next.js API Proxy vs Direct Client CoinGecko Fetching
- **Context:** CoinGecko Analyst API requires secret `x-cg-pro-api-key` headers and enforces 500 req/min + 500K credits/mo quotas.
- **Decision:** Keep all CoinGecko, Solana RPC (custom key URLs), and multi-step Jupiter aggregations behind Next.js App Router `/api/*` handlers with TTL caching + single-flight deduplication.
- **Trade-offs:** (+) Zero API key exposure, shared multi-user cache hits, server-side CORS clean for Solana Blinks; (-) adds server hop latency (`~5ms`) and turns Vercel serverless lambda cold memory into a bottleneck at scale.
- **Trigger to evolve:** Beyond `~300–500 DAU`, extract `CacheStore` and `RateLimiter` behind Redis (Upstash) or move batch cohort ingestion to a persistent scheduled worker.

### ADR-002: CoinGecko `status=inactive` + `include_inactive_source=true` vs Hardcoded Rugged Pool Lists
- **Context:** Hardcoded lists go stale and fail academic scrutiny on survivorship bias (`Elton-Gruber-Blake`).
- **Decision:** Query live CoinGecko `/coins/list?status=inactive&include_platform=true` (cached 1h) paired with `?include_inactive_source=true` historical OHLCV alongside live pools, plus Paste-Any-Pool Custom Injection (`?customPools=...`).
- **Trade-offs:** (+) Tracks `3,832+` genuinely delisted Solana assets transparently and lets judges verify any arbitrary pool live; (-) `/coins/list?status=inactive` payload is large (`MBs`) on lambda cold starts.
- **Trigger to evolve:** Cache compact `{ solanaMint -> { id, symbol, name } }` summary JSON in Vercel Edge Config / KV / Postgres refreshed via daily cron instead of pulling full global coin list on request paths.

### ADR-003: Dual Cross-Venue Basis + Size-Induced Margin Impact vs Single Combined Slippage Number
- **Context:** Comparing a `$25K` Jupiter output directly to CoinGecko spot conflates venue/oracle basis (arbitrage spread at `$100`) with genuine AMM pool depth degradation.
- **Decision:** Always sample `$100` concurrent Jupiter baseline alongside `$1K/$5K/$25K` and per-step ladder clips (`25K/k`), reporting `Cross-Venue Basis (bps)` separately from `Size-Induced Market Impact (bps)`.
- **Trade-offs:** (+) Mathematically honest attribution (essential when CoinGecko spot updates every 20–45s while Jupiter moves per-block); (-) consumes 1 additional Jupiter quote per curve audit.
- **Trigger to evolve:** Replace HTTP poll with Jupiter/Solana WebSocket quote streams when moving to sub-second execution monitoring.

### ADR-004: Zero-Mock Error & Quarantine Degradation vs Silent Fallback Interpolation
- **Context:** Phantom DEX marks (`$171M` fake `ETH` on `JUP6L`) or truncated batches (dropping `114.77 SOL` on `AW4jYy`) catastrophically mislead risk desks.
- **Decision:** Prioritize `SOL/LST/STABLE/RWA` deterministically before batch limits, quarantine `$5K+` tokens with `< $100` 24h DEX vol / missing `/simple/token_price` into a visible amber shield banner, halt CLMM fee accrual (`0d`) on breached shocks, and return explicit HTTP `4xx/5xx` when upstream calls fail without fallback mock charts.
- **Trade-offs:** (+) Never fabricates profitability or hides missing data; (-) relies on CoinGecko `/onchain/simple/token_price` coverage remaining strict against zero-volume spam clones.
- **Trigger to evolve:** Add token-authority + pool-TVL anomaly scoring alongside volume checks if a spoof attacker washes fake volume above `$100/day`.

### ADR-005: Pure Dependency-Free TypeScript Quant Domain + Custom Inline SVG Charts vs Heavy Chart/Quant Libraries
- **Context:** Heavy chart wrappers (`recharts`, `lightweight-charts`) and Python/WASM runtimes bloat bundle size, trigger hydration bugs, and fail inside strict SSR/Edge OpenGraph contexts.
- **Decision:** Implement all financial math (`backtest`, `lp-math`, `execution`, `wallet-risk`) as pure TypeScript functions verified by deterministic Vitest specs, paired with custom viewBox-scaled SVG charts with hover overlays and explicit `tabular-nums`.
- **Trade-offs:** (+) Deterministic builds, zero SSR hydration mismatch, `< 1ms` shock sliders, tight Vitest math proof; (-) manual maintenance required for SVG label collision avoidance (as seen in `ExecutionFrontierChart` pills) — must split `QuantCharts.tsx` into modular chart primitives.
- **Trigger to evolve:** If future releases add candlestick zoom/pan or 50+ series heatmaps, introduce Canvas/WebGL chart components selectively per view rather than wrapping simple curves.
