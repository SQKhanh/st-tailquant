# 06 — Atomic Spec-Driven Execution Plan (`TailQuant v8.0`)

> **Harness Engineering Mandate:** Build **`TailQuant v8.0`** in **5 atomic TDD-verified slices** keeping every single `src/**/*.{ts,tsx}` file (excluding tests) **`<= 300` non-blank/non-comment lines with ZERO `eslint-disable` bypasses**, unidirectional boundaries enforced by `.dependency-cruiser.cjs`, and **`npm run check:arch`** = **`exit 0`** at every slice boundary.  
> **Code Freeze Note:** This document defines the approved execution blueprint for `v8.0`; implementation starts **only after Coordinator Tổng & Owner sign-off**.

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
| **Slice 1** | **Pure Domain Frontier (`DSR`, `CF-mVaR`, `Yang-Zhang Vol`, `Break-Even σ*`, `Tail Correlation`, `Cross-DEX Net Arb`):**<br>1. Create `src/domain/backtest/statistics.ts`, `src/domain/shared/volatility.ts`, `src/domain/lp/carry-hedging.ts`, `src/domain/portfolio/correlation.ts`, `src/domain/execution/cross-dex.ts` (all `<= 240` LOC, zero external/framework imports).<br>2. Lock **Invariants 18–25** (Section 3 of `docs/03-ARCHITECTURE.md`) inside deterministic Vitest specs (`src/domain/quant-v8.test.ts` — adding `>= 18` new statistical/econometric assertions).<br>3. Verify mathematical monotonicity, Maillard fallback, zero NaN edge cases, and seeded Bootstrap parity. | `npx eslint src/domain`<br>`npx depcruise src/domain --config .dependency-cruiser.cjs`<br>`npx tsc --noEmit`<br>`npm test` (`>= 57` passing) |
| **Slice 2** | **Services Wiring & New `GET /api/correlation` Endpoint (Zero Quota Bloat):**<br>1. Enrich `backtest.service.ts` (`statistics`, `regimes` using shared domain math cleanly), `lp.service.ts` (`volEstimators`, `hedgedCarry` reusing `60s` cached `getDerivativesTickers`), `execution.service.ts` (`dislocations` reusing `getTokenPools`), and `brief.service.ts` summary telemetry.<br>2. Add `src/services/correlation.service.ts` + thin `src/app/api/correlation/route.ts` (`<= 60` LOC, `s-maxage=60, swr=240`, structured JSON telemetry, Base58/bounded params).<br>3. Add `src/services/correlation.service.test.ts` validating partial OHLCV failures & zero secret leakage. | `npx eslint src/domain src/adapters src/services src/app/api`<br>`npx depcruise src --config .dependency-cruiser.cjs`<br>`npx tsc --noEmit`<br>`npm test` (`100%` pass) |
| **Slice 3** | **Dual-Theme Engine (`Dark Void` ↔ `Light Paper`) + Anti-FOUC + WCAG AA SVG Charts:**<br>1. Implement semantic `--tq-*` CSS variables + `@theme inline` + `@custom-variant dark` + `@media print` in `src/app/globals.css`.<br>2. Add blocking pre-hydration Anti-FOUC script in `src/app/layout.tsx` (`suppressHydrationWarning`) + `ThemeToggle` (`localStorage` + `prefers-color-scheme`) cleanly inside `TailQuantTerminal.tsx` & `/brief` header (`390px` icon spacing polish fixed cleanly).<br>3. Migrate all shared UI cards, tables, tooltips (`FloatingArrow` CSS vars), heatmaps, and all 5 SVG charts (`src/components/charts/*`) from hardcoded hex colors to adaptive `--tq-*` WCAG AA variables (`>= 4.5:1` verified in both themes). | `npm run check:arch` (`0` errors, `<= 300` LOC)<br>`npm run build` (`0` errors)<br>Contrast & visual check in Dark + Light |
| **Slice 4** | **`v8.0` Quantitative UI Panels (`<= 240` LOC/Component):**<br>1. Add `StatsAndRegimePanel.tsx` in Tab 1 (`DSR`, `MinBTL`, `Gaussian vs Cornish-Fisher vs Historical CVaR`, `Bootstrap 95% CI`, Regime PnL breakdown).<br>2. Add `VolatilityAndCarryPanel.tsx` in Tab 2 (`C2C vs Parkinson vs GK vs Yang-Zhang`, `Break-Even σ* Buffer`, `Delta-Hedged Perp Carry`).<br>3. Add `CrossDexDislocationPanel.tsx` & `CorrelationMatrixPanel.tsx` (7×7 / Crash-Tail Matrix Heatmap) in Tab 3 / Tab 4.<br>4. Add concise `v8.0` frontier metrics into `BriefSections.tsx` & `briefExport.ts` without cluttering mobile screens. | **FULL GLOBAL GATE:**<br>`npm run check:arch` = **`exit 0`**<br>`npm run build` = **`exit 0`** |
| **Slice 5** | **Living Verification (`Dark + Light`), Docs/Methodology Sync, Security Scan & Release:**<br>1. Sync `/methodology`, `README.md`, `v8.0` version badges (`layout.tsx`, `TailQuantTerminal`, OG images), `NOTES.md`, and `docs/06-EXECUTION-PLAN.md` completion log.<br>2. Run full live API suite (`red_team_api.mjs` extended for `/api/correlation` + `DSR`/`CF`/`YZ`/`σ*`) + Playwright audit across **BOTH Dark & Light themes** at `1440×900` & `390×844` (`0` console/page/network errors, `scrollWidth <= 390`), visually inspect Dark & Light screenshots.<br>3. Confirm secret scan `CLEAN`, port `3002` stopped (`0` processes), push `origin/main` as `KhánhDz <vichuyen.123@gmail.com>`. | Full Gate + Clean Push + Coordinator Audit |
