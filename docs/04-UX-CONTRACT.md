# 04 — Institutional Terminal UX Contract & Dual-Theme Spec (`TailQuant v12.1`)

> **Design North Star:** Bloomberg Dark Terminal (Night / Execution Desk, **strict default on first load regardless of OS light mode**) paired with Institutional Research Paper Light Mode — **WCAG 2.1 AA contrast, `<= 115px` Mobile Header with `>= 44px` tap targets everywhere, official SVG Combination Marks (`public/brand/*.svg`), zero silent input clamping, pre-connect `Sign & Send` CTA, and 60s Cross-Desk Handoffs.**

---

## 1. Information Architecture (`IA v12.1`)

```text
TailQuant Shell (Header: Brand + v12.1 + Freshness/Auto-Refresh(30s) + ShortcutBadge(?) + ThemeToggle + /brief + /methodology · 48/48 6-Viewport Clean)
├── [Tab 1] DEX Backtester       -> Strategy/Cohort + Saved Presets + Permalink + Unified Audit Bundle JSON + DSR/CF-VaR
├── [Tab 2] LP Planner           -> Strict >= $100 Guard + Permalink + Empirical Path Replay & Range-Width Frontier + CPMM/CLMM Shock
├── [Tab 3] Execution Auditor    -> 5-Asset Depth Matrix + Cash-and-Carry Net Yield Scanner + Multi-DEX Dislocation + Lazy RWA Correlation
├── [Tab 4] Wallet Risk & Blink  -> 1–3 Wallet Treasury Rollup + Custom Stress Sliders + Realized Execution Forensics + Saved Presets + Blink
├── /brief                       -> Unified /api/brief Memo + Direct Deep-Link Handoffs (`/?tab=...`)
└── /methodology                 -> Equations, Risk Boundaries & Unit Spec Verification
```

### Header, Tap Target (`WCAG 2.5.5`), Keyboard Shortcuts & Official SVG Brand Spec (`v12.1`)
- **Multi-Viewport Layout (`320×568` to `1440×900`):** Full untruncated `TailQuant` brand wordmark + `v12.1` badge + `Copy Permalink` on Desks 1–4 + `JSON Audit Bundle` export + `?` Shortcut Help trigger; **`48/48`** checks (`6` viewports × `Dark/Light` × `4` tabs) keep every header action `right <= vw`, `scrollWidth === vw`, `overflow-x-clip`, and `>= 44px` touch targets on `320px`/`390px`/`768px`.
- **Keyboard Shortcuts (`TailQuantTerminal.tsx`):** `1–4` switch Desks, `/` focuses the active Desk's primary search/mint/wallet input, `R` triggers active Desk live refresh, `E` exports CSV/JSON Audit Bundle, and `?` toggles the compact shortcut legend. Listener strictly ignores events when focus is inside `<input>`, `<textarea>`, `<select>`, `[contenteditable]`, or when `ctrlKey` / `altKey` / `metaKey` is held.
- **Opt-In Auto-Refresh & Freshness Clock:** Default `OFF` `Auto-Refresh (30s)` pill pauses safely when `document.hidden` is true and ticks cleanly (`Synced Xs ago`) on Desk refreshes.
- **Tap Targets (`< sm`):** Every interactive button, `<Link>`, `<select>`, range slider `<input type="range">`, `?` tooltip trigger, and link across Tabs 1–4, `/brief`, and `/methodology` enforces `min-h-[44px]` (`h-11` on sliders, `min-w-[44px]` on icon controls) on mobile (`sm:min-h-0` desktop).
- **Theme Toggle Consistency:** Single `ThemeToggle` pill displays target theme (`"Light"` in Dark Void mode, `"Dark"` in Light Paper mode) with static `aria-label="Toggle Light Paper theme"` and `aria-pressed={theme === 'light'}` (`false` in Dark Void default, `true` in Light Paper), instant `0ms` paint without transition wash.
- **Official Brand Attribution (`BrandAttribution.tsx`):** Loads all 4 official SVGs in `public/brand/{coingecko-api,geckoterminal}-{dark,light}.svg` via eager Next `<Image unoptimized>` + CSS theme selectors with clickable links to `https://www.coingecko.com/en/api` & `https://www.geckoterminal.com`.

---

## 2. Semantic Dual-Theme Engine (`Anti-FOUC` + `Tailwind CSS v4`)

### 2.1 Pre-Hydration Anti-FOUC Mechanism (`src/app/layout.tsx`)
To guarantee zero light/dark flash on hard navigation or reload without adding external runtime bloat:
1. `<html lang="en" suppressHydrationWarning>` sets default dark class/attribute while blocking `<head>` inline script runs before first paint:
   ```js
   try {
     var saved = localStorage.getItem('tq-theme');
     var theme = saved === 'light' ? 'light' : 'dark';
     document.documentElement.setAttribute('data-theme', theme);
     document.documentElement.classList.toggle('dark', theme === 'dark');
   } catch (e) {}
   ```
   *(Institutional Bloomberg Dark Void `'dark'` is ALWAYS the default on first load regardless of OS light-mode preference; explicit user click persists across reloads via `localStorage('tq-theme')` and updates `data-theme` in `0ms`.)*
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
