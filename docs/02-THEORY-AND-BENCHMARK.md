# 02 — Quantitative Theory, `v12.1` Econometric Frontier & Monotonic Stress Bounds

> **Purpose:** Establish the peer-reviewed mathematical specifications implemented in **`TailQuant v12.1`**, locking Wave 2 Cash-and-Carry net funding carry & break-even holding horizon, multi-wallet mint-level HHI & custom monotonic `SOL/Freeze/Depeg` stress laws, Wave 1 Implementation Shortfall & Empirical CLMM path replay, cash-backed `-100%` equity bounds, `Yang-Zhang` pair-ratio vol, Boudt `mES`, and 150-account parity.

---

## 0. `v9.1` Foundational Coherence Axioms (Round #2 & #3 Locks)

1. **Monotonic Exit-Constrained Portfolio Stress Theorem (`src/domain/portfolio/{risk-engine,stress}.ts`):**
   Both baseline liquidation and macro/liquidity stress share the identical per-position exit-haircut law (`computePositionRealizableExitUsd`):
   $$V_i^{\text{post}}(s_i, f) = V_i \cdot (1 + \min(0, s_i)) \cdot \left(1 - \min\!\left(f > 1 ? 0.95 : 0.90,\; \text{baseFrac}_i \cdot f\right)\right)$$
   where $\text{baseFrac}_i = 0$ for `STABLE`, else $\min(0.90, V_i / R_i)$, $s_i \le 0$ is beta-scaled price shock, and $f \ge 1$ is liquidity freeze factor (`f=1` un-frozen, `f=2` halves effective AMM depth -> doubles haircut up to `95%`).
   Therefore, **unconditionally** for every portfolio (even `98%+` illiquid long-tail):
   $$0 \le V^{\text{post}}(s, f) \le V^{\text{post}}(0, 1) \equiv \text{TrueExitValue} \le \text{CleanPaperNAV}$$
   and deeper price drop or higher liquidity freeze strictly decreases realizable post-stress value.
2. **Dead-Pool Terminal Carry-Forward & Survivorship Gap Arithmetic (`src/domain/backtest/basket.ts`):**
   Multi-pool equity aggregation aligns on sorted unique **calendar bar timestamps** `[minTs .. maxLatestTs]` ending on the latest active pool date (not `longestRun.length` which can pick an old dead token stopped weeks earlier). Pools whose trading ended before `t` carry forward their terminal realized NAV; pools listing after `t` hold `perPoolCapital` uninvested until inception. `Asset B&H Gap (pp) = avg(SURVIVOR Asset Return) − avg(ALL Cohort Asset Return)` is reported in **percentage points (`pp`)** and matches table columns identically to `1e-10`. Unweighted arithmetic means are preserved without clipping or median substitution; `computeBasketDiagnostics()` surfaces single-pool outlier attribution, divergent/sparse delisted windows, low-price bases (`<$0.001`), and explicit `N/A (0 survivors)` handling when no survivor exists.
   The selected set is retrospective. A second comparison uses only runs that match every timestamp ending at the latest observed bar. It returns null when either group is missing. The leave-one-out attribution identifies the largest contribution in the direction of the observed asset gap. No member is removed from the primary mean. Historical token OHLCV and pool-specific candles have different price bases. Carry-forward is a valuation convention, with no guarantee of executable depth.
3. **Signed Currency Formatting Law (`src/domain/shared/format.ts`):**
   `formatSignedUsd(n)` disallows concatenated prefixes (`+-$`) for all `n ∈ ℝ ∪ {±Infinity, NaN}`: `|n| < 0.005 || !isFinite(n)` -> `'$0.00'`; `n < 0` -> `'-$...'`; `n > 0` -> `'+$...'`.
4. **Cross-Asset Perps Basis Sanity Guard & Contract Multiplier Scaling (`src/domain/execution/flow-derivatives.ts`):**
   Prefixed perp contracts (`1000x` / `10000x` / `XYZ:`) normalize by contract multiplier cleanly before comparing mark price $P_{\text{perp}}$ against matched asset spot $P_{\text{spot}}$. Contracts outside $[0.5, 2.0]$ ratio are rejected cleanly, and SOL ecosystem fallbacks bind strictly to fresh SOL benchmark spot (never altcoin spot) to prevent `+3,000,000 bps` cross-asset basis explosions.

---

## 1. Statistical Strategy Validation & Fat-Tail Risk (`Pillar 1`)

### 1.1 Walk-Forward IS/OOS & Sensitivity Surfaces (`Delivered v7.0`)
- Clean, deduplicate and sort candles before splitting. Fewer than 30 candles cannot produce held-out evidence. For N ≥ 30 the first floor(0.6 N) candles and the remainder are simulated independently, with the same rule and fresh capital. No indicators or positions cross the boundary.
- Preserve a measured break-even return. On a side with no trades, return and Sharpe are absent, not zero. Risk requires trades on both sides; drift also requires |IS Sharpe| ≥ 0.1. Drift = 100 × (OOS Sharpe − IS Sharpe) / |IS Sharpe|.
- Only grade the 3×3 grid when all nine variations traded out of sample. Keep the same DSR trial family: before a split, nine full-history variations inform the trial benchmark only. After a split, an idle variation retains the cash baseline for calibration, not a measured OOS return. Buy and hold has no parameter grid.
- Explicit Fill Timing option (`close` vs `next_open`) and explicit `liquidityAssumptionNote: "Spot reserve proxy (no historical TVL curve)"`.

### 1.2 Deflated Sharpe Ratio (`DSR`) & Minimum Backtest Length (`MinBTL`) (`New v8.0`)
- **Literature Basis:** Bailey & López de Prado (2014), *"The Deflated Sharpe Ratio: Correcting for Selection Bias, Backtest Overfitting and Non-Normality"* (*J. Portfolio Management*); Bailey, Borwein, López de Prado & Zhu (2014), *"Pseudo-Mathematics and Financial Charlatanism"* (*Notices of the AMS*).
- **Exact Formulation (`src/domain/backtest/statistics.ts`):**
  1. **Non-Normal Sharpe Standard Error (Mertens 2002 generalization):** For $T$ per-bar strategy returns with observed per-bar Sharpe $\widehat{SR}$, sample skewness $\gamma_3$, and unadjusted Pearson kurtosis $\gamma_4$ (normal $= 3$, excess kurtosis $K = \gamma_4 - 3$):
     $$\widehat{\sigma}_{\widehat{SR}} = \sqrt{\frac{\max\!\left(10^{-4},\; 1 - \gamma_3 \widehat{SR} + \frac{\gamma_4 - 1}{4}\widehat{SR}^2\right)}{T - 1}}$$
  2. **Expected Maximum Sharpe Ratio ($SR^*$) under $N$ Independent Trials:** Using Euler-Mascheroni $\gamma \approx 0.5772156649$, inverse normal CDF $\Phi^{-1}$, and empirical cross-trial variance $V[\widehat{SR}]$ measured across our active strategy/grid cohort ($N$ trials, variance floor $0.01/P$ with $P$ return intervals per year; $SR^*=0$ for a single trial):
     $$SR^* = \sqrt{V[\widehat{SR}]} \left((1 - \gamma)\,\Phi^{-1}\!\left(1 - \frac{1}{N}\right) + \gamma\,\Phi^{-1}\!\left(1 - \frac{1}{N e}\right)\right)$$
  3. **Deflated Sharpe Probability (`DSR`) & Interpretation:**
     $$\mathrm{DSR} = \Phi\!\left(\frac{\widehat{SR} - SR^*}{\widehat{\sigma}_{\widehat{SR}}}\right) \in [0, 1]$$
     Flags `GENUINE_EDGE` ($\mathrm{DSR} \ge 0.95$), `BORDERLINE` ($0.75 \le \mathrm{DSR} < 0.95$), or `STATISTICAL_ARTIFACT` ($\mathrm{DSR} < 0.75$).
  4. **Sample length gates.** Let $P$ be the annualization rate inferred from the median spacing of the actual bars, including daily fallback. $T$ counts usable equity returns, not raw candles. MinBTL uses a target annual Sharpe $s_0=\max(1,0.75|SR_{\rm annual}|)$:
     $$\mathrm{MinBTL}=\lceil P \cdot 2\ln(N)/s_0^2\rceil\quad (N>1), \qquad \mathrm{MinBTL}=\lceil P/4\rceil\quad(N=1).$$
     For one-sided 95% MinTRL, hold Sharpe, trial benchmark and moments fixed. Set $z=1.6448536269514722$, $F=\max(10^{-4}, 1-\gamma_3\widehat{SR}+(\gamma_4-1)\widehat{SR}^2/4)$, and $\Delta=SR_{\rm annual}-SR^*_{\rm annual}$. A positive excess requires
     $$ (T-1)\Delta^2\ge z^2 FP,\qquad \mathrm{MinTRL}=1+\left\lceil z^2 FP/\Delta^2\right\rceil.$$
     No floor is applied to the excess. For valid inputs the inequality is increasing in $T$ and the ceiling gives the smallest satisfying count. The final ceiling uses the represented binary64 inputs, without first rounding the ratio. This is not a forecast of calendar time. No trades, no usable variance or missing inputs mean unavailable; $\Delta\le0$ is unattainable; positive excess requiring more than the safe integer limit is out of range. Only finite counts can pass, and both gates must be met.

### 1.3 Cornish-Fisher Modified VaR / CVaR with Maillard Monotonicity & Bootstrap CIs (`New v8.0`)
- **Literature Basis:** Favre & Galeano (2002); Boudt, Peterson & Croux (2008), *"Estimation and Decomposition of Downside Risk for Portfolios with Non-Normal Returns"*; Maillard (2018), *"A User Guide to the Cornish-Fisher Expansion"*.
- **Modified VaR (`mVaR` at tail $\alpha \in \{0.05, 0.01\}$):** For mean $\mu$, standard deviation $\sigma$, skewness $s = \gamma_3$, excess kurtosis $k = \gamma_4 - 3$, and standard normal quantile $z = \Phi^{-1}(\alpha)$:
  $$z_{CF}(z) = z + \frac{1}{6}(z^2 - 1)s + \frac{1}{24}(z^3 - 3z)k - \frac{1}{36}(2z^3 - 5z)s^2$$
  $$\mathrm{mVaR}_\alpha = \max\!\big(0,\; -(\mu + \sigma z_{CF})\big)$$
- **Modified Expected Shortfall (`mES` / Exact Edgeworth Left-Tail Integral, Boudt et al. 2008):** Evaluating the standard Gaussian quantile density $\phi(z_{\alpha})$ at $z_{0.01} = \Phi^{-1}(0.01)$ rather than $z_{CF}$ avoids extreme tail-density underflow collapse ($\mathrm{mES}_{99} = \mathrm{mVaR}_{95}$):
  $$\mathrm{mES}_\alpha = \max\!\left(\mathrm{mVaR}_\alpha \cdot 1.0001,\; -\mu + \sigma \frac{\phi(z_{\alpha})}{\alpha}\max\!\left(1,\; 1 + \frac{s}{6}z_\alpha + \frac{k}{24}(z_\alpha^2 - 1) - \frac{s^2}{36}(2z_\alpha^2 - 1)\right)\right)$$
- **Maillard Domain-Monotonicity Safety Guard (Essential for Fat-Tailed Solana Tokens):** When extreme memecoin kurtosis ($k > 10$) or severe negative skew causes polynomial inversion ($\frac{dz_{CF}}{dz} \le 0$ at $z = \Phi^{-1}(\alpha)$ or $z_{CF}(0.01) > z_{CF}(0.05)$), naive Cornish-Fisher breaks coherence. TailQuant evaluates the numerical derivative $\Delta z_{CF}/\Delta z$ and validity invariant: if non-monotonic, marks `cornishFisherValid = false` and smoothly switches reporting to **Deterministic Seeded Historical Bootstrap Empirical VaR/CVaR** (`500` resamples via seeded Mulberry32 PRNG returning median + `[5%, 95%]` confidence interval with zero test flakiness).

### 1.4 Regime-Conditional Performance Attribution (`New v8.0`)
- Partitions bar returns strictly causality-safe (using trailing $t-1$ realized volatility & trend slope before bar $t$) into 3 mutually exclusive market regimes:
  1. `HIGH_VOL_CRASH`: Trailing 12-bar realized $\sigma$ in top quartile (`>= P75`) AND trailing trend return `< -2%`.
  2. `TRENDING`: Rolling price efficiency ratio (`|C_t - C_{t-k}| / sum |dP|`) `>= 0.35` (directional sustained trend).
  3. `MEAN_REVERTING`: Remainder (choppy range-bound regime).
- Reports per-regime `{ barCount, sharePct, netPnlUsd, avgBarReturnPct, winRatePct }`, answering **when** an EMA or Z-score system loses money.

---

## 2. Range-Based Volatility, Break-Even $\sigma^*$ & Delta-Hedged LP Carry (`Pillar 2`)

### 2.1 Continuous First-Passage Breach & LVR (`Delivered v7.0`)
- Separates continuous Brownian Reflection Principle boundary hitting (`firstPassageTouchProbPct >= terminalOutOfRangeProbPct`) from expiry exceedance, and cleanly isolates Milionis LVR ($\mathrm{LVR}_{\text{horizon}} = \frac{1}{8} M \sigma^2 \tau \cdot \mathrm{TIR}$) alongside $\sigma$-coupled Rebalance Gas/Slippage Drag.

### 2.2 Range-Based Volatility Suite: Parkinson, Garman-Klass & Yang-Zhang (`New v8.0`)
- **Literature Basis:** Parkinson (1980, *J. Business*); Garman & Klass (1980, *J. Business*); Yang & Zhang (2000, *J. Business*).
- CoinGecko provides full `[O_i, H_i, L_i, C_i]` on `168h` pools — discarding `H/L` costs `5×–14×` estimation precision. For $n$ clean OHLCV bars ($P_{\text{yr}}$ periods/year):
  1. **Close-to-Close ($\hat{\sigma}_{CC}$):** Sample std dev of $\ln(C_i/C_{i-1}) \cdot \sqrt{P_{\text{yr}}}$ ($1.0\times$ efficiency baseline).
  2. **Parkinson ($\hat{\sigma}_P$):** $\approx 5.2\times$ efficiency under continuous zero-drift GBM:
     $$\hat{\sigma}_P^2 = \frac{P_{\text{yr}}}{4 n \ln 2}\sum_{i=1}^n \left(\ln\frac{H_i}{L_i}\right)^2$$
  3. **Garman-Klass ($\hat{\sigma}_{GK}$):** $\approx 7.4\times$ efficiency under zero-jump continuous trading:
     $$\hat{\sigma}_{GK}^2 = \frac{P_{\text{yr}}}{n}\sum_{i=1}^n \left[\frac{1}{2}\left(\ln\frac{H_i}{L_i}\right)^2 - (2\ln 2 - 1)\left(\ln\frac{C_i}{O_i}\right)^2\right]$$
     *(Clamped $\ge 0$ per observation sum; $2\ln 2 - 1 \approx 0.38629436$.)*
  4. **Yang-Zhang ($\hat{\sigma}_{YZ}$):** $\approx 14\times$ efficiency; invariant to **both nonzero drift and bar-open jumps ($O_i \ne C_{i-1}$ on thin AMMs)**:
     $$\hat{\sigma}_{YZ}^2 = P_{\text{yr}}\Big(\hat{\sigma}_o^2 + k\,\hat{\sigma}_c^2 + (1 - k)\,\hat{\sigma}_{RS}^2\Big), \qquad k = \frac{0.34}{1.34 + \frac{n+1}{n-1}}$$
     where $\hat{\sigma}_o^2$ = sample variance of overnight/inter-bar jumps $\ln(O_i/C_{i-1})$, $\hat{\sigma}_c^2$ = sample variance of $\ln(C_i/O_i)$, and $\hat{\sigma}_{RS}^2 = \frac{1}{n}\sum \big[\ln(H_i/C_i)\ln(H_i/O_i) + \ln(L_i/C_i)\ln(L_i/O_i)\big]$.
- **Econometric Caveat for Ultra-Thin Solana DEX Bars:** On illiquid pairs with zero trades inside sparse hours (`H_i == L_i`), Parkinson/GK underestimate variance while Close-to-Close + Yang-Zhang capture discrete jump dispersion cleanly; `buildVolatilityProfile(bars)` falls back to `Close-to-Close` if `zeroRangeBarFrac > 0.35` and exposes **all 4 estimators explicitly**.

### 2.3 Break-Even Volatility $\sigma^*$ & Perp Delta-Hedged LP Carry (`New v8.0`)
- **Milionis Break-Even Volatility $\sigma^*$:** Solving annualized LVR cost $= \text{Annualized Effective Range Fee APR}$ inside active CLMM band (concentration factor $M$, expected time-in-range $\mathrm{TIR} \in (0, 1]$) plus conservative block-fee adjustment factor (*Milionis, Moallemi & Roughgarden 2023*):
  $$\sigma^* = \sqrt{\frac{8 \cdot \max(0,\; \text{EffectiveRangeFeeAPR})}{\max(1,\; M \cdot \mathrm{TIR})}}$$
  Displays clean **Volatility Buffer = $\sigma^* - \sigma_{YZ}$** (`PROFITABLE CARRY` when realized $\sigma < \sigma^*$, `LVR NEGATIVE CARRY` when $\sigma > \sigma^*$).
- **Delta-Hedged Perp Carry Model (`computeDeltaHedgedLpCarry`):** Using live OI-weighted annualized funding $f_{\text{perp}}$ from CoinGecko `/derivatives` for a short perpetual hedge neutralizing linear spot exposure ($w_{\text{short}} = 0.5$):
  $$\text{HedgedNetCarry}_{\text{APR}} = \text{EffectiveRangeFeeAPR} - \text{AnnualizedLVR} - \text{AnnualizedRebalDrag} + w_{\text{short}}\cdot f_{\text{perp}}$$
  *(Note: Positive perp funding $f_{\text{perp}} > 0$ means longs pay shorts, adding carry to a short-hedged LP; negative funding deducts carry — bounded transparently alongside slippage/margin warning.)*

---

## 3. Cross-Asset Tail Correlation & Cross-DEX Microstructure (`Pillar 3`)

### 3.1 Crypto vs RWA Empirical Correlation & Downside Crash-Tail Dependence (`New v8.0`)
- Aligns 30d–90d daily log returns across `[SOL, JUP, BONK, WIF, NVDAx, TSLAx, GOOGLx]` from cached CoinGecko OHLCV (`min >= 12` overlapping days):
  - **Unconditional Pearson ($\rho_{ij}$) & Spearman Rank ($\rho_{s,ij}$)** correlation matrix across all overlapping bars.
  - **Conditional Crash-Tail Correlation ($\rho_{\text{crash}}$ & Crash Beta):** Evaluates strictly across stress days where benchmark $r_{\text{SOL}} \le Q_{0.25}(r_{\text{SOL}})$ (`bottom quartile SOL drawdown days`, fallback `r_SOL < 0` when $n < 20$), testing empirically whether tokenized US equities behave as **crisis diversifiers (`|\rho_{crash}| < 0.25`)** or suffer synchronized crypto liquidation contagion (*arxiv:22xx Tail Dependence literature*).

### 3.2 Cross-DEX Dislocation Scanner & Executable Net Arb (`New v8.0`)
- Pulls active pools across **Orca**, **Raydium** (AMM/CLMM), and **Meteora** (DLMM) for matching Solana token pairs (`SOL/USDC`, `JUP/USDC`, `WIF/USDC`, `NVDAx/USDC`) from CoinGecko `/tokens/{mint}/pools`:
  - **Gross Inter-DEX Spread (`bps`):** $\frac{\max(P_{\text{DEX}}) - \min(P_{\text{DEX}})}{\min(P_{\text{DEX}})} \times 10{,}000$.
  - **Net Executable Cross-DEX Arb (`bps` at $5K Clip):**
    $$\text{NetArb}_{\text{bps}} = \max\!\left(0,\; \text{GrossSpread}_{\text{bps}} - \text{Fee}_A - \text{Fee}_B - \text{Slippage}_A(\$5\text{K}) - \text{Slippage}_B(\$5\text{K}) - \text{PriorityTip}(2\text{ bps})\right)$$
  - Directly paired with **Executable RWA Net Arb** (`Delivered v7.0`, `src/domain/execution/rwa-arb.ts`) to expose illusionary weekend spreads across both TradFi-RWA and Solana cross-DEX venues.

### 3.3 Realized Wallet Execution Forensics & Empirical CLMM Path Replay (`New v12.0`)
- **Implementation Shortfall on Historical Solana DEX Swaps (`src/domain/execution/forensics.ts`):**
  For each indexed swap $i$ at timestamp $t_i$ in pool $p_i$ with realized base fill price $P_{\text{fill},i}$ and arrival benchmark $P_{\text{arr},i}$ (preceding/entry candle `open` or cross-pool reference mid):
  $$\mathrm{IS}_{\text{bps}, i} = \begin{cases} \dfrac{P_{\text{fill},i} - P_{\text{arr},i}}{P_{\text{arr},i}} \times 10{,}000 & \text{if BUY} \\ \dfrac{P_{\text{arr},i} - P_{\text{fill},i}}{P_{\text{arr},i}} \times 10{,}000 & \text{if SELL} \end{cases}, \qquad \mathrm{Shortfall}_{\$,i} = V_i \cdot \frac{\mathrm{IS}_{\text{bps},i}}{10{,}000}$$
  Counterfactual TWAP (`k ∈ {4, 10}`) splits model reserve-depth cost saving via `computeDynamicSlippageBps(V_i, R_{p_i}) - computeDynamicSlippageBps(V_i/k, R_{p_i})`.
- **Empirical Historical LP Path Replay (`src/domain/lp/path-replay.ts`):**
  Steps hourly normalized pair-ratio candles $r_t = P_t / P_0$ through band $[L, U]$ (`7d` 168h or `30d` 720h): bars outside $(L, U)$ accrue **strictly `$0` fees and `$0` LVR**, boundary crossings accumulate rebalance slippage at pool reserve $R$, terminal IL satisfies $\mathrm{Principal}_{\text{CLMM}} - \mathrm{HODL}_{\text{init}} \equiv \mathrm{IL}_{\text{realized}}$ down to `$0.01`, and the **Efficient Range-Width Frontier** ranks `[±2%, ±5%, ±10%, ±20%, Full-Range]` by net carry (`Fees − LVR − Rebalance Cost`).

### 3.4 Cash-and-Carry Net Funding Yield & Consolidated Custom Stress (`New v12.1`)
- **Cross-Venue Spot-vs-Perp Cash-and-Carry (`src/domain/execution/carry-scanner.ts`):**
  For a spot long + 1x short perp position of notional $N$ (`$100..$5M`), let $\text{Funding}_{\text{ann}} = \sum_v w_v r_{v,8h} \cdot 3 \cdot 365$ (OI-weighted annualized funding `%` across live CoinGecko perp venues), $\text{Slip}_{\text{RT,bps}} = \text{EntryBps}(N) + \text{ExitBps}(N)$ from dual-direction live Jupiter Swap v1 quotes, and $\text{Taker}_{\text{RT,bps}} = 10\text{ bps}$ ($5\text{ bps}$ entry + $5\text{ bps}$ exit on perp leg). Then annualized net carry assuming a 30-day holding turnover window ($12\times$ annual friction amortization for display context, alongside unamortized break-even days) is:
  $$\text{TotalFrictionBps} = \text{Slip}_{\text{RT,bps}} + 10, \qquad \text{NetCarry}_{\text{ann}\%} = \text{Funding}_{\text{ann}\%} - \frac{\text{TotalFrictionBps}}{100}$$
  *(i.e., deducting exact round-trip execution cost `TotalFrictionBps / 100` against 1-year annualized carry for horizon-explicit comparison)*. When $\text{Funding}_{\text{ann}\%} > 0$, the **exact Break-Even Holding Days** required for accrued funding to cover round-trip DEX + Perp execution friction is:
  $$T_{\text{BE}} = \frac{365 \cdot (\text{TotalFrictionBps} / 100)}{\text{Funding}_{\text{ann}\%}}$$
  When $\text{Funding}_{\text{ann}\%} \le 0$ on long-spot/short-perp, `Break-Even Holding Days` returns `'N/A (Negative Carry)'`; when Jupiter cannot route buy or sell at $N$, status cleanly reports `'UNROUTABLE'`.
- **Multi-Wallet Mint Consolidation & Custom Monotonic Stress (`src/domain/portfolio/rollup.ts`):**
  Deduplicates up to `3` Base58 wallet addresses, sums `uiAmount` and `valueUsd` per distinct `mint` across wallets **before** computing consolidated Herfindahl `HHI = \sum_k w_k^2 \le 10{,}000` (preventing synthetic diversification when split wallets hold the same token). Custom interactive stress shocks $(\Delta_{\text{SOL}} \in [-0.80, +0.50], F \in [1, 5], \Delta_{\text{USD}} \in [-0.15, 0])$ preserve exact monotonicity: `postShockUsd` increases strictly non-decreasingly with $\Delta_{\text{SOL}}$ and decreases with $F$ and $|\Delta_{\text{USD}}|$, matching `trueExitValueUsd` identically at $(0, 1, 0)$.

| Dimension | **Revert Finance** | **Gauntlet / Chaos Labs** | **Coinglass** | **Birdeye / DeFiLlama** | **TailQuant (`v12.1`)** |
|---|---|---|---|---|---|
| **Backtest Validation & Tail Risk** | None (LP only) | Internal Monte Carlo | None | None | **`v7.0:`** Dead Cohort (`3,832+` inactive) + `60/40` Walk-Forward + `3×3` Sensitivity.<br>**`v8.0:` + Deflated Sharpe (`DSR`), `MinBTL`, Cornish-Fisher + Maillard + Bootstrap CIs & Regime Attribution** |
| **Concentrated LP & Hedge Carry** | Exact historical EVM LP cashflows | Vault params (private) | None | Raw APY/TVL | **`v7.0:`** Reflection 1st-Passage Touch + Milionis LVR + `0d` breach halt.<br>**`v8.0:` + `Parkinson/GK/Yang-Zhang` Vol (`14×` eff), Break-Even $\sigma^*$ & Delta-Hedged Perp Carry** |
| **Execution, Correlation & Cross-DEX** | None | Liquidation sims | Funding/OI heatmaps | Pair spot & quotes | **`v7.0:`** Multi-Asset Jupiter Depth Matrix + Almgren-Chriss Drift + 720h Replay + RWA Net Arb.<br>**`v8.0:` + Crash-Tail Crypto vs RWA Matrix & Cross-DEX Net Arb Scanner** |
| **Theme & Institutional Portability** | Dark only | Enterprise web UI | Dark/Light ad-heavy | Dark web UI | **`v8.0:` Dual Dark Void / Light Paper System (`Anti-FOUC`, `WCAG 2.1 AA`, Print/PDF, /brief BFF, Non-Custodial Blinks)** |
