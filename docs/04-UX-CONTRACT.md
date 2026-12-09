# 04 — Institutional Terminal UX Contract & Dual-Theme Spec (`TailQuant v8.0`)

> **Design North Star:** Bloomberg Dark Terminal (Night / Execution Desk) paired seamlessly with crisp Institutional Research Paper Light Mode (Daylight / IC Memos / PDF Export) — **maximum signal-to-pixel ratio, WCAG 2.1 AA contrast in every component and SVG chart, zero flash-of-unstyled-content (Anti-FOUC), and zero mobile horizontal overflow.**

---

## 1. Information Architecture (`IA v8.0`)

```text
TailQuant Shell (Header: Brand + v8.0 Badge + Telemetry Dots + ThemeToggle [Dark/Light] + Guided Tour + /brief + /methodology)
├── [Tab 1] DEX Backtester       -> Strategy Benchmarks + Unbiased Cohort + 60/40 Walk-Forward + 3×3 Grid + DSR/MinBTL/CF-VaR + Regime Attribution
├── [Tab 2] LP Planner           -> CPMM/CLMM Comparison + Range Vol (Parkinson/GK/Yang-Zhang) + Break-Even σ* + Delta-Hedged Perp Carry + -40% Shock
├── [Tab 3] Execution Auditor    -> 5-Asset Depth Matrix + Almgren-Chriss Frontier + Cross-DEX Dislocation Scanner + Crash-Tail Crypto/RWA Matrix + Net Arb
├── [Tab 4] Wallet Risk & Blink  -> RPC+CG Fusion + Anti-Spoof/Homoglyph Quarantine + HHI/30d β + Solana Blink v2.1.3 Interactive Simulator
├── /brief                       -> Unified /api/brief BFF Executive Risk Memo (Copy MD + Export CSV + Print PDF)
└── /methodology                 -> Peer-Reviewed Equations, Model Boundaries & 58+ Vitest Spec Verification
```

### Header & Mobile `/brief` Polish Spec (`390×844` Bugfix)
- **Header Theme Toggle:** Compact 1-click pill (`Sun` icon + `Light` in Dark mode; `Moon` icon + `Dark` in Light mode) with `aria-label="Toggle color theme"` and `aria-pressed` state, always visible in top utility bar on both Desktop (`1440px`) and Mobile (`390px`) without wrapping awkwardly.
- **`/brief` Mobile Icon Spacing Fix (`LOW` Polish from `v7.0` Audit):** Header identity flex container sets `items-start sm:items-center gap-3` with explicit `shrink-0 mt-0.5 sm:mt-0` on `<Activity className="h-6 w-6 shrink-0 ..." />` so wrapped multi-line mobile titles NEVER clip or crowd the SVG pulse mark at `390px`.

---

## 2. Semantic Dual-Theme Engine (`Anti-FOUC` + `Tailwind CSS v4`)

### 2.1 Pre-Hydration Anti-FOUC Mechanism (`src/app/layout.tsx`)
To guarantee zero light/dark flash on hard navigation or reload without adding external runtime bloat:
1. `<html lang="en" suppressHydrationWarning>` sets default dark class/attribute while blocking `<head>` inline script runs before first paint:
   ```js
   try {
     var saved = localStorage.getItem('tq-theme');
     var prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
     var theme = saved === 'light' || saved === 'dark' ? saved : (prefersLight ? 'light' : 'dark');
     document.documentElement.setAttribute('data-theme', theme);
     document.documentElement.classList.toggle('dark', theme === 'dark');
   } catch (e) {}
   ```
   *(Default preference falls back to `'dark'` institutional terminal when OS has no light preference; explicit user click persists across reloads via `localStorage('tq-theme')` and updates `data-theme` immediately in `0ms`.)*
2. `globals.css` configures Tailwind CSS v4 `@custom-variant dark (&:where([data-theme=dark], [data-theme=dark] *));` + `@theme inline` runtime CSS variable bindings so Tailwind utility classes (`bg-tq-bg`, `bg-tq-surface`, `text-tq-ink`, `border-tq-border`) resolve dynamically without CSS rebuilds.

### 2.2 Semantic Color Token Contract & WCAG 2.1 AA Contrast Matrix (`>= 4.5:1`)

| Token Variable | Dark Mode (`Bloomberg Void`) | Light Mode (`Research Paper`) | Min Contrast Ratio Verified | Semantic Role |
|---|---|---|---|---|
| `--tq-bg` | `#090d16` | `#f8fafc` *(Slate 50 Paper)* | Canvas base | Primary viewport backdrop |
| `--tq-surface` | `#111827` | `#ffffff` *(Pure Sheet)* | Subtle border separation | Primary deck cards & tables |
| `--tq-surface-alt` | `#0b101b` | `#f1f5f9` *(Cool Slate 100)* | Nested visual depth | Chart canvases, form inputs, table nested boxes |
| `--tq-border` | `#1e293b` | `#cbd5e1` *(Slate 300)* | Crisp UI edge (`>= 3:1` structural) | Card, grid, and input hairline borders |
| `--tq-ink` | `#f1f5f9` | `#0f172a` *(Slate 900 Ink)* | Dark `>16:1` · Light `>17:1` | Headlines, table asset symbols, key metrics |
| `--tq-ink-muted` | `#94a3b8` | `#475569` *(Slate 600)* | Dark `6.5:1` · Light `7.1:1` (`AAA`) | Column headers, secondary metadata, formulas |
| `--tq-pos` | `#34d399` | `#047857` *(Emerald 700)* | Dark `10.1:1` · Light `5.4:1` (`AA`) | Net alpha, clears LVR/IL, `#1` depth, positive DSR |
| `--tq-neg` | `#fb7185` | `#be123c` *(Rose 700)* | Dark `7.0:1` · Light `6.3:1` (`AA`) | Loss, drawdown, LVR bleed, `DEAD / DELISTED`, breach halt |
| `--tq-warn` | `#fbbf24` | `#b45309` *(Amber 700)* | Dark `11.0:1` · Light `5.0:1` (`AA`) | Slippage drag, Almgren drift, Anti-Spoof shield, off-hours |
| `--tq-info` | `#22d3ee` | `#0e7490` *(Cyan 700)* | Dark `10.2:1` · Light `5.3:1` (`AA`) | Benchmarks, Yang-Zhang vol, `30d β`, `INJECTED` badges |

---

## 3. Adaptive SVG Charts, Heatmaps & Tooltips in Dual-Theme

All custom components in `src/components/charts/` MUST eliminate hardcoded `#1e293b` grids and `#090d16` tooltip pills in favor of CSS variable strokes/fills or centralized theme helpers in `ChartPrimitives.tsx`:

1. **Gridlines & Zero Baselines (`--tq-chart-grid` / `--tq-chart-axis`):**
   - Horizontal gridlines use `stroke="var(--tq-chart-grid)"` (`#1e293b` Dark / `#e2e8f0` Light — never harsh black bars on white paper).
   - Axis numeric labels use `fill="var(--tq-ink-muted)"` (passing `>= 4.6:1` WCAG AA contrast on BOTH `#0b101b` and `#f1f5f9`!).
2. **Chart Polylines, Drift Cones & Bars:**
   - **Equity & Drawdown:** Net Equity uses `stroke="var(--tq-pos)"` (`#10b981` Dark / `#047857` Light); Gross dashed line uses `var(--tq-ink-muted)`; Survivor illusion uses `var(--tq-warn)`; Underwater drawdown fill uses `rgba(244, 63, 94, 0.24)` Dark vs `rgba(190, 18, 60, 0.16)` Light.
   - **Almgren-Chriss Execution Frontier Pills:** `<rect>` floating value pills bind `fill="var(--tq-surface)"` + `stroke="var(--tq-border)"` and `<text>` binds `fill="var(--tq-ink)"` so labels remain **100% opaque and razor sharp** in Light mode instead of dark smudges!
   - **3×3 Sensitivity & Crash-Tail Correlation Heatmaps:** Cell tint backgrounds (`emerald-500/15` vs `rose-500/15` in Dark; `emerald-100/80` vs `rose-100/80` in Light) pair with `--tq-pos` / `--tq-neg` text (`>= 5.0:1` contrast across all 9 / `7×7` cells).
3. **Floating Tooltips (`QuantTooltip.tsx`) & Print PDF Parity:**
   - Tooltip popovers bind `bg-[var(--tq-surface)] border-[var(--tq-border)] text-[var(--tq-ink)] shadow-xl` with `<FloatingArrow fill="var(--tq-surface)" stroke="var(--tq-border)" />`.
   - **`@media print`:** Automatically forces `:root` light-paper token overrides when printing from Dark Mode, guaranteeing spotless ink-on-white printouts without writing duplicate CSS rules.

---

## 4. Quantitative Typography, Numerics & Safety Invariants (Retained & Enforced)

1. **`tabular-nums` (`.font-mono-num`)** mandatory on every number, price, bps, HHI, DSR, MinBTL, Volatility, Correlation, Beta, and trade timestamp.
2. **Lowercase Greek Symbols (`β`, `σ`, `σ*`, `ρ`, `γ`):** Containers ALWAYS keep mathematical Greek symbols inside `normal-case` spans (`textTransform: 'none'`).
3. **Zero Signed-Zero (`-0.00%` / `-$0.00`)** & **`whitespace-nowrap`** on signed numbers (`±$...`).
4. **No Literal Markdown Backticks (`/...`)** in JSX prose — always semantic `<code>` styled with `--tq-surface-alt`.
5. **No Zombie Metrics Under Errors** + client Base58 pre-validation (`0` browser console 400 noise).
