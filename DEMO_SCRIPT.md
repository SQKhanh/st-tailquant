# TailQuant v13.1 — 3-Minute Demo Script (English)

> **Target Track:** Long Tail: Trading & Financial Markets with CoinGecko Data (`#1 = $3,000 USDC`)  
> **Core Thesis:** *"Are the numbers right, and is the risk visible?"* — Institutional Solana Quant & Risk Workstation powered by CoinGecko Analyst API, Solana Mainnet RPC, Jupiter v1, Solana Actions/Blinks v2.1.3, and interactive TradingView `lightweight-charts`.

---

## [0:00 – 0:25] Hook & Workstation Command Shell
- **On Screen:** Open `TailQuant` live (`https://st-tailquant.vercel.app`) on its Carbon Obsidian workstation interface. Point to top single-line live status telemetry: **CoinGecko Analyst LIVE**, **Solana RPC Slot**, **Jupiter Quote**, `Synced Xs ago`, quick-jump benchmarks (`SOL`, `JUP`, `BONK`, `RAY`, `NVDAx`), keyboard shortcuts (`1–4`, `/`, `R`, `E`, `?`), and instant **Obsidian Dark / Alabaster Paper Light** toggle.
- **Narration:**
  > "Most DeFi analytics tools either dress up cherry-picked surviving pools as alpha or drown users in stacked forms before showing a single live number.
  > **TailQuant v13.1** puts interactive institutional risk proofs above the fold on live CoinGecko Analyst data, Solana Mainnet JSON-RPC, and Jupiter Swap v1 — answering one question across four desks: **are the numbers right, and is the tail risk visible?**"

## [0:25 – 1:15] Desk 1 — Survivorship-Free Cohort, Walk-Forward DSR & TradingView Equity Canvas
- **On Screen:** Show the asymmetric **8/4 Hero Stage**: live interactive **TradingView `lightweight-charts` Equity Curve + Underwater Drawdown Histogram** contrasting **Unbiased Live+Dead Cohort** against **Survivor-Only Illusion**, paired with **Pool-Level Cohort Breakdown** (including delisted CoinGecko tokens carried through terminal NAV). Toggle **`Single Pool Audit`** to show **Buy/Signal-Exit/Stop-Loss price markers**, **60/40 Walk-Forward IS/OOS**, **3×3 Sensitivity Plateau**, **Deflated Sharpe Ratio (`DSR`)**, **`MinBTL`**, and **4-Moment Cornish-Fisher `mVaR/mES`**.
- **Narration:**
  > "Desk 1 runs the exact same strategy across both live Solana pools and CoinGecko's inactive delisted directory, carrying terminal NAV forward so collapsed tokens are never erased. On our interactive canvas you can zoom, scrub, and measure the exact Survivorship Illusion Gap — then inspect 60/40 Out-of-Sample stability, Bailey–López de Prado Deflated Sharpe, and Cornish-Fisher tail risk on any single pool or custom-injected address."

## [1:15 – 1:55] Desk 2 — Interactive 720h CLMM Path Replay, Breach Risk & LVR Reality
- **On Screen:** Switch to **Desk 2 (LP Planner)** (`SOL`, then `JitoSOL` or `NVDAx`). Drag the **`CLMM Lower` / `CLMM Upper` range sliders** (or click `±1% Ultra`, `-20% / +25% Balanced`, `+10% / +40% 100% Base`) and watch the **TradingView 720h Pair-Ratio Path Replay** dashed barriers shift instantaneously over real CoinGecko hourly candles, exposing **Out-Of-Range (`0% Fees`)** zones, **Continuous 1st-Passage Touch Probability**, **Yang-Zhang (14×) Volatility vs Break-Even `σ*`**, **`0.5×` Delta-Hedged Carry**, and the **-40% Toxic Conversion Simulator**.
- **Narration:**
  > "Slide the CLMM bounds and TailQuant immediately overlays your live Lower and Upper thresholds onto real CoinGecko 720-hour pair-ratio history — showing every out-of-range hour where fee accrual drops to zero. We pair Yang-Zhang volatility with Reflection Principle barrier touch probabilities, Milionis Loss-Versus-Rebalancing bleed, break-even volatility `σ*`, and delta-hedged funding carry."

## [1:55 – 2:30] Desk 3 — Live Depth Matrix, Cash-and-Carry Scanner & Lazy RWA Q25 Correlation
- **On Screen:** Switch to **Desk 3 (Execution Auditor)**: inspect the **5-Asset Live Jupiter Depth Matrix (`SOL · WIF · BONK · JUP · NVDAx`)**, **Almgren-Chriss 90% Drift Cones**, **Cross-Venue Cash-and-Carry Net Yield Scanner** (`/api/execution/carry`), **Multi-DEX Dislocation Audit**, **Lazy RWA Crash-Tail Correlation Matrix (`SOL Q25` Beta, `Pearson` vs `Spearman Rank`)**, and **Tokenized Equities Monitor (`NVDAx` + US Equity Session Gate)**.
- **Narration:**
  > "Desk 3 audits real Jupiter Swap v1 routes side-by-side at size against CoinGecko reference prices, Almgren-Chriss timing cones, multi-venue perp funding vs round-trip execution cost, and whether tokenized US equities like `NVDAx` hold zero correlation during SOL's worst 25% crash days."

## [2:30 – 3:00] Desk 4 — Wallet Integrity, Multi-Wallet Rollup, Realized Shortfall Forensics & Blinks
- **On Screen:** Switch to **Desk 4 (`AW4jYy...` Whale Trader or `1111...` Thin Vault)**: highlight **Anti-Spoof Unicode Homoglyph & Zero-Vol Quarantine**, **Clean Paper NAV vs True Exit Value**, **Multi-Wallet DAO Treasury Rollup (`1–3` Wallets Merging Before HHI + Stress Sliders)**, **Realized Execution-Quality Forensics**, and click **`Dry-Run $100 Swap Tx`** on the **Solana Actions / Blinks v2.1.3** builder (plus `/brief` 60-second Executive Risk Memo).
- **Narration:**
  > "Finally, Desk 4 reads live Mainnet RPC token balances with anti-spoof quarantine, merges multi-signer treasuries before computing HHI, audits historical DEX fills for implementation shortfall, and constructs slippage-checked non-custodial Solana Blink transactions. 95 Vitest specs, strict Nonce CSP, zero mocked data. Thank you!"
