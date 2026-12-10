# 01 — Product Requirements Document (`TailQuant v12.0`)

> **Document Status:** Wave 1 Production Quant Upgrades (`v11.1.1 -> v12.0`)  
> **Target Bar:** Keep strict 4-Desk IA (`0` 5th tab, `0` custodial keys, `<= 300 LOC/file`) while adding 3 institutional capabilities: (1) **Realized Execution-Quality Forensics** (`Implementation Shortfall` vs live CoinGecko 1m/1h OHLCV arrival prices across real wallet swap history + TWAP counter-factual savings + `resolveMatrixPoolDepth(..., signal)`), (2) **Empirical Historical LP Path Replay & Efficient Range-Width Frontier** (`7d/30d` hourly path replay + `±2%/±5%/±10%/±20%/Full-Range` net frontier on pair-ratio candles), and (3) **Bookmarkable Quant Permalinks** (strictly validated URL state serialization + `Copy Permalink` across Desks 1–4).
> **Root Lens:** *"The numbers must be right and the risk visible. You don't need to show profits. Are the numbers right, and is the risk handled?"*

---

## 1. The Root Problem & `v8.0` Quantitative Frontier Mandate

`TailQuant v7.0` eliminated structural God-files, added `60/40` Walk-Forward IS/OOS splits, `3×3` Parameter Stability grids, Continuous Reflection Principle First-Passage Barrier Probabilities, explicit LVR separation, Executable RWA Net Arb spreads, and a unified `/api/brief` BFF.

Yet deeper econometric scrutiny reveals **four institutional-grade blind spots** that still separate a strong hackathon terminal from a publication-grade quantitative desk:

1. **Backtest Statistical Significance & Gaussian Tail Underestimation:**
   - Standard Sharpe Ratios and raw historical percentiles fail to penalize **multiple testing selection bias** (`27+` effective strategy/grid variants tested across short 7d/90d crypto samples) and **fat-tailed negative skewness** where parametric normality vastly understates `99%` crash risk.
   - `v8.0` introduces **Deflated Sharpe Ratio (`DSR`)** & **Minimum Backtest Length (`MinBTL`)** (*Bailey & López de Prado 2014*), **Cornish-Fisher Modified VaR/CVaR** (*Boudt, Peterson & Croux 2008*) guarded by **Maillard (`2018`) Domain Monotonicity + Deterministic Bootstrap Confidence Intervals**, and **Regime-Conditional Attribution** (`Trending / Mean-Reverting / High-Vol Crash`).
2. **Low-Efficiency Volatility & Unhedged LP Carry Blindness:**
   - Close-to-close hourly volatility ignores intra-bar range information (`O/H/L/C`) readily present in CoinGecko OHLCV feeds, losing `5×–14×` statistical estimation efficiency. Meanwhile, showing LVR without solving for **Break-Even Volatility $\sigma^*$** or integrating live perp funding leaves delta-hedged LPs blind to true carry sustainability.
   - `v8.0` implements **Parkinson (`1980`)**, **Garman-Klass (`1980`)**, and **Yang-Zhang (`2000`)** estimators side-by-side with Close-to-Close, computes **Break-Even Volatility $\sigma^*$** (*Milionis et al. 2022–2023*), and models **Delta-Hedged LP Net Carry = Fee APR − LVR − Rebalance Drag ± Perp Funding Carry** fed live from CoinGecko `/derivatives`.
3. **Portfolio Diversification Illusion & Multi-DEX Spread Mirage:**
   - Naive risk desks assume tokenized US stocks (`NVDAx`, `TSLAx`, `GOOGLx`) automatically diversify Solana drawdowns and treat multi-DEX quote discrepancies as free arbitrage.
   - `v8.0` delivers an **Empirical Crypto vs RWA Correlation & Crash-Tail Dependence Matrix** (comparing full-sample Pearson/Spearman $\rho$ against conditional worst-decile/down-SOL crash correlation $\rho_{\text{crash}}$) plus a **Cross-DEX Pool Dislocation Scanner (`Orca` vs `Raydium` vs `Meteora`)** netting explicit pool fees, size impact, and Solana priority fees.
4. **Single-Theme Ergonomics & Print/Daylight Readability Gap:**
   - Traders and risk officers switch between dark execution terminals at night and bright institutional research desks / daylight meetings / printed investment committee PDFs. Hardcoded `#090d16` Tailwind classes break seamless light-paper reading and print-to-PDF parity.
   - `v8.0` architects a first-class **Dual-Theme Design System (Dark Bloomberg Terminal + Light Institutional Research Paper)** built on semantic CSS variables, blocking **Anti-FOUC** pre-hydration detection, **WCAG 2.1 AA (`>= 4.5:1`)** chart/table ink ratios, 1-click Header theme switching on `1440px` & `390px`, and tightened Mobile `/brief` header icon spacing.

---

## 2. Core Jobs-to-be-Done (`v8.0` Upgrades Added to `v7.0` Baseline)

- **JTBD-1 (Hypothesis Falsification & Regime Attribution):** *"Prove statistically whether my backtested DEX rule clears Bailey-López de Prado `DSR >= 0.95` across `MinBTL` bar count, how its PnL behaves during High-Vol Crashes vs Trending regimes, and how far Cornish-Fisher Fat-Tail VaR exceeds Gaussian VaR."*
- **JTBD-2 (Range Volatility Precision & Hedged LP Carry):** *"Replace noisy Close-to-Close volatility with 14× more efficient Yang-Zhang / Garman-Klass range estimates, tell me the exact Break-Even Volatility $\sigma^*$ threshold above which my CLMM bleeds money, and simulate a 50% perp-hedged LP carry profile using live funding rates."*
- **JTBD-3 (Crash-Tail Diversification & Cross-DEX Arbitrage):** *"Quantify on live 90d CoinGecko OHLCV whether `NVDAx`/`TSLAx` hold low correlation when `SOL` drops sharply (unlike `WIF`/`BONK`), and check Orca vs Raydium vs Meteora price dislocations after DEX fees and $5K depth impact."*
- **JTBD-4 (Daylight Institutional Readability & IC Print Polish):** *"Toggle cleanly between Dark Terminal and Light Research Paper modes with zero flash-of-unstyled-content, crisp WCAG AA charts/heatmaps, and spotless `/brief` mobile/PDF output."*

---

## 3. Scope Matrix (`v8.0`)

| Tier | Scope Items | Rationale |
|---|---|---|
| **Core `v8.0` Quant Upgrades** | 1. **`DSR`, `MinBTL`, `Cornish-Fisher` + Maillard Guard, Seeded Bootstrap CIs & Regime Attribution** inside `src/domain/backtest/statistics.ts` & Backtester UI<br>2. **Range Volatility Suite (`Parkinson`, `Garman-Klass`, `Yang-Zhang`) + Break-Even $\sigma^*$ + Delta-Hedged Perp Carry** inside `src/domain/shared/volatility.ts`, `src/domain/lp/carry-hedging.ts` & LP Lab UI<br>3. **Cross-Asset Correlation & Downside Tail-Dependence Matrix (`SOL/JUP/WIF/BONK` vs `NVDAx/TSLAx/GOOGLx`) + Cross-DEX Dislocation Scanner** inside `src/domain/portfolio/correlation.ts`, `src/domain/execution/cross-dex.ts`, `/api/correlation` & Tab 3/4 UI | Elevates mathematical defense from strong empirical heuristics to peer-reviewed institutional econometrics while staying **100% deterministic in pure TS** and inside CoinGecko Analyst rate limits. |
| **Core `v8.0` UX & Harness Upgrades** | 4. **Semantic Dual-Theme Engine (`Dark Void` <-> `Light Paper`)** with blocking Anti-FOUC script, `localStorage` + `prefers-color-scheme`, WCAG AA SVG chart/heatmap palettes, 1-click Header toggle, and Mobile `/brief` icon alignment polish<br>5. Strict retention of **`npm run check:arch`** (`max-lines <= 300`, `0` Dependency Cruiser errors, `0` TS/ESLint errors) | Guarantees institutional presentation without bloating client bundle size or violating architectural boundaries. |
| **Core `v10.0` Integrity, Fault Tolerance & Hardening** | 10. **Whale `150`-Token Parity + Graceful RPC Fallback + Boudt `mES` + Active CLMM Dilution + 6-Strategy VWAP Backtester:** Evaluate all 150 accounts in stress/buckets/NAV (`SOL -30% + 2x Freeze` Scenario 2), eliminate double-concentration `2,323% APR`, prevent `cfModifiedCvar99Pct` collapse, unify `selectCanonicalPoolsForMint`, and enforce `Content-Security-Policy`, LRU rate-limiter eviction & Blink origin allowlist. | Eliminates silent tail truncation, inflated yields, RPC/Jupiter failure blindspots, and HTTP/host spoofing risks. |
| **Core `v12.0` Wave 1 Quant Upgrades** | 11. **Realized Execution-Quality Forensics (`src/domain/execution/forensics.ts`, `/api/wallet/forensics`):** Live wallet swap audit (`AW4j...` vs `0`-swap institutional vaults) computing exact Implementation Shortfall (`$` & mean/median bps) vs CoinGecko 1m/1h arrival OHLCV, Worst-5 Fills, Venue/Pair attribution & counterfactual `4×/10×` TWAP savings (`<= 8.8s` hard SLA).<br>12. **Empirical LP Path Replay & Range-Width Frontier (`src/domain/lp/path-replay.ts`):** `7d/30d` pair-ratio hourly path replay computing realized time-in-range %, rebalance trigger count, earned fees vs realized IL vs rebalance cost, plus `±2%/±5%/±10%/±20%/Full-Range` Net Frontier optimization.<br>13. **Bookmarkable Quant Permalinks (`src/domain/shared/permalink.ts`):** Schema-validated URL serialization across all 4 Desks + 1-click `Copy Permalink` (anti-XSS/NaN/Infinity/invalid-Base58 guard). | Grounds theoretical slippage/LVR/range models directly against observed historical fills and empirical pool trajectories while making every institutional desk state shareable via URL. |
| **Explicit Non-Goals (Preserved)** | - **NO Custodial Keys** (optional browser Wallet Standard connection for client-side signing only)<br>- **NO Synthetic / Mock Data Injection on Upstream Outages**<br>- **NO Multi-Chain Dilution Beyond Solana + Global RWA/Perp Reference Benchmarks** | Protects non-custodial security and deterministic integrity. |

---

## 4. Measurable Success Metrics (`v8.0` SLIs / SLOs)

| Metric Category | Target Bar | Verification Method |
|---|---|---|
| **Statistical & Econometric Invariants** | **100% pass rate (`>= 58` Vitest specs):** Exact DSR `[0,1]`, MinBTL monotonicity in $N$, Maillard `mVaR <= mES`, `Yang-Zhang` variance decomposition, exact Break-Even $\sigma^*$, symmetric correlation matrix $\rho_{ii} = 1, |\rho_{ij}| \le 1$, deterministic Bootstrap parity | `npm run check:arch` (`vitest run`) |
| **Mechanical Architecture Integrity** | **`0` ESLint errors (`<= 300` non-blank/non-comment LOC/file, `0` bypasses)**, **`0` Dependency Cruiser violations** across domain/adapters/services/features | `npm run check:arch` |
| **Accessibility & Theme Fidelity** | **`>= 4.5:1` WCAG AA text/numeric contrast** and clear SVG stroke/pill separation in BOTH `data-theme="dark"` and `data-theme="light"`; **0ms FOUC** on reload; `scrollWidth <= 390` at `390×844` on `/`, Tabs 1–4, `/brief`, `/methodology` in BOTH themes | Playwright automated dual-theme (`dark` + `light`) DOM/SVG contrast & viewport audit |
| **API Quota & Performance** | Full `v8.0` workspace + `/api/correlation` adds `<= 5` unique CoinGecko OHLCV calls when cold (cached 180s) -> stays `< 180K credits/mo` at `1,000 DAU` with Redis; cached route `p50 < 25ms` | Telemetry counters + live API verification script |
