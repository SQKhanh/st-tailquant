# 03 — Architectural Constitution & `v8.0` Evolution Plan

> **Mandate:** Preserve **`TailQuant v7.0`'s strict 4-Layer Hexagonal Separation (`npm run check:arch`: `0` violations across `114` modules)** as **`v8.0`** adds frontier statistical validation, range volatility, crash-tail correlation matrices, cross-DEX dislocation scanning, and semantic Dual-Theme primitives — keeping **100% of `src/**/*.{ts,tsx}` (excluding tests) `<= 300` non-blank/non-comment lines with ZERO `eslint-disable` bypasses**.

---

## 1. Unidirectional Dependency Graph & Enforced Rules (`.dependency-cruiser.cjs`)

**Dependency Rule:** `app -> features / components -> { domain }`, `app/api/* -> services -> { domain, adapters }`
1. **`domain-isolation`:** `src/domain/**` MUST have zero imports from `react`, `next`, `adapters`, `services`, `features`, `components`, or `app`. All mathematical estimators execute deterministically in `< 5ms` under Vitest.
2. **`adapter-isolation`:** `src/adapters/**` MAY ONLY depend on `src/domain/shared/*` or sibling `adapters/*` (e.g., `CacheStore`, `ohlcv.ts`, `volatility.ts`). Zero module-global runtime mutations (`Map`s cloned per request).
3. **`ui-boundary`:** `src/features/**` and `src/components/**` talk to data strictly through HTTP `/api/*` endpoints and import ONLY `@/domain/**/types`, `@/domain/shared/*`, `@/domain/lp/*`, `@/domain/export/*`, or sibling UI/chart components — NEVER `adapters/*` or `services/*` (not even `import type`).
4. **`no-circular`:** Zero circular imports anywhere inside `src/`.

```mermaid
flowchart LR
    subgraph Client["UI Layer (<= 300 LOC/file, Dual Dark/Light Tokens)"]
        Theme["ThemeProvider + Toggle (Anti-FOUC)"]
        Tabs["4 Desk Features + /brief + /methodology"]
        SharedUI["ui/ (MetricCard, ErrorBanner) + charts/ (CSS-var SVG)"]
        Tabs & SharedUI --> Theme
    end

    subgraph API["Next.js App Router (/api/* <= 100 LOC/file + Telemetry + RateLimiter)"]
        Routes["/health, /pools, /backtest, /lp, /execution, /matrix, /wallet, /correlation, /brief, /actions"]
    end

    subgraph Services["Services Layer (<= 250 LOC/file)"]
        Svc["pools, backtest, lp, execution, matrix, wallet-audit, correlation, blink, brief (BFF), telemetry"]
    end

    subgraph Domain["Pure Quantitative Domain (0 I/O, Vitest Locked)"]
        D0["shared/ (ohlcv, volatility, anomaly, security, format, rwa-session)"]
        D1["backtest/ (engine, validation, statistics[DSR/CF/Regime], basket)"]
        D2["lp/ (math, breach-lvr, carry-hedging, evaluator)"]
        D3["execution/ (pacing, ladder, flow-derivatives, rwa-arb, cross-dex, matrix)"]
        D4["portfolio/ (risk-engine, stress, correlation[Tail-Matrix])"]
        D5["export/ (Markdown, RFC-4180 CSV)"]
        D1 & D2 & D3 & D4 --> D0
    end

    subgraph Adapters["Adapters (Bounded LRU + Upstash Redis)"]
        Cache["cache/ (MemoryLruCacheStore, UpstashRedisCacheStore)"]
        Ext["coingecko/*, solana-rpc.ts, jupiter.ts"]
        Ext --> Cache --> D0
    end

    Client --> API --> Services
    Services --> Domain
    Services --> Adapters
```

---

## 2. Module Budget Map (`v7.0` Baseline -> `v8.0` Additive Targets, All `<= 300` LOC)

Notice zero existing `v7.0` modules grow above 250 lines; new `v8.0` capabilities decompose cleanly into dedicated single-responsibility modules:

| New `v8.0` Capability | Pure Domain Module (`<= 240` LOC) | Service / API Wiring (`<= 180` LOC) | Modular UI Component (`<= 240` LOC) |
|---|---|---|---|
| **DSR, MinBTL, Cornish-Fisher + Maillard, Seeded Bootstrap, Regime Attribution** | `src/domain/backtest/statistics.ts` | Attached additively inside `services/backtest.service.ts` (`statistics`, `regimes` fields) | `src/features/backtester/StatsAndRegimePanel.tsx` |
| **Range Vol (`Parkinson / GK / YZ`) + Break-Even $\sigma^*$ + Delta-Hedged Carry** | `src/domain/shared/volatility.ts` & `src/domain/lp/carry-hedging.ts` | Attached inside `services/lp.service.ts` (adds `volEstimators` + `hedgedCarry` via cached `getDerivativesTickers`) | `src/features/lp/VolatilityAndCarryPanel.tsx` |
| **Crypto vs RWA Crash-Tail Correlation Matrix** | `src/domain/portfolio/correlation.ts` | `src/services/correlation.service.ts` -> `GET /api/correlation` (`s-maxage=60, swr=240`) | `src/features/execution/CorrelationMatrixPanel.tsx` |
| **Cross-DEX Pool Dislocation Scanner** | `src/domain/execution/cross-dex.ts` | Attached inside `services/execution.service.ts` using existing `getTokenPools` (`dislocations` array) | `src/features/execution/CrossDexDislocationPanel.tsx` |
| **Dual Dark/Light Theme Engine & Responsive Chart Refactor** | — | — | `src/components/ui/ThemeToggle.tsx`, `src/app/globals.css` semantic tokens, `src/components/charts/ChartPrimitives.tsx` (CSS var theme helper + palette hook) |

*(Note: Because `BacktesterTab.tsx` is ~205 LOC and `LpPlannerTab.tsx` is ~245 LOC, wiring each new panel into the tab passes structured props directly without exceeding 260 LOC!)*

---

## 3. Complete Mathematical & Engineering Invariants (`v7.0` + `v8.0` CI Locks)

Every invariant below is strictly enforced in `src/domain/*.test.ts`:

### Preserved `v7.0` Locks (`1–17`)
1. Backtest PnL conservation: `NetPnL === GrossPnL - FeeDrag - SlippageDrag`, trade size `<= 0.10 * reserveUsd`.
2. Coherent empirical `cvar99Pct >= var95Pct >= 0`.
3. Positive-return non-inactive pools NEVER labeled `DRAWDOWN_COLLAPSED`.
4. Custom pool injection deduplication + `customInjectedCount`.
5. Exact closed-form `CPMM IL(1)=0`, `IL(2) = 2√2/3 - 1`, `|CLMM IL| >= |CPMM IL|` on large moves.
6. Out-of-range LP breach simulation sets `clmmFeesAccruedUsd === 0` (`0d Shock Halted`).
7. Reflection Principle `firstPassageTouchProbPct >= terminalOutOfRangeProbPct` & explicit LVR separation.
8. Basis vs Size Impact decoupling + exact TWAP/Ladder `savingsVsSingleClipUsd` lock.
9. Executable RWA Net Arb `netArbSpreadBps = max(0, |grossBps| - roundTripCost)` <= `|grossBps|`.
10. Multi-Asset Depth Matrix deterministic ranking (`1..N`).
11. Portfolio zero-drop priority for SOL/LSTs/Stables on `250+` token accounts.
12. `0 <= trueExitValueUsd <= totalValueUsd`, `0 <= hhiIndex <= 10,000`.
13. Anti-Spoof Quarantine (`$5K+` & `< $100` vol) + **Unicode Homoglyph Defense** (Cyrillic/Greek/Armenian).
14. Zero `-0.00%` / `-$0.00` formatting & formula-safe CSV quoting.
15. Single-flight + Bounded LRU (`<= 1000` keys) + 15m stale fallback + `UpstashRedisCacheStore` readiness.
16. Walk-Forward `60/40` `isBarCount + oosBarCount === cleanBarCount` + 9-cell Sensitivity Grid.
17. Structured telemetry key scrubbing (`0` `CG-*` keys or paths in HTTP/logs).

### New `v8.0` Quantitative Locks (`18–25`)
18. **Deflated Sharpe Ordering (`DSR`):** Holding observed $\widehat{SR}$ and sample length $T$ fixed, increasing trials $N_2 > N_1$ strictly increases selection hurdle $SR^*(N_2) > SR^*(N_1)$ and monotonically reduces $\mathrm{DSR}(N_2) \le \mathrm{DSR}(N_1)$, bounded inside $[0, 1]$.
19. **`MinBTL` Scaling & Underpowered Guard:** At fixed target Sharpe for $N>1$, `minBtlBars` is nondecreasing with $\ln(N)$; samples with fewer returns than either required count, or no finite MinTRL, are flagged `isSampleSufficient === false`.
20. **Cornish-Fisher Maillard Coherence & Tail Ordering:** Whenever skewness & kurtosis satisfy monotonicity, $\mathrm{mES}_\alpha \ge \mathrm{mVaR}_\alpha \ge 0$ and $\mathrm{mVaR}_{99\%} \ge \mathrm{mVaR}_{95\%}$; when extreme moments violate Maillard bounds (`k > threshold`), `cornishFisherValid === false` cleanly triggers deterministic Bootstrap fallback without throwing `NaN` or negative ordering.
21. **Deterministic Seeded Bootstrap Parity:** Running `computeBootstrapVarCi(returns, seed=42)` twice returns bit-identical lower/median/upper VaR/CVaR intervals with `ciLower <= median <= ciUpper`.
22. **Regime Partition Conservation:** Across `TRENDING`, `MEAN_REVERTING`, and `HIGH_VOL_CRASH`, $\sum \text{barCount}_k \equiv T_{\text{eval}}$ and $\sum \text{sharePct}_k \approx 100\%$.
23. **Yang-Zhang / Garman-Klass / Parkinson Finite Non-Negativity:** All range volatility estimators return strictly finite values $\ge 0.02$ across synthetic jump/drift bars; `Yang-Zhang` handles `O_t != C_{t-1}` gap shocks cleanly without blowing up negative variance (`Garman-Klass` strictly floored `>= 0`).
24. **Milionis Break-Even $\sigma^*$ & Carry Identity:** Exact equality holds at $\sigma = \sigma^* \implies \text{AnnualizedLVR}(\sigma^*) \equiv \text{EffectiveRangeFeeAPR}$; short-perp funding carry flips sign cleanly when funding transitions positive -> negative.
25. **Correlation Symmetry & Cross-DEX Net Arb Bound:** Pearson & Spearman matrices satisfy $\rho_{ii} === 1$, $\rho_{ij} === \rho_{ji}$, $|\rho_{ij}| \le 1$; every Cross-DEX candidate satisfies `0 <= netSpreadBps <= max(0, grossSpreadBps - roundTripFees)`.

### `v10.1`–`v12.1` Integrity, Security & Parity Locks (`31–48`)
31. **150-Token Whale Parity & Uncapped Buy & Hold Fidelity:** `buildWalletRiskReport` evaluates 100% of valued SPL accounts (`<= 150`) before computing `buckets`, `hhiIndex`, `portfolioBetaVsSol`, `estimatedExitHaircutUsd`, `residualHoldingsSummary` (`slice(40)`), and `stressPositions`; Scenario 2 runs `SOL -30% + 2x Freeze` guaranteeing `0 <= Severe <= Moderate+Freeze <= Base <= TrueExit <= PaperNAV`. `buy_and_hold` forces `positionFrac = 1.0`, bypasses `poolReserveUsd * 0.1` caps (`sizeUsd = currentNetEquity`), disables `stop_loss`, holds `tradeCount === 1` (`Cohort Strat Gross === Cohort Asset Return`), and marks 3×3 parameter sensitivity explicitly `N/A — Buy & Hold Benchmark`.
32. **32-Byte Ed25519 Base58 & Spoof Hardening:** `isValidBase58` decodes exact big-endian bytes requiring `leadingZeros + valueBytes === 32` (blocking 24-byte strings); `STABLE_MINTS` includes `EURC` & `USDG`; `isPhantomAirdropMark` enforces `rawValueUsd / poolReserveUsd > 2.5` quarantine on `< $100` daily volume.
33. **Boudt analytical `mES`, 6 Strategies & Calendar Alignment:** `statistics.ts` prevents `cfModifiedCvar99Pct === cfModifiedVar95Pct` collapse; `engine.ts` adds `rsi_reversion`, `donchian_breakout`, `buy_and_hold` + next-open fills. `basket.ts` aggregates the full union of observed timestamps. `validation.ts` attaches genuine `oosRes.tradeCount`.
34. **Active-Pool CLMM Calibration, Live `σ*` Reactivity & `DEFAULT_LP_RANGE` Parity:** `evaluateLpPools` scales CLMM fee yield against active baseline ticks + own-capital dilution (`reserve / (reserve + capitalUsd)`), returns `0%` fee carry when Out-of-Range (`lower >= 1 || upper <= 1`), `DEFAULT_LP_RANGE = { lowerRatio: 0.80, upperRatio: 1.25 }` aligns Tab 2 & `/brief`, and `LpPlannerTab` runs `computeHedgedCarrySummary` live inside `useMemo`.
35. **Route-Namespaced LRU Rate Limits, `X-RateLimit-Reset` & Zero `503` Negative Cache (`TQ-V10-01`):** `MemoryRateLimiter` isolates buckets per route namespace and evicts ONLY unblocked entries (never resetting active `429` IPs); `/api/health` never writes `!report.ok` into `withTtlCache` and emits `Cache-Control: no-store` on `503`.
36. **Strict Nonce + SHA-256 CSP & Race-Free Client Controls:** `src/middleware.ts` injects per-request cryptographic nonces + `ANTI_FOUC_SCRIPT` SHA-256 (`0` `'unsafe-inline'` in `script-src`); `handleSearch` & `BlinkQuoteSimulator` use `AbortController` + monotonic cancellation; `fmtNegUsd`/`fmtNegPct` eliminate `-$0.00`/`-0.0%`; Tab 1 state persists via CSS `hidden` while keeping `/api/correlation` lazy.

---

## 4. API Surface (`v11.0` Additive Endpoints)

All `v7.0`–`v10.2` endpoints preserve backward-compatible JSON schemas while adding `v11.0` resilience, pair-ratio LP volatility, `15m`/`4h` backtest horizons, and shared `lp:report:v1:` `/api/lp` <-> `/api/brief` caching:
- `GET /api/health`: exposes `{ version: '11.0.0', commitSha, cacheBackend, upstashConfigured }` with positive-only `30s` TTL cache (`no-store` on `503`).
- `GET /.well-known/actions.json` & `GET /actions.json`: CORS-enabled Solana Actions v2 rules.
- `GET /api/backtest?mode=basket`: appends `{ cohortMeta: { activeCandidateCount, deadCandidateCount, skippedShortHistoryPools } }`.
- `GET /api/wallet`: appends `drawdownVsExitUsd` and `drawdownVsExitPct` on `stressScenarios`.
- `GET /api/backtest?mode=single` includes `statistics` and `regimes`. Single-run JSON and the audit bundle retain the same statistics. The trade CSV lists fills, not a summary. The basket Brief has no single-pool track record.
- Single-run JSON and the audit bundle both include walkForward and sensitivity. Walk-forward status is insufficient (under 30 clean bars), unavailable (unverified payload), no-trades (one or both windows inactive), or measured. isValid means the split ran, not that both sides traded. Absent estimates are null. A grid without nine traded cells has no stability grade. fullSampleTrialSharpes, when present, calibrates the trial benchmark only.
- Statistics count return intervals (`sampleBars`), with `periodsPerYear` from measured cadence. `minTrlBars` is an integer only for `minTrlStatus=finite`. For `unavailable`, `unattainable` and `out-of-range` results it is `null` and `isSampleSufficient` is false.
- `GET /api/lp` appends `{ volEstimators: { closeToClosePct, parkinsonPct, garmanKlassPct, yangZhangPct, activeEstimator }, hedgedCarry: { breakEvenVolPct, volBufferPct, perpAnnualFundingPct, unhedgedCarryAprPct, deltaHedgedCarryAprPct, perpVenue } }`.
- `GET /api/execution` appends `{ dislocations: CrossDexDislocationRow[] }` alongside existing `tokenizedStocks` & `curve`.
- **`GET /api/correlation` (NEW, `s-maxage=60, stale-while-revalidate=240`):** Returns aligned 30d–90d `[SOL, JUP, BONK, WIF, NVDAx, TSLAx, GOOGLx]` unconditional Pearson matrix, Spearman matrix, and conditional Downside Crash-Tail (`SOL Q25`) correlation vector (`<= 100` LOC route).
- `GET /api/brief` (BFF): Concurrently includes summary `dsr`, `yangZhangVolPct`, `breakEvenVolPct`, `bestDiversifierRwa`, and best net Cross-DEX discrepancy alongside existing sections.
- **`GET /api/wallet/forensics` (`v12.0`, `no-store`, `<= 8.8s` SLA):** Fetches `/onchain/networks/solana/wallets/{address}/trades`, batch `/pools/multi` reserves, and aligned `1m`/`1h` CoinGecko OHLCV to compute realized Implementation Shortfall, Worst-5 Fills, DEX breakdown & `4×/10×` counterfactual TWAP savings (honest zero-swap state on treasuries).
- **`GET /api/lp`:** extends `LpServiceResult` cleanly with `720h` (`30d`) pair-ratio OHLCV, `empiricalReplay`, and `rangeFrontier` (`±2%..Full-Range`) reactive on the client.
- **`GET /api/execution/carry` (`NEW v12.1`, `s-maxage=30, stale-while-revalidate=120`, `<= 8.8s` SLA):** Combines CoinGecko multi-venue perp funding (`/derivatives` + Binance/Bybit/OKX exchange perps) with live Jupiter v1 entry+exit round-trip slippage across `[SOL, JUP, BONK, WIF, RAY, PYTH, JTO, cbBTC, wETH]` (zero xStocks leakage).
- **`GET /api/wallet/rollup` (`NEW v12.1`, `no-store`, `<= 8.8s` SLA):** Evaluates `1–3` deduplicated Base58 wallets in parallel under shared `AbortSignal`, consolidating holdings per mint before HHI, True Exit Value, and Custom Monotonic Stress evaluation.

## Basket snapshot handoff

The basket response carries the actual run settings, source failures, exclusion reasons, cache age and matched-window comparison. A same-tab navigation to the Brief transfers the current result in memory. The default Brief endpoint remains independent. A fresh page load reruns the default scenario.
