# 06 — Atomic Spec-Driven Execution Plan (`TailQuant v8.0`)

> **Harness Engineering Mandate:** Build **`TailQuant v8.0`** in **5 atomic TDD-verified slices** keeping every single `src/**/*.{ts,tsx}` file (excluding tests) **`<= 300` non-blank/non-comment lines with ZERO `eslint-disable` bypasses**, unidirectional boundaries enforced by `.dependency-cruiser.cjs`, and **`npm run check:arch`** = **`exit 0`** at every slice boundary.  
> **Execution Complete (`TailQuant v8.0`):** All **5 atomic TDD-verified slices** completed cleanly with every `src/**/*.{ts,tsx}` non-test file **`<= 300` non-blank/non-comment lines (`0` `eslint-disable`)**, zero `.dependency-cruiser.cjs` violations, **`npm run check:arch`** = **`exit 0`**, **`npm run build`** = **`exit 0`**, and full Dual-Theme Playwright + live API verification green.

---

## `v7.0` Previous Cycle Completion Baseline

- **Completed Commits (`0d1644f -> f495e16`, live at `https://st-tailquant.vercel.app`):**
  - 4-layer DDD layout (`src/domain/`, `src/adapters/`, `src/services/`, `src/features/`, `src/components/{ui,charts}/`, `src/app/`), `driver.js` removed, `npm run check:arch` passing across `114` modules / `409` dependencies, `39/39` Vitest specs, `16` Next.js routes, `/api/brief` BFF, Desktop `1440×900` + Mobile `390×844` verified with `0 CRITICAL · 0 HIGH · 0 MEDIUM`.

---

## Target `v8.0` New Module Footprint (All `<= 240` LOC/File)

- `src/domain/backtest/statistics.ts`: `DSR` (Bailey–López de Prado), `MinBTL` & `MinTRL`, Cornish-Fisher Modified VaR/ES (`Boudt et al.`) with Maillard Monotonicity Check + Deterministic Seeded Mulberry32 Bootstrap CIs + Causality-Safe Regime Attribution.
- `src/domain/shared/volatility.ts`: Parkinson (`1980`), Garman-Klass (`1980`), Yang-Zhang (`2000`), and Close-to-Close volatility comparison with zero-range bar guard.
- `src/domain/lp/carry-hedging.ts`: Milionis Break-Even Volatility $\sigma^*$, Volatility Carry Buffer, and Delta-Hedged Perp Carry integrating `/derivatives` funding.
- `src/domain/portfolio/correlation.ts`: Aligned 30d–90d crypto-vs-RWA Pearson, Spearman Rank, and Conditional Downside Crash-Tail (`SOL Q25`) correlation matrix.
- `src/domain/execution/cross-dex.ts`: Cross-DEX (`Orca / Raydium / Meteora`) Gross vs Net Executable Dislocation scanner deducting pool fees, estimated depth slippage, and priority tips.
- Dual-Theme Infrastructure: `src/app/globals.css` Semantic CSS Tokens (`--tq-*`), `src/app/layout.tsx` Blocking Anti-FOUC `<script>`, `src/components/ui/ThemeToggle.tsx`, CSS-var adaptive charts (`src/components/charts/`).

---

## 5 Atomic Slices for `TailQuant v8.0` (1 Slice = Test-Green Verified Commit)

| Slice | Scope & Deliverables | Mechanical Verification Gate |
|---|---|---|
| **Slice 1** | **Pure Domain Frontier (`DSR`, `CF-mVaR`, `Yang-Zhang Vol`, `Break-Even σ*`, `Tail Correlation`, `Cross-DEX Net Arb`):**<br>1. Created `src/domain/backtest/statistics.ts`, `src/domain/shared/volatility.ts`, `src/domain/shared/gaussian.ts`, `src/domain/lp/carry-hedging.ts`, `src/domain/portfolio/correlation.ts`, `src/domain/execution/cross-dex.ts` (all `<= 240` non-blank LOC, zero external/framework imports).<br>2. Locked **Invariants 18–25** inside deterministic Vitest specs (`src/domain/quant-v8.test.ts`). | ✅ `npx eslint src/domain`<br>✅ `npx depcruise src/domain --config .dependency-cruiser.cjs`<br>✅ `npx tsc --noEmit`<br>✅ `npm test` (`45/45` passed at Slice 1; commit `9901965`) |
| **Slice 2** | **Services Wiring & New Lazy `GET /api/correlation` Endpoint (Zero Quota Bloat):**<br>1. Enriched `backtest.service.ts`, `lp.service.ts` (`volEstimators`, `hedgedCarry` reusing `60s` cached `getDerivativesTickers`), `execution.service.ts` (`dislocations` reusing `getTokenPools`).<br>2. Added `src/services/correlation.service.ts` + thin `src/app/api/correlation/route.ts` (`s-maxage=60, swr=240`) + `src/services/correlation.service.test.ts`. | ✅ `npx eslint`<br>✅ `npx depcruise src --config .dependency-cruiser.cjs`<br>✅ `npx tsc --noEmit`<br>✅ `npm test` (`47/47` passed; commit `eb860d3`) |
| **Slice 3** | **Dual-Theme Engine (`Dark Void` ↔ `Light Paper`) + Anti-FOUC + WCAG AA SVG Charts:**<br>1. Implemented semantic `--tq-*` CSS variables + `@theme inline` + `@custom-variant dark` + `@media print` in `src/app/globals.css`.<br>2. Added blocking pre-hydration Anti-FOUC script in `src/app/layout.tsx` (`suppressHydrationWarning`) + `ThemeToggle` in `TailQuantTerminal.tsx` & `/brief` header (`390px` mobile icon polish).<br>3. Migrated all UI components & all 5 SVG charts to `--tq-*` adaptive variables. | ✅ `npm run check:arch` (`125` modules, `47/47` tests)<br>✅ `npm run build` (`17` routes; commit `c8965f7`) |
| **Slice 4** | **`v8.0` Quantitative UI Panels (`<= 240` LOC/Component):**<br>1. Added `StatsAndRegimePanel.tsx` in Tab 1, `VolatilityAndCarryPanel.tsx` in Tab 2, `CrossDexDislocationPanel.tsx` & **lazy** `CorrelationMatrixPanel.tsx` (Tab 3 only) + `/brief` summaries. | ✅ `npm run check:arch` (`129` modules, `478` deps, `47/47` tests, `0` warnings)<br>✅ `npm run build` (commit `47a8a3c`) |
| **Slice 5** | **Living Verification (`Dark + Light`), Docs/Methodology Sync, Security Scan & Release:**<br>1. Synced `/methodology`, `README.md`, `v8.0` version badges (`layout.tsx`, `TailQuantTerminal`, OG images), `NOTES.md`, and `docs/06-EXECUTION-PLAN.md`.<br>2. Passed live API suite (`red_team_api.mjs` 8/8 blocks incl. `/api/correlation` + `DSR`/`CF`/`YZ`/`σ*`) + Dual-Theme Playwright audit (`Dark Void` + `Light Paper` at `1440×900` & `390×844`, `0` console/page/network errors, `scrollWidth: 390`) + lazy-load `/api/correlation` invariant (`0` calls on `/` & `/brief`).<br>3. Confirmed `TRACKED_SECRETS=0`, `PORT_3002_LISTEN_COUNT=0`, committed & pushed `origin/main` as `KhánhDz <vichuyen.123@gmail.com>`. | ✅ **`COMPLETED`** (`npm run check:arch` = `exit 0`, `npm run build` = `exit 0`, Dual-Theme `1440×900` & `390×844` verified) |

---

## `TailQuant v9.0` — Round #2 Re-Hearing Remediation Plan (`74/100 -> >= 95/100`)

| Phase | Target Defects Fixed (`Blockers / Majors / Minors`) | Verification Gate |
|---|---|---|
| **Phase 1 (Domain)** | Monotonic Realizable Wallet Stress (`stress.ts` + `risk-engine.ts`), `formatSignedUsd` (0 `+-$`), `parseBoundedNumber` validator, Cohort Calendar Carry-Forward + Gap Proof (`basket.ts`) + `quant-v9.test.ts` locks (`Invariants 26–29`). | ✅ `npm run check:arch` (`52/52` specs, `exit 0`) |
| **Phase 2 (Services & API)** | `/api/health` `{ version: '9.0.0', commitSha }`, `/.well-known/actions.json` route, expanded deterministic Cohort discovery + `cohortMeta` skipping telemetry (`backtest-basket.service.ts`). | ✅ `npm run check:arch` + route tests |
| **Phase 3 (UI, Mobile & Flows)** | CoinGecko + GeckoTerminal SVG Combination Marks (`BrandAttribution.tsx`), Zero Silent Clamping across all 4 tabs, `<= 115px` Mobile Header + `min-h-[44px]` touch targets, `aria-pressed` `ThemeToggle`, `Connect Wallet` + Sign/Send, and **60s Cross-Desk Handoffs**. | ✅ `COMPLETED` (`v9.0` baseline) |

---

## `TailQuant v9.1` — Round #3 Re-Hearing Final Remediation Plan (`89/100 -> >= 96/100`)

| Item | Root Fix Delivered | Verification Gate |
|---|---|---|
| **`[BLOCKER #1]` Perp Basis Explosion** | Separate SOL benchmark spot (`getFreshSolSpotUsd`) in `execution.service.ts` & `lp.service.ts`, scale `1000x`/`XYZ:` contracts & enforce `[0.5, 2.0]` ratio guard in `flow-derivatives.ts` + explicit SOL benchmark banner in `PerpsAndFlowPanel.tsx` + Invariant 30 / `v9-regression.test.ts`. | ✅ Vitest (`JUP`, `BONK`, `NVDAx`, `SOL`) + live `/api/execution` |
| **`[MAJOR #1]` `#1 SOL TVL $0` Flakiness** | Added `resolveMatrixPoolDepth` (`getPoolDetails -> getTokenPools -> getSolanaPoolsDiscovery` + `300s` LRU & stale guard) + regression unit test. | ✅ Vitest + live `/api/execution/matrix` |
| **`[MAJOR #2]` Mobile `390px` Full Polish** | Full `"TailQuant"` wordmark (`whitespace-nowrap`), `grid-cols-2` full-width wallet `<input>`, `break-words` `/methodology`, and `min-h-[44px]` across EVERY control on Tabs 1–4, `/brief`, and `/methodology`. | ✅ Playwright `390×844` (`0` `< 44px` controls, `scrollWidth=390`) |
| **`[MINOR #1–#3]` SVGs, Sign CTA & `v9.1` Sync** | Official `public/brand/*.svg` loaded eagerly for Dark/Light, always-rendered disabled `Sign & Send` pre-connect CTA, and full `v9.1` parity across routes, UI, exports, `README.md` & `docs/01..06`. | ✅ `npm run check:arch` + `npm run build` + Playwright |

---

## `TailQuant v10.0` — Quant Integrity, Fault Tolerance, Scalability & Security Hardening

| Pillar | Root Upgrades Delivered | Verification Gate |
|---|---|---|
| **Wallet 150-Token & Security Hardening** | Evaluates 100% of valued holdings (`<= 150`) across NAV/buckets/stress (`residualHoldingsSummary` row), Scenario 2 `SOL -30% + 2x Freeze`, `EURC`/`USDG` `STABLE`, 32-byte Ed25519 Base58 decoder, Unicode Fullwidth/Zero-Width + reserve-ratio spoof guard, `rpcDegraded` CG balance fallback, `Content-Security-Policy` + `X-RateLimit-*` + LRU bucket pruning + Blink host allowlist/`USDC` `400`/`502` on missing tx. | ✅ `quant-v10.test.ts`, `v10-fault-tolerance.test.ts`, `routes-v10.test.ts`, `cache.test.ts` |
| **Backtest, LP & Execution Accuracy** | Boudt 2008 analytical Edgeworth `mES`, 6 strategies (`RSI`/`Donchian`/`B&H`), Next-Bar VWAP execution timing, OOS `tradeCount`, trailing `90d` daily basket window, active-pool CLMM concentration dilution & asymmetric/out-of-range `evaluateClmmRatio`, unhedged LP carry when no direct perp exists, canonical pool parity (`selectCanonicalPoolsForMint`), strict Cross-DEX `baseMint:quoteMint`, unroutable Jupiter curve nulls, `2026` NYSE holiday calendar, `safeFetchJson` + 30s client cache. | ✅ `npm run check:arch` + `npm run build` + live API & Playwright audit |

---

## `TailQuant v10.1` — Final Judge #5 & Red-Team #3 Closure Plan (`81.0 -> >= 95/100`)

| Item | Root Fix Delivered | Verification Gate |
|---|---|---|
| **Buy & Hold + LP Carry Reactivity + Default Parity** | Forced `100%` allocation + zero stop-loss (`tradeCount === 1`) for `buy_and_hold`; unified `DEFAULT_LP_RANGE = [-20%, +25%]` between Tab 2 & `/brief`; live client `useMemo` `computeHedgedCarrySummary` updating `σ*` & Delta-Hedged APR instantaneously (including `0%` out-of-range fee carry). | ✅ `quant-v10.test.ts` + Playwright live Tab 2 toggle & `/api/brief` parity |
| **Strict CSP (`nonce`+`sha256`), Protected Rate Limit & Health `503` Fix** | Added `src/middleware.ts` + `src/domain/shared/csp.ts` removing `'unsafe-inline'` from `script-src`; route-namespaced `MemoryRateLimiter` protecting blocked IPs under 2,050-IP floods + `X-RateLimit-Reset`; `{ shouldCache: r => r.ok }` & `no-store` on `/api/health` (`TQ-V10-01`). | ✅ `cache.test.ts`, `v10-fault-tolerance.test.ts`, `routes-v10.test.ts`, `red_team_api.mjs` |
| **Race Cancellations, `-$0.00` Ban, `44px` Sliders & Tab 1 State** | `AbortController` + monotonic sequence ID on `handleSearch` & `BlinkQuoteSimulator`; `fmtNegUsd`/`fmtNegPct` eliminating `-$0.00`/`-0.0%`; `h-11 min-h-[44px]` mobile range sliders; preserved mounted Tab 1 state while keeping `/api/correlation` strictly lazy. | ✅ Playwright Mobile `390×844` + Desktop Dark/Light (`0` CSP violations, `0` controls `<44px`) |

---

## `TailQuant v10.2` — Benchmark Parity, Shared LP Cache & UX Polish (`93.5 -> >= 96/100`)

| Item | Root Fix Delivered | Verification Gate |
|---|---|---|
| **`[MAJOR #1]` Uncapped Buy & Hold + N/A Sensitivity** | Bypassed `poolReserveUsd * 0.1` cap in `createOpenTrade` when `isBuyAndHold === true` so `Cohort Strat Gross === Cohort Asset Return` down to `0.01pp` even on `$7.74` TVL dead pools; marked Single Pool `buy_and_hold` 3×3 Sensitivity explicitly `N/A · BENCHMARK` instead of 9 identical cells. | ✅ `quant-v10.test.ts` + Live Cohort B&H & Playwright `N/A` card |
| **`[MINOR #1..3]` Shared `lp:report:v1`, ThemeLabel & Search Cancel** | Wrapped `runLpService` (`targetMint`) in `withTtlCache` (`lp:report:v1:...`, `30s` TTL) guaranteeing bit-identical `/api/lp` & `/api/brief`; updated `ThemeToggle` visible label to target theme (`Light`/`Dark`); unlocked `CohortControls` Load button for live `AbortController` mid-flight cancellation. | ✅ `v10-fault-tolerance.test.ts`, `quant-v9.test.ts`, `npm run check:arch`, `red_team_api.mjs`, `browser_audit.mjs` |

---

## `TailQuant v11.0` — Mainnet Torture & 2,773-Case Fuzz Hardening (`Blocker #1..3`, `Major #1..3`, `Minor`)

| Item | Root Fix Delivered | Verification Gate |
|---|---|---|
| **`TQ-BLITZ-01..03` & `Blocker #1..3`** | Cash-backed spot sizing `cash / (1 + fee + slip)` + `0.01` equity gate + `null` PF∞ locking `-100%` unleveraged floor; `500ms` Upstash timeout + `15s` circuit breaker + dynamic `Retry-After` + `8s` Solana/Jupiter mirror deadlines; `UNROUTABLE` `$5M` sorting/dispersion exclusion + `[0, 10000] bps` buy loss + `TWAP <= orderUsd`; `currency=token` pair-ratio LP vol + OOR `0%` carry + `Initial-Composition HODL` + `NVDAx` CEX perp block. | ✅ `quant-v11.test.ts` + `cache.test.ts` (`81/81`) + Live `$5M` Matrix & `JitoSOL/NVDAx` API audits |
| **`Major #1..3` & `Minor` Polish** | `15m` (`35,040`/yr) & `4h` horizons, `0`-trade `DSR/MinBTL = N/A` without `HIGH-KURT`, `|IS| < 0.1` `N/A`, unconditional Unicode homoglyph spam quarantine, executable-only `Program Authority`, Coinbase Native+WSOL `solBalance` parity, residual `#41+` exit haircut, `LOW_BETA_COMOVEMENT` vs contagion, `Spearman Rank` right-table toggle, `escapeCsvCell` formula escaping, CSS frame-0 `ThemeToggle`, `320×568` & `768×1024` `>=44px` `lg:min-h-0` parity. | ✅ `briefExport.test.ts`, `quant-v11.test.ts`, `npm run check:arch`, `npm run build`, Live Playwright `48/48` |

---

## `TailQuant v12.0` — Wave 1 Production Quant Upgrades (Execution Forensics, Empirical LP Frontier, Permalinks)

| Slice | Deliverables | Verification Gate |
|---|---|---|
| **Slice A: Pure Domain Engines (`<= 300 LOC`)** | `src/domain/execution/forensics.ts` (Implementation Shortfall, Worst-5, Venue breakdown, `4×/10×` counterfactual TWAP), `src/domain/lp/path-replay.ts` (`7d/30d` Empirical CLMM Path Replay + `±2%..Full-Range` Range-Width Frontier + OOR `0%` invariant), `src/domain/shared/permalink.ts` (strict Base58/NaN/XSS permalink parser & serializer), CSV formula guard. | ✅ Pure Vitest specs + zero circular/adapter deps |
| **Slice B: Live Adapters, Services & Routes (`<= 8.8s` SLA)** | `src/adapters/coingecko/wallet-trades.ts` (`/wallets/{addr}/trades` + `/pools/multi`), `src/services/wallet-forensics.service.ts`, `GET /api/wallet/forensics`, `resolveMatrixPoolDepth(..., signal)`, `lp-pair-vol.ts` `720h` (`30d`) pair-ratio OHLCV (`slice(-168)` keeping `168h` vol parity), native `KV_REST_API_*` Upstash cache. | ✅ Service abort & fault-tolerance Vitest + Live API red-team |
| **Slice C: Dual-Theme UI Integration (4 Desks Only)** | Desk 4 `WalletExecutionForensicsPanel.tsx` (`AW4j...` vs `Binance/JUP6L` `0`-swap), Desk 2 `LpPathFrontierPanel.tsx` (SVG Frontier + Path Replay reactive on slider changes), `Copy Permalink` + `history.replaceState` across Desks 1–4, `v12.0` / `12.0.0` sync. | ✅ `npm run check:arch`, `npm run build`, Playwright `48/48` 6-viewport audit |

---

## `TailQuant v12.1` — Wave 2 / 2 Terminal Upgrades (Cash-and-Carry, Multi-Wallet Rollup & Ergonomics)

| Slice | Deliverables | Verification Gate |
|---|---|---|
| **Slice A: Pure Domain Engines (`<= 300 LOC`)** | `src/domain/execution/carry-scanner.ts` (multi-venue OI-weighted funding, round-trip entry+exit Jupiter slippage, `10 bps` perp taker assumption, `Break-Even Holding Days`, `N/A (Negative Carry)` & `UNROUTABLE`), `src/domain/portfolio/rollup.ts` (`1–3` wallet dedup, mint-level balance merge prior to HHI, monotonic custom `SOL/Freeze/Depeg` stress law), `src/domain/shared/saved-presets.ts` & `src/domain/export/audit-bundle.ts`. | ✅ `quant-v12-1.test.ts` Vitest specs + zero circular/adapter deps |
| **Slice B: Live Adapters, Services & Routes (`<= 8.8s` SLA)** | `getExchangeDerivativesTickers` + merged `getAllPerpDerivativesTickers()` across `/derivatives`, `binance_futures`, `bybit`, `okex_swap`; `src/services/carry.service.ts` + `GET /api/execution/carry`; `src/services/wallet-rollup.service.ts` + `GET /api/wallet/rollup`; `12.1.0` telemetry bump. | ✅ Service abort & fault-tolerance Vitest + Live API red-team |
| **Slice C: Power-User 4-Desk UI Integration** | Desk 3 `CashCarryScannerPanel.tsx` (`Net Carry %`, `Break-Even Days`, `UNROUTABLE` & negative-carry badges), Desk 4 `MultiWalletRollupPanel.tsx` (`1–3` wallet rollup + Custom Stress Sliders `-80..+50%`/`1x..5x`/`0..-15%`), Saved Presets strip (`<= 8` localStorage entries), `ShortcutHelpModal` (`1–4`/`/`/`R`/`E`/`?`), Opt-in `Auto-Refresh (30s)` + Freshness clock, `JSON Audit Bundle` export. | ✅ `npm run check:arch`, `npm run build`, Playwright `48/48` 6-viewport audit |

---

## `TailQuant v12.2` — Surgical Bounty #8 & Panel #13 Stabilization Pass

| Lock | Root Cause Resolved | Verification Gate |
|---|---|---|
| **`[HIGH] TQ-V121-01`** | `POST /api/wallet/rollup` strict object+array validation rejecting `null`/`[]`/primitives/malformed JSON with `400 JSON` | ✅ `routes-v10.test.ts` + Live Red-Team Section 13 |
| **`[MAJOR #1]` `#41+` Parity** | `WalletStressBasisPosition` preserves full metadata for up to `150` accounts so `rollup.ts` reconciles NAV (`<$0.01`) & `100.0%` shares | ✅ `quant-v12-1.test.ts` 55-token + Binance Vault rollup |
| **`[MAJOR #2]` LP Frontier** | Raised `activeEfficiencyForBand` cap (`110x` `<=5bps` / `60x` `>5bps`) restoring distinct `±2%..±20%` JitoSOL tiers | ✅ `quant-v12-1.test.ts` + Live `JitoSOL/SOL` 4-band check |
| **`[MAJOR #3]` `$5M NVDAx`** | `recommendTwapSplits` returns `unroutable: true, recommendedSliceSlippageBps: null`; `ExitLadderPanel` prints `N/A (Unroutable)` | ✅ `quant-v12-1.test.ts` + Live Desk 3 `$5.00M NVDAx` Playwright |
| **`[MAJOR #4]` + `TQ-V121-04..05` + Minors** | Dynamic 3-distinct wallet merge (`3 wallets merged`), `refreshEpoch` joint recovery, `useId()` sliders, `Out of Range` badge, capture `/` focus lock, `sm:hidden` `320px` Frontier cards, `publicnode` RPC failover + non-degraded cache | ✅ `npm run check:arch` (`95/95`), `npm run build`, `48/48` Playwright |

---

## `TailQuant v13.2` — Full 720h Initial Chart Fit, Crosshair O/H/L/C, Above-Fold CoinGecko Attribution & Clean Cohort Table (`0/0` Slop)

| Pillar | Deliverables | Verification Gate |
|---|---|---|
| **Palette, Typography & Zero Slop** | Switched `globals.css` & `layout.tsx` to **Carbon Obsidian (`#07090c/#0d1117/#10e0a8`)** + **Alabaster Financial Paper (`#f6f7f9/#ffffff/#047857`)**, **`IBM_Plex_Sans` + `.tnum`** UI numerals & **`.tq-code`** `IBM_Plex_Mono` strictly scoped to pubkeys/hashes/equations; eliminated `Inter`, uppercase kickers, glowing dots, `rounded-xl` nesting mismatches, and multi-hue box confetti. | ✅ `kill_ai_slop_scan.mjs src` = **`0 groups, 0 hits`** (down from `545` across `17` groups) |
| **Compact Command Shell + `MarketPulseRibbon`** | Consolidated `TerminalHeader.tsx` + `TerminalCommandStrip.tsx` into a ~`82px` sticky workstation bar with geometric SVG monogram mark, segmented `2px` underline Desk tabs, and slim `MarketPulseRibbon.tsx` (`Synced Xs ago`, `/api/health` SOL benchmark, quick-jump asset audit chips). | ✅ `48/48` Dual-Theme 6-Viewport (`>= 44px` mobile tap targets, `0` clipping) |
| **TradingView `lightweight-charts@5.4.0` Canvases & Asymmetric Hero Stages** | Upgraded `EquityDrawdownChart.tsx` (Net/Gross/Survivor + Underwater DD Histogram Canvas) and `PriceSignalsChart.tsx` (`createSeriesMarkers` triangles); built **`TvLpReplayChart.tsx`** inside Desk 2 `8/4` Hero Stage with **`0ms` live-sliding `Lower`/`Upper` CLMM `createPriceLine` barriers**; modularized `BacktestHeroKpiRail.tsx` (`<= 300` LOC/file). | ✅ `npm run check:arch` (`187` modules, `95/95` Vitest), `npm run build` (`22` routes), Live API & Playwright Canvas verified |
