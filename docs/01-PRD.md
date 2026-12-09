# 01 — Product Requirements Document (`TailQuant`)

> **Document Status:** Spec-Driven Engineering Baseline (`v6.1` Audit -> `v7.0` Architecture Target)  
> **Code Freeze Policy:** Baseline reflects observed `TailQuant v6.1` (`SQKhanh/st-tailquant`, commit `fd9783c`). Gaps flagged below define mandatory next-phase engineering gates.  
> **Root Lens:** *"The numbers must be right and the risk visible. You don't need to show profits. Are the numbers right, and is the risk handled?"*

---

## 1. The Root Problem (First Principles)

On Solana DEX markets, traders, liquidity providers, and DAO treasury operators systematically make losing capital allocation decisions because mainstream retail tooling optimizes for **dopamine and nominal APY** rather than **friction-adjusted expected risk**:

1. **Backtest Fantasy (Survivorship + Zero-Friction Bias):** Almost all retail DEX strategy dashboards backtest only tokens that are still liquid today, omit swap fees, assume infinite depth at bar-close prices, and tune magic thresholds on a single in-sample window. When live-traded against the actual Solana universe (where CoinGecko currently catalogs **3,832+ inactive/delisted Solana mints**), apparent triple-digit alpha collapses after fee drag, finite pool depth impact, and attrition of rugged/delisted cohorts.
2. **Yield Illusion in Concentrated Liquidity (`CLMM`):** Passive Raydium/Orca/Meteora LPs allocate into tight bands (`[-15%, +20%]`) off headline 24h fee APR without pricing lognormal **barrier breach probability**, **Loss-Versus-Rebalancing (LVR)** arbitrage extraction, priority/swap rebalance drag, or **100% toxic base-asset conversion** below $P_a$.
3. **Opaque Execution Shortfall & Cross-Venue Illusion:** Entering or exiting `$10K–$100K` in thin Solana pools (`WIF`, `BONK`, `JUP`, tokenized US equities like `NVDAx`) causes asymmetric size-induced impact across Jupiter routes while cross-venue spreads (`Jupiter vs CoinGecko spot`) and equity off-hours gaps (`NYSE/Nasdaq` weekends) distort true clearing costs.
4. **Corrupted Portfolio NAV & Liquidity Blindness:** Naive wallet scanners blindly multiply SPL token balances by stale unverified marks — allowing zero-volume spam/spoof airdrops (observed live on `JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4`: fake `ETH` `HVsTZQ...` inflating portfolio NAV by **`$171,056,254`** over actual liquid NAV of **`$3,892.51`**) or truncation bugs on 250-token wallets (dropping `114.76 SOL`) to wreck risk reporting.

### Core Jobs-to-be-Done (JTBD)
- **JTBD-1 (Pre-Trade Strategy Validation):** *"Before deploying capital into a Solana DEX rule or pool cohort, show me real OHLCV returns **after** fee + liquidity impact drag, **including** delisted/failed coins and out-of-sample overfitting checks, so I don't trade an illusion."*
- **JTBD-2 (LP Range Underwriting):** *"Before depositing into a Raydium/Orca/Meteora CLMM range, prove whether expected fee yield beats expected volatility-driven IL/LVR and show my exact dollar loss if spot drops -40% today."*
- **JTBD-3 (Execution Sizing & Asset Comparison):** *"When buying/selling `$10K–$100K` across Solana assets or xStocks RWAs, compare instant 1-clip impact vs TWAP slice count and volatility drift risk across assets so I know which asset clears cheaply and how fast to slice."*
- **JTBD-4 (Wallet Risk & Clean Exit Verification):** *"When auditing any Solana wallet or DAO treasury, quarantine zero-volume spoof airdrops, preserve all native SOL/major holdings regardless of spam token count, measure exit slippage against DEX pool TVL, and estimate beta-scaled drawdown under SOL crashes."*

---

## 2. Target User Personas

| Persona | Primary Context & Frequency | Risk Tolerance & Pain | Accuracy & Latency Bar |
|---|---|---|---|
| **Primary: Active Solana DEX Prop / Quant Trader** | Sizes `$5K–$100K` clips across SOL majors, memecoins, and RWAs multiple times daily | High tolerance for volatility, **zero tolerance** for hidden slippage, survivorship bias, or stale quotes | Must reflect real Jupiter v1 executable size curves + `<60s` spot freshness; CSV/JSON trade logs required |
| **Primary: Concentrated LP Manager (Raydium/Orca/Meteora)** | Deploys `$10K–$500K` ranges weekly into volatile pairs | Sensitive to unhedged toxic conversion and fee-apr illusions | Needs real `168h` realized $\sigma$, exact closed-form CLMM curves, breach probabilities, and top-10 whale pool concentration |
| **Secondary: Small Quant Fund / DAO Treasury Risk Analyst** | Audits protocol treasuries (`100–350+` token accounts), generates weekly LP/execution memos | Fiduciary requirement — must quarantine spoof dust and document exit haircuts in written PDF/Markdown memos | Zero dropped SOL (`100%` native/LST priority), strict provenance headers, printable/exportable institutional briefs |

---

## 3. Strict Scope Matrix (`Irreducible Core` vs `Supporting` vs `Non-Goals`)

| Tier | Scope Items | Strategic Justification |
|---|---|---|
| **Core Irreducible Pillars** | 1. **Survivorship-Free Cohort & Friction Backtester** (Live + Inactive Solana history + Custom Pool Injection + Walk-Forward/Sensitivity guards)<br>2. **Concentrated LP & Diffusion Risk Lab** (`CPMM`/`CLMM` math, realized $\sigma$, breach risk, halted-fee crash simulation, whale holder skew)<br>3. **Execution Impact, Multi-Asset Matrix & Microstructure Desk** (Jupiter `$100..$100K` live curves, Almgren-Chriss drift cone, 720h replay, Depth Matrix)<br>4. **Audited Solana Wallet Scanner & Anti-Spoof Quarantine** (`SOL`-priority RPC + CoinGecko fusion, `$0`-vol airdrop quarantine, HHI, 30d OLS $\beta$, Blink export) | Directly answers *"Are the numbers right, and is the risk handled?"* across the four fundamental axes of DEX risk: **Time-series Strategy**, **Inventory/LP**, **Execution**, and **Portfolio Balance Sheet**. |
| **Supporting Capabilities** | - **Tokenized US Equity (`xStocks`) Board** with NYSE/Nasdaq session clock & Solana premium spread<br>- **Global Perp Funding & Basis Context** (`CoinGecko /derivatives`)<br>- **60-Second Executive Risk Brief (`/brief`) & OpenGraph Previews** with Markdown/CSV/Print PDF export<br>- **Non-Custodial Solana Actions/Blinks v2.1.3** (`/actions.json`, `/api/actions/quote/[mint]`) | High-leverage differentiators built directly on the shared CoinGecko/Jupiter/RPC backbone, packaged cleanly for executive sharing and on-chain verification. |
| **Explicit Non-Goals** | - **NO Custodial Key Handling / Automated Bot Trade Execution / Signer Wallets**<br>- **NO Retail Pump-Scanner, Meme Launchpad Sniper, or Social/KOL Hype Feeds**<br>- **NO Synthetic Price Fallback / Hardcoded Mock Charts** when CoinGecko or RPC fails (degrade transparently with explicit error/stale badge)<br>- **NO Multi-Chain Expansion Beyond Solana + Global RWA/Perp Reference Benchmarks** before Solana quant depth & architecture hygiene pass institutional bar | Keeps TailQuant strictly a verifiable, non-custodial quantitative risk terminal rather than diluting accuracy into low-signal trading noise. |

---

## 4. Brutal Self-Audit of `TailQuant v6.1` (`Zero Rationalization`)

Codebase inspection across all 42 source files (`10,600+` LOC total, verified via line count) reveals real structural debt and quantitative gaps that **must not be excused**:

### A. Quantitative & Model Deficiencies in `v6.1`
1. **No Anti-Overfitting Validation in Backtester (`src/lib/backtest.ts`, 605 lines):**
   - `ema_breakout` (`9/21`), `zscore_reversion` (`-1.35/+0.25`), and `volume_regime` (`1.5x`) use fixed magic constants run **100% In-Sample**. There is **no Walk-Forward IS/OOS split**, **no Parameter Sensitivity Matrix** (testing neighbor lookbacks/thresholds to prove non-fragility), and **no Multiple-Testing / PBO warning** per Bailey & López de Prado.
2. **Look-Ahead Liquidity & Close-Fill Assumption in Backtester (`src/lib/backtest.ts:251-310`):**
   - `computeDynamicSlippageBps(notional, params.poolReserveUsd)` applies **today's current pool reserve** (`poolReserveUsd`) backwards across trades from `90` days ago. A pool that grew from `$40K` to `$10M` receives unrealistically cheap historical slippage, while a dead token at `$1.5K` gets penalized retroactively at entry time even if it launched with `$250K`. Furthermore, entry/exit fills assume `bars[i].close` execution with zero `next-bar open (t+1)` delay option.
3. **Barrier Breach Naming vs Continuous First-Passage & LVR Separation (`src/lib/lp-math.ts:127-195`):**
   - `computeOutOfRangeBreachProb` computes **terminal** lognormal exceedance $\mathbb{P}(P_T \le P_a) + \mathbb{P}(P_T \ge P_b)$ at $t = T$, **understating continuous hitting probability** over $t \in [0, T]$ (Reflection Principle of Brownian Motion!). Calling terminal exit probability "Out-of-Range Breach Prob" creates subtle downward risk bias.
   - `evaluateLpPools` merges **LVR** (continuous arbitrage adverse selection) into expected HODL IL without explicitly decomposing **LVR Running Cost** ($\approx \frac{1}{8} L_{\text{norm}} \sigma^2 \tau$ on unit range curvature) vs path-dependent IL.
   - `rebalanceDragPct` uses a heuristic cadence formula (`Math.max(0.25, outOfRangeProb * max(1, horizon/10))`) instead of tying expected boundary-touch frequency directly to realized volatility $\sigma$ and band width $\ln(P_b/P_a)$.
4. **RWA Net-Arbitrage Gap Missing Execution Fees (`src/lib/coingecko.ts:429-433`, `src/lib/rwa-session.ts`):**
   - Tokenized equity (`xStocks`) monitors gross `Solana DEX - Global RWA Spot` spread in bps and NYSE market hours, but does **not** deduct Solana DEX round-trip Jupiter swap cost / pool fee (`5–30 bps`) to report **Executable Net Arb Edge**, nor does it measure empirical SOL vs xStock rolling correlation breakdown during weekends.
5. **Wallet Holdings Cap & Price-Anomaly Heuristic Fragility (`src/lib/solana.ts:225`, `src/lib/wallet-risk.ts:42-52`):**
   - On `JUP6L`, the Top-15 metadata & authority audit (`topMints = sortedMints.slice(0, 15)`) leaves positions `16..40` without DEX pool reserve metadata (only `exitImpactPct = null`). Meanwhile `isPhantomAirdropMark` uses a single fixed `$5,000` raw USD / `$100` 24h-volume cutoff rather than checking pool liquidity ratios & top-pool existence systematically.

### B. Product Bloat, Patchwork & Structural Code Debt to Prune/Refactor
1. **Six Overgrown God-Files Violating Separation of Concerns:**
   - `BacktesterTab.tsx` (`1,076` lines), `ExecutionTab.tsx` (`950` lines), `WalletRiskTab.tsx` (`745` lines), `LpPlannerTab.tsx` (`603` lines) fuse API fetching, client validation, business math, CSV downloads, and massive JSX tables into single client files.
   - `coingecko.ts` (`783` lines) mixes transport/retry, anomaly heuristics, immutable RWA maps (plus a **live module-level state mutation bug** at `SOLANA_RWA_MINTS[r.value.id] = ...`!), dead cohort orchestration, wallet PnL aggregation, and OHLCV parsing.
   - `QuantCharts.tsx` (`732` lines) hand-rolls 5 custom SVG charts inline without shared axis/grid/tooltip primitives.
2. **Inverted Dependency Graph:** `coingecko.ts` (`adapter`) and `lp-math.ts` (`domain`) both import `sortAndCleanOhlcv` from `backtest.ts` — coupling CoinGecko network fetching to the backtester engine!
3. **Serverless Illusion (`src/lib/cache.ts`, `src/lib/security.ts`):** In-memory `Map` TTL caches and IP rate-limit buckets vanish across Vercel serverless isolates (`multi-lambda`), failing open on DDoS/rate-limits and triggering duplicate heavy CoinGecko `/coins/list?status=inactive` fetches per cold lambda.
4. **`QuickTourController.tsx` (`106` lines) + `driver.js` CSS (`70` lines in `globals.css`):** Added `driver.js` DOM spotlight overlays rely on hardcoded brittle `setTimeout(..., 220/260)` tab-switch timers and DOM selectors (`[data-tour="..."]`). As a hackathon crutch, this bloat should be removed or replaced by a declarative zero-dependency guided preset strip and `/brief` proof flow.
5. **`/brief` Waterfall (`src/app/brief/page.tsx`, 532 lines):** Fires **6 simultaneous client API requests** (`health`, `backtest`, `lp`, `execution`, `wallet`, `execution/matrix`), triggering ~45–60 external upstream calls when cold instead of serving from a unified cached `/api/brief` aggregator.
6. **UI Duplication Across Tabs:** Notice every tab re-implements its own local metric card grid (`KpiCard` duplicated/inlined differently in each tab), preset bar, loading skeleton, and error alert instead of consuming shared design system primitives.

---

## 5. Measurable Success Metrics (`SLIs / SLOs`)

| Metric Category | Concrete KPI / SLI | Target Bar | How Verified |
|---|---|---|---|
| **Quantitative Integrity** | Mathematical invariant pass rate (`CPMM`, `CLMM`, `HHI`, `OFI`, `Beta`, `Anti-Spoof`, `IS/OOS`, `Export`) | **100% invariant pass** (`0` tolerance drift on closed-form equations) | Automated Vitest deterministic test suite (`src/domain/__tests__/`) |
| **Data Freshness & Accuracy** | Spot freshness age (`SOL /simple/price`), `0` dropped native SOL/majors on `250+`-token wallets, `$0`-vol spoof quarantine accuracy | Spot age `<= 30s` (live), `100%` SOL retention, `0%` false-positive quarantine on active majors (`ORCA`, `USDC`, `EURC`) | Live API integration test suite against real mainnet wallets (`AW4jYy`, `JUP6L`, `7VHUFJ`) |
| **Upstream Quota Efficiency** | Mean CoinGecko Analyst calls per warm user session & cold `/brief` load | Cold `/brief <= 18` CG calls (via shared aggregator + discovery reuse); Warm cache hit ratio `>= 85%`; **0 HTTP 429** at 100 DAU | Telemetry counters in structured server logs + load simulation |
| **Latency (`p50 / p95`)** | Cached route latency / Cold external-aggregated route latency | `p50 < 25ms` (cached); `p95 < 2.2s` (single desk cold); Matrix `p95 < 3.5s` cold | Structured route latency telemetry in `/api/*` |
| **UI & Delivery Reliability** | Desktop `1440×900` + Mobile `390×844` horizontal overflow, runtime errors, secret exposure | **`0` console errors**, **`0` 4xx/5xx browser fetches**, **`0px` overflow (`scrollWidth <= 390`)**, **`0` leaked secrets** | Playwright headless audit + CI security & build gates |
