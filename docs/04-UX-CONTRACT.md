# 04 — Institutional Terminal UX Contract

> **Design North Star:** Bloomberg Terminal precision meets Hyperliquid dark ergonomics — **maximum quantitative signal-to-pixel ratio, zero decorative noise, zero distorted visuals.**

---

## 1. Information Architecture (`IA`)

TailQuant cleanly separates **interactive research workflows** (`/`, 4 core tabs) from **shareable deliverables** (`/brief`, `/methodology`):

```text
TailQuant Shell (Header: Brand + v6.1 Badge + Live Telemetry Status + Links [/brief, /methodology])
├── [Tab 1] DEX Backtester       -> Strategy Rule Benchmark + Unbiased Live/Dead Cohort + Custom Pool Injection + CSV/JSON
├── [Tab 2] LP Risk Lab          -> Volatility-Adjusted CPMM/CLMM Comparison + Breach Prob + Shock Simulator + Whale Holders
├── [Tab 3] Exec, Perps & RWA    -> Slippage Curve + Almgren-Chriss Exit Ladder + Multi-Asset Depth Matrix + Flow + xStocks
├── [Tab 4] Wallet Risk & Blink  -> RPC+CG Fusion + Anti-Spoof Quarantine + HHI + 30d OLS Beta Crash + Solana Blink v2.1.3
├── /brief                       -> 60-Second Executive Risk Memo (4 Live Proofs + Copy MD + Export CSV + Print PDF)
└── /methodology                 -> Complete Equations, Explicit Assumptions, Security Controls & Reproducibility Command
```

### Cross-Desk Drill-Down Rules
- Clicking a pool in **DEX Backtester** can pivot directly into **LP Risk Lab** or **Execution Auditor** passing `mint` and `pool` cleanly (`onJumpToLp`, `onJumpToExecution`).
- Clicking a Whale Holder in **LP Risk Lab** deep-links straight into **Wallet Risk Scanner** (`onScanHolderWallet`).
- Clicking **`Load Curve`** in **Multi-Asset Depth Matrix** switches the active asset/pool in **Exec & RWA** and smoothly scrolls to the primary frontier chart.

---

## 2. Quantitative Typography, Numerics & Symbol Rules

1. **Mandatory `tabular-nums` (`font-mono-num`):** Every dollar figure, percentage, basis point spread, slot height, timestamp, slippage figure, Beta, HHI score, and table numeric column MUST apply `.font-mono-num` (`JetBrains Mono`, `font-variant-numeric: tabular-nums`) so vertically aligned digits never jitter on hover or slider updates.
2. **Greek Quantitative Symbols (`β`, `σ`):** NEVER allow CSS `uppercase` inheritance to capitalize Greek lowercase statistical parameters (`β` -> `Β`, which renders identically to Latin `B`). Containers combining English uppercase labels with Greek notation MUST set explicit `uppercaseLabel={false}` on parent containers, scoping `.uppercase` to English text spans while keeping `<span className="normal-case" style={{ textTransform: 'none' }}>β</span>` (`verify` computed `textTransform === 'none'`).
3. **Elimination of Signed Zero (`-0.00%` / `-$0.00`):** Every numeric formatter (`fmtPct`, `fmtNum`, `fmtUsd`) and computed table cell MUST clamp magnitudes below `< 0.5 * 10^(-decimals)` strictly to positive `'0.00'` / `'0.00%'` / `'$0.00'`.
4. **Line-Break Immunity on Numeric Signs:** Signed offsets (`±$860.43`, `+$250.00`, `-35.7 bps`) MUST carry `whitespace-nowrap` on table cells (`<td>`) and compact cards so `±`, `+`, or `-` signs NEVER orphan on an upper line above the magnitude.
5. **Inline Code Formatting:** API paths and endpoint flags (e.g., `/coins/list?status=inactive`, `include_inactive_source=true`) MUST render inside semantic `<code>` tags, never raw literal Markdown backticks (`` `/...` ``) in rendered JSX text.

---

## 3. High-Signal Color Semantics & Explicit Risk Disclosure

| Palette Token | Hex | Semantic Contract (`Strict Unambiguous Meaning`) |
|---|---|---|
| **Terminal Void** | `#090d16` | Page background |
| **Desk Panel** | `#111827` | Cards & panels (`1px solid #1e293b` borders) |
| **Input / Nested Box** | `#0b101b` | Chart canvas, table nested metrics, form inputs |
| **Positive / Deep / Institutional Fill** | Emerald (`#34d399` / `#10b981`) | Net profit after all costs, `#1` best fillability, live active service dot, deep liquidity |
| **Friction / Drift / Caution** | Amber (`#fbbf24` / `#f59e0b`) | Fee+slippage cost drag, Survivor-Only illusion curve, Almgren-Chriss drift warning, **Anti-Spoof Quarantine banner**, off-hours equity session |
| **Drawdown / Ruin / Halted Breach** | Rose (`#fb7185` / `#f43f5e`) | Realized loss, Underwater Drawdown fill, `DEAD / DELISTED` status, CLMM Out-of-Range **0d Shock Halted Fees** & **100% Toxic Conversion** |
| **Reference / Benchmark / Custom Injected** | Cyan (`#22d3ee` / `#38bdf8`) | Spot benchmark, formula tooltips, empirical OLS `30d β`, **`INJECTED` custom pool badges**, global perp/RWA spot comparisons |

---

## 4. Custom SVG Visualization Standards (`src/components/QuantCharts.tsx`)

Every SVG plot MUST adhere to the following visual invariants before shipping:
1. **Explicit Z-Order (`Layering`):** Background horizontal grids and dashed baseline reference lines MUST render **before** plotted data circles, drift cones, and floating value badge rectangles (`<rect>` pills with opaque `#0b101b` fill + stroke) so horizontal dashed baselines NEVER slash through numeric labels (`verify` `ExecutionFrontierChart` pill z-order).
2. **Dynamic Domain Padding:** Y-axis bounds MUST compute `rawMin`/`rawMax` across ALL plotted series (including worst-case 90% drift cones and zero baselines) with `20%+` top/bottom margin so data pills never clip against top `padT` or x-axis `padB` labels.
3. **Interactive Hover Scrubber Without Layout Shift:** Hover states overlay crosshairs and floating coordinate callout pills inside the SVG `viewBox` (`pointer-events-none`) or fixed header summary line — never shifting DOM height below the chart.
4. **Honest Zero-Scale Behavior:** When no simulation bars exist, render explicit empty-state copy rather than synthetic demo polylines.

---

## 5. Responsive Mobile (`390×844`), Export & Print Contract

### A. Mobile `390px` Zero-Overflow Guarantee
- **Mandatory Gate:** `document.documentElement.scrollWidth <= 390` across **all 4 tabs AND `/brief` AND `/methodology`** at `390×844` viewport.
- **Large Balance Card Rule (`9–10+` digits e.g., `$1,464,093,937`):** Lead balance cards in `2`-col mobile grids MUST span full row (`col-span-2 md:col-span-1`) with `truncate text-base lg:text-lg` and compact `>= $1M` sublabels so billion-dollar DAO treasuries never clip right edges or create orphan grid holes.
- **Data Tables:** All dense institutional tables (`Unbiased Cohort`, `Depth Matrix`, `LP Pool Comparison`, `RWA Monitor`, `Wallet Holdings`) MUST wrap cleanly inside `overflow-x-auto` containers while header/button strips wrap cleanly via `flex-wrap` + `grid-cols-2`/`grid-cols-3`.
- **`/brief` Header Action Layout:** Keep utility controls compactly structured into `2` clean rows on `< lg` screens (`grid-cols-3` for `Copy MD / Export CSV / Print / PDF`, `grid-cols-2` for `Methodology / Open Terminal`) and 1 clean row on desktop, placing live Solana Slot inline with the subtitle.

### B. Export & Print Fidelity (`CSV`, `Markdown`, `PDF`)
1. **Cohort & Trade CSV (`Export Cohort CSV` / `Export CSV`):** RFC-4180 compliant quoting + spreadsheet formula prefix escaping (`=`, `@`, `\t`, `+` prefixed with `'`) while preserving numeric negative signs (`-12.34`).
2. **Executive Memo Copy (`Copy MD`):** Single-click clipboard output containing Markdown headers `# TailQuant v6.1`, live slot telemetry, all 4 Proof summaries, Depth Matrix winner/dispersion, Anti-Spoof exclusions, and explicit **"Data provided by CoinGecko API"** attribution.
3. **Print / Save PDF (`@media print` in `globals.css`):** Suppresses interactive navigation buttons (`print:hidden`), switches canvas background cleanly to `#ffffff` with crisp `#0f172a` ink and `#cbd5e1` borders, and enforces `break-inside: avoid` per Proof card section.

### C. Negative-Input & Stale-State UX Contract
- **No Zombie Metrics Under Errors:** Submitting any invalid wallet or pool address MUST clear stale data cards immediately (`setData(null)`) so old portfolio balances are NEVER left visible beneath an error alert.
- **Client Pre-Validation (`Zero Console Noise`):** Base58 and malformed search guardrails (`classifyPoolSearchQuery`, client Base58 wallet check) intercept malformed UI submissions before `fetch(...)` fires, guaranteeing **`0` browser HTTP 400 console errors** on user typos while backend routes still strictly enforce HTTP `400` on malformed HTTP API callers.

---

## 6. Accessibility (`a11y`) & Interactive Controls

- Every icon-only button (`QuantTooltip` `?`, Pool Search, Remove Injected Pool `×`) carries explicit descriptive `aria-label`.
- Keyboard focus rings remain intact on buttons/links; modals/tooltips (`@floating-ui/react`) support `focus`, `hover`, `click` (touch), and `Escape` dismiss.
- Text contrast maintains `>= 4.5:1` on primary copy (`#e2e8f0` / `#cbd5e1` on `#111827`) and `>= 3:1` on muted table column captions (`#94a3b8` on `#090d16` / `#111827`).
