# 01 — Product Requirements Document (`TailQuant v9.1`)

> **Document Status:** Round #3 Re-Hearing Remediation & Institutional Desk Spec (`v9.0 -> v9.1`)  
> **Target Bar:** Remediate every Blocker, Major & Minor defect identified in Mock Judge Hearing #2 (`89/100 -> >= 96/100`), eliminating cross-asset perp basis contamination (`JUP/BONK`), `#1 SOL` matrix TVL `$0` flakiness, mobile `390px` touch/header/methodology/wallet defects, loading official CoinGecko/GeckoTerminal SVG combination marks, and rendering `Sign & Send` CTA pre-connect.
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
| **Core `v9.1` Remediation & UX Continuity** | 6. **Monotonic Realizable-Exit Wallet Stress Testing (`0 <= Post <= True Exit <= Paper NAV`):** Unify `risk-engine.ts` and `stress.ts` exit-impact formula with `drawdownVsExitUsd`.<br>7. **Cross-Asset Perp Basis Sanity Guard + `1000x` Normalization & Matrix Pool TVL Fallback:** Isolate SOL benchmark spot away from altcoin spot prices (`JUP`/`BONK`), validate `[0.5, 2.0]` ratio, and backstop `#1 SOL` TVL via `getTokenPools`/`discovery` + 300s cache.<br>8. **Zero Silent Clamping, Signed Currency Safety & Cohort Carry-Forward:** Inline bounds validator (`parseBoundedNumber`), zero `+-$`, and calendar-timestamp carry-forward through latest active candle.<br>9. **Mobile `390×844` `<= 115px` Header, Full `44px` Touch Targets Across All Pages, Official SVG Combination Marks (`public/brand/*.svg`), Pre-Connect `Sign & Send` CTA & 60s Cross-Desk Handoffs** (`Tab 1 -> Tab 2/3`, `Tab 4 -> Tab 3`, `/brief -> Tab 1..4`). | Fixes every institutional credibility and mobile usability defect cleanly ahead of final submission. |
| **Explicit Non-Goals (Preserved)** | - **NO Custodial Keys** (optional browser Wallet Standard connection for client-side signing only)<br>- **NO Synthetic / Mock Data Injection on Upstream Outages**<br>- **NO Multi-Chain Dilution Beyond Solana + Global RWA/Perp Reference Benchmarks** | Protects non-custodial security and deterministic integrity. |

---

## 4. Measurable Success Metrics (`v8.0` SLIs / SLOs)

| Metric Category | Target Bar | Verification Method |
|---|---|---|
| **Statistical & Econometric Invariants** | **100% pass rate (`>= 58` Vitest specs):** Exact DSR `[0,1]`, MinBTL monotonicity in $N$, Maillard `mVaR <= mES`, `Yang-Zhang` variance decomposition, exact Break-Even $\sigma^*$, symmetric correlation matrix $\rho_{ii} = 1, |\rho_{ij}| \le 1$, deterministic Bootstrap parity | `npm run check:arch` (`vitest run`) |
| **Mechanical Architecture Integrity** | **`0` ESLint errors (`<= 300` non-blank/non-comment LOC/file, `0` bypasses)**, **`0` Dependency Cruiser violations** across domain/adapters/services/features | `npm run check:arch` |
| **Accessibility & Theme Fidelity** | **`>= 4.5:1` WCAG AA text/numeric contrast** and clear SVG stroke/pill separation in BOTH `data-theme="dark"` and `data-theme="light"`; **0ms FOUC** on reload; `scrollWidth <= 390` at `390×844` on `/`, Tabs 1–4, `/brief`, `/methodology` in BOTH themes | Playwright automated dual-theme (`dark` + `light`) DOM/SVG contrast & viewport audit |
| **API Quota & Performance** | Full `v8.0` workspace + `/api/correlation` adds `<= 5` unique CoinGecko OHLCV calls when cold (cached 180s) -> stays `< 180K credits/mo` at `1,000 DAU` with Redis; cached route `p50 < 25ms` | Telemetry counters + live API verification script |
