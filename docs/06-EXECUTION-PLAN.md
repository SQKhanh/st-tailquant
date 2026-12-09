# 06 — Atomic Spec-Driven Execution Plan (`TailQuant v7.0`)

> **Harness Engineering Mandate:** Refactor iteratively across **5 atomic verified slices** constrained by ESLint `max-lines <= 300` (non-blank, non-comment, **zero `eslint-disable` bypasses**), `.dependency-cruiser.cjs` unidirectional boundaries, strict TypeScript (`tsc --noEmit`), and deterministic Vitest mathematical proofs.

---

## Target Directory Blueprint

- `src/domain/`: Pure zero-I/O financial mathematics & shared models (`shared/`, `backtest/`, `lp/`, `execution/`, `portfolio/`, `export/`). Zero `react`, `next`, `adapters`, `services`, `features`, or `components` imports.
- `src/adapters/`: External HTTP/RPC clients (`coingecko/`, `solana-rpc.ts`, `jupiter.ts`, `cache/`). Imports ONLY `domain/shared/*`. Zero module-global runtime mutations.
- `src/services/`: Business orchestration + structured telemetry (`pools`, `backtest`, `lp`, `execution`, `matrix`, `wallet-audit`, `brief` BFF).
- `src/features/` + `src/components/charts/` + `src/components/ui/`: Modular React views (`<= 300` LOC each) importing only `components`, `features`, `domain/shared`, and `domain/**/types`. Never import `adapters` or `services`.
- `src/app/`: Thin Next.js App Router pages & `/api/*` HTTP endpoints (`<= 120` LOC each).

---

## 5 Atomic Slices (1 Slice = Test-Green Verified Commit)

| Slice | Scope & Deliverables | Mechanical Verification Gate |
|---|---|---|
| **Slice 1** | **Docs + Harness + Pure `src/domain/` + Quant Upgrades:**<br>1. Commit `docs/01..06`, `.dependency-cruiser.cjs`, ESLint `max-lines: 300`, `check:arch` script.<br>2. Decompose domain math into `src/domain/{shared,backtest,lp,execution,portfolio,export}` (`<= 280` LOC/file).<br>3. Add **Walk-Forward `60/40` IS/OOS Split + Parameter Sensitivity Grid**, **Continuous First-Passage Breach (`Reflection Principle`) + explicit LVR bleed**, **Executable RWA Net Arb Spread**, and **Greek Unicode Confusable Filter** (`MASΚ`, `LΑΥER`).<br>4. Lock all `12+` invariants in Vitest; add thin temporary bridges in `src/lib/*` so existing callers build cleanly while migrating. | `npx eslint src/domain` (`0` errors)<br>`npx depcruise src/domain --config .dependency-cruiser.cjs` (`0` violations)<br>`npx tsc --noEmit` (`0` errors)<br>`npm test` (`100%` pass) |
| **Slice 2** | **Adapters, CacheStore (`LRU + Upstash Redis`), Zero Inversion:**<br>1. Split `coingecko.ts` (`783` LOC) into `src/adapters/coingecko/{client,pools,inactive-cohort,tokens-rwa,wallet-pnl}.ts` + pure `solana-rpc.ts` & `jupiter.ts` (`<= 280` LOC/file).<br>2. Fix layer inversion (`coingecko` uses `domain/shared/ohlcv.ts` & `domain/shared/anomaly.ts`) & eliminate `SOLANA_RWA_MINTS` mutation.<br>3. Implement `CacheStore` + `RateLimiter` (`Bounded LRU 1,000 keys + 15m stale-on-error + single-flight` default, plus `UpstashRedisCacheStore` auto-enabled via env vars in `.env.example`).<br>4. Add CDN `Cache-Control: s-maxage=30, stale-while-revalidate=120` headers on shared read routes. | `npx eslint src/domain src/adapters`<br>`npx depcruise src/domain src/adapters --config .dependency-cruiser.cjs`<br>`npx tsc --noEmit`<br>`npm test` |
| **Slice 3** | **Services Layer, Unified `GET /api/brief` BFF & Structured Telemetry:**<br>1. Extract `src/services/{telemetry,pools,backtest,lp,execution,matrix,wallet-audit,brief}.service.ts` (`<= 280` LOC/file).<br>2. Shrink all `/api/*` handlers into pure HTTP validation + telemetry envelopes (`<= 120` LOC/file).<br>3. Deliver unified `GET /api/brief` BFF eliminating the 6-request waterfall (`~45–55 -> <= 20` cold CoinGecko calls). | `npx eslint src/domain src/adapters src/services src/app/api`<br>`npx depcruise src --config .dependency-cruiser.cjs`<br>`npx tsc --noEmit`<br>`npm test` |
| **Slice 4** | **UI God-File Surgery + Remove `driver.js` + `v7.0` Quant UX:**<br>1. Decompose `BacktesterTab`, `ExecutionTab`, `WalletRiskTab`, `LpPlannerTab`, `QuantCharts`, `brief/page.tsx` (`<= 280` LOC/file) with shared `MetricCard`, `ErrorBanner`, `ChartPrimitives`.<br>2. Uninstall `driver.js`, remove `QuickTourController.tsx` & 70 lines of `globals.css` overrides; add 0-dependency inline Guided Walkthrough bar.<br>3. Wire **Walk-Forward IS/OOS + Sensitivity Grid** UI, **First-Passage + LVR** cards, **RWA Net Arb Spread**, and single `/api/brief` fetch.<br>4. Delete temporary `src/lib/*` shims. | **FULL GLOBAL GATE:**<br>`npm run check:arch` = **`exit 0`**<br>`npm run build` = **`exit 0`**<br>Playwright Desktop `1440×900` + Mobile `390×844` = **`0` errors, `0px` overflow** |
| **Slice 5** | **Living Docs Sync, Screenshots, Audit & Final Push:**<br>1. Sync `docs/01..06`, `/methodology`, `README.md` (with index table to `docs/01..05`), `NOTES.md`, version badge `v7.0`.<br>2. Re-run `npm run check:arch`, `npm run build`, live API + Playwright checks, clean secret scan, stop port `3002`, commit as `KhánhDz <vichuyen.123@gmail.com>`, push `origin/main`. | Full Gate + Clean Push + Coordinator Sign-off |

---

## Completion Status (`TailQuant v7.0` Verified)

- **All 5 Slices Completed & Verified:** Zero circular or cross-layer dependency violations (`npx depcruise src --config .dependency-cruiser.cjs`: `114 modules, 409 dependencies cruised, 0 violations`), ESLint `max-lines <= 300` enforced globally with **0** `eslint-disable` bypasses, strict TypeScript (`tsc --noEmit`: `0` errors), **39/39 Vitest specs** across 4 suites, `next build` clean across 16 routes, live Red-Team API audit (`/api/brief` BFF + all endpoints), and Playwright Desktop `1440×900` + Mobile `390×844` (`0` console/page/unexpected network errors, `0px` horizontal overflow).
