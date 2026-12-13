# 04 — Institutional Workstation UX Contract & Dual-Theme Spec (`TailQuant v13.2`)

> **Design North Star:** **Carbon Obsidian** Dark Workstation (`#07090c` / `#0d1117` with `#10e0a8` Acid Mint single accent, **strict default on first load regardless of OS light mode**) paired with **Alabaster Financial Paper** Light Mode (`#f6f7f9` / `#ffffff` with `#047857`) — **`IBM Plex Sans` tabular `.tnum` + `IBM Plex Mono` strictly scoped to `.tq-code` addresses/formulas, zero AI-slop signals (`kill_ai_slop_scan` = `0/0`), interactive TradingView `lightweight-charts` `<canvas>` visuals (`fitContent`, wheel zoom, live `0ms` CLMM barrier lines), `<= 84px` desktop sticky header (`>= 44px` mobile tap targets), official SVG Combination Marks (`public/brand/*.svg`), zero silent clamping, pre-connect `Sign & Send` CTA, and 60s Cross-Desk Handoffs.**

---

## 1. Information Architecture (`IA v13.2`)

```text
TailQuant Shell (Unified Top Bar: Architectural SVG Mark + v13.2 + Flat Telemetry + Segmented Hairline Tabs + MarketPulseRibbon)
├── [Tab 1] DEX Backtester       -> Compact Cohort Controls + 8/4 Hero Stage (TradingView Equity/Underwater Canvas + KPI Rail) + Signal Markers + Walk-Forward + DSR/CF-mVaR
├── [Tab 2] LP Planner           -> Controls + 8/4 Hero Stage (TradingView Live 720h Pair-Ratio Path Replay w/ 0ms Sliding Lower/Upper Price Lines) + IL Curve + Yang-Zhang/σ* + Frontier
├── [Tab 3] Execution Auditor    -> 5-Asset Depth Matrix + Headline Verdict KPIs + Slippage/Almgren-Chriss Frontier + Cash-and-Carry Scanner + Lazy Q25 RWA Correlation
├── [Tab 4] Wallet Risk & Blink  -> Anti-Spoof Quarantine + Paper vs True Exit KPIs + 1–3 Wallet Treasury Rollup + Custom Stress Sliders + Execution Forensics + Blink Builder
├── /brief                       -> Unified /api/brief Memo + Direct Deep-Link Handoffs (`/?tab=...`)
└── /methodology                 -> Equations, Risk Boundaries & Unit Spec Verification (`v13.2`)
```

### Header, Tap Target (`WCAG 2.5.5`), Keyboard Shortcuts & Zero-Slop Rules (`v13.2`)
- **Multi-Viewport Layout (`320×568` to `1440×900`):** Consolidated 2-row sticky command header (`~82px` desktop) + slim `MarketPulseRibbon` inside `<main>` holding `Synced Xs ago` (`data-testid="freshness-clock"`), quick asset audit shortcuts (`PRESET_TOKENS`), `Sync Now R`, `Auto-Refresh (30s): OFF`, and `?` shortcuts trigger; **`48/48`** checks (`6` viewports × `Dark/Light` × `4` tabs) keep `right <= vw`, `scrollWidth === vw`, `overflow-x-clip`, and `>= 44px` touch targets on `<= 768px`.
- **Keyboard Shortcuts (`TailQuantTerminal.tsx`):** `1–4` switch Desks, `/` focuses the active Desk's primary search/mint/wallet input, `R` refreshes the active Desk, `E` exports CSV/JSON Audit Bundle, and `?` toggles the shortcut reference modal cleanly.
- **Zero-Slop Craftsmanship:** `node kill_ai_slop_scan.mjs src` verifies **0 slop hits across all 35 anti-pattern groups** (no Inter font, no `uppercase tracking-wider` kickers, no glowing halo dots, no `amber/rose/emerald` tinted card boxes, no `rounded-xl`/`rounded-full` nesting mismatches, no `<circle r>` SVG blobs, and `.tq-code` monospace reserved strictly for Base58 pubkeys, mints, signatures, formulas & keyboard badges).

---

## 2. Semantic Dual-Theme Engine (`Anti-FOUC` + `Tailwind CSS v4`)

### 2.1 Pre-Hydration Anti-FOUC Mechanism (`src/app/layout.tsx`)
1. `<html lang="en" suppressHydrationWarning>` sets default dark class/attribute while nonce+SHA256 `ANTI_FOUC_SCRIPT` applies `localStorage('tq-theme') === 'light' ? 'light' : 'dark'` prior to first paint.
2. `globals.css` binds Tailwind CSS v4 `@theme inline` tokens (`--color-tq-*`) to CSS custom properties so React components AND **TradingView `lightweight-charts` `<canvas>` charts** react instantaneously in `0ms` via `useChartThemePalette()` (`useSyncExternalStore` + `MutationObserver` on `data-theme`) with zero synchronous `setState` in `useEffect`.

### 2.2 Semantic Color Token Contract (`Carbon Obsidian` ↔ `Alabaster Paper`)

| Token Variable | Dark Mode (`Carbon Obsidian`) | Light Mode (`Alabaster Paper`) | Semantic Role |
|---|---|---|---|
| `--tq-bg` | `#07090c` | `#f6f7f9` | Primary viewport backdrop |
| `--tq-surface` | `#0d1117` | `#ffffff` | Primary desk panels & tables |
| `--tq-surface-alt` | `#090c10` | `#eff2f6` | Recessed chart canvases & table headers |
| `--tq-elevated` | `#141b23` | `#e5eaf0` | Interactive hover states |
| `--tq-border` | `#1f2835` | `#d7dde5` | `1px` crisp architectural dividers |
| `--tq-accent` | `#10e0a8` *(Acid Mint)* | `#047857` *(Deep Mint)* | Active Desk underline, primary CTA, CLMM Upper line |
| `--tq-ink` / `--tq-ink-strong` | `#e6edf3` / `#ffffff` | `#111827` / `#030712` | High-contrast prose & display numbers (`IBM Plex Sans`) |
| `--tq-muted` | `#8b949e` | `#4b5563` | Column headers & subtitles |
| `--tq-pos` / `--tq-neg` / `--tq-warn` / `--tq-info` | `#10e0a8` / `#f43f5e` / `#eab308` / `#38bdf8` | `#047857` / `#be123c` / `#a16207` / `#0369a1` | Semantic P&L, drawdown/breach, drag/warning, benchmark series |

---

## 3. Interactive TradingView `lightweight-charts@5.4.0` Canvases & Safety Invariants
1. **Strict CSP Canvas Isolation (`src/components/charts/tvTheme.ts`):** Pure HTML5 `<canvas>` rendering with `attributionLogo: false`, strict monotonic ascending `UTCTimestamp` normalization via `for` loops (zero React Compiler closure mutation warnings), `Fit` zoom-reset triggers, wheel zoom, crosshair HUDs, and clean `chart.remove()` on unmount.
2. **Tabular Numerals & Greek Integrity:** `.tnum` (`font-variant-numeric: tabular-nums`) on `IBM Plex Sans` across all numeric columns and KPIs; lowercase mathematical Greek (`β`, `σ`, `σ*`, `ρ`, `γ`); zero signed-zero (`-$0.00`/`-0.00%`); no literal markdown backticks in JSX; client Base58 pre-validation.

## Mobile desk controls

The mint input and Load Mint share a dedicated row on phones. Export and refresh wrap independently. The sampled-pool table becomes expandable rows below the desktop breakpoint. Wide data tables keep their identifying column visible and support keyboard scrolling.
