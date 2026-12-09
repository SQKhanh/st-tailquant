# 02 — Quantitative Theory & Prior-Art Benchmark

> **Purpose:** Document the rigorous financial mathematics underlying `TailQuant`, identify where `v6.1` departs from exact continuous-time theory, and benchmark TailQuant fairly against commercial institutional and Solana DEX tools.

---

## 1. Theoretical Foundations & Implemented Mathematical Formulations

### 1.1 Survivorship Bias & Backtest Overfitting

#### Literature Basis
- **Elton, Gruber & Blake (1996), *"Survivorship Bias and Mutual Fund Performance"* (*Review of Financial Studies*):** Proved that omitting funds eliminated through attrition, liquidation, or merger systematically biases mean measured performance upward (by up to ~`100 bps/year` in mutual funds, and orders of magnitude larger in asymmetric long-tail crypto launches where terminal attrition rates routinely exceed `70%`).
- **Bailey, Borwein, López de Prado & Zhu (2014–2016), *"The Probability of Backtest Overfitting" (PBO / CSCV)*:** Demonstrated that running $N$ hyperparameter trials (even inside sequential Walk-Forward windows) and cherry-picking the best In-Sample (`IS`) performer yields **selection bias** where `PBO -> 0.50+` (IS winners rank below median Out-Of-Sample (`OOS`)).

#### Current `TailQuant v6.1` Implementation (`src/lib/backtest.ts`, `src/lib/coingecko.ts`)
1. **Unbiased Attrition Inclusion (`getInactiveSolanaDirectory` + `getDeadSolanaCohort`):** Queries CoinGecko `/coins/list?status=inactive&include_platform=true` (`3,832+` Solana inactive coins) and fetches OHLCV with `?include_inactive_source=true`, mixing inactive tokens with live trending/bluechip pools inside `runBasketBacktest`.
2. **Economic Classification (`classifyCohortPool`):**
   - `DEAD_DELISTED`: confirmed inactive CoinGecko delisted directory entries.
   - `DRAWDOWN_COLLAPSED`: active pools suffering $\le -35\%$ return alongside $\ge 70\%$ underlying drawdown or sub-`$25K` liquidity collapse (strictly forbidding positive-return tokens from collapse labels).
   - `SURVIVOR`: remaining healthy/positive pools.
3. **Dynamic Friction & Liquidity Cap (`computeDynamicSlippageBps`):**
   - Trade notional is capped at $10\%$ of pool reserve (`0.10 * poolReserveUsd`) to prevent impossible $10M fills in $5K micro-pools.
   - Round-trip friction deducts swap fee (`feeBps`) plus dynamic CPMM-proxy slippage:
     $$\text{Slippage}_{\text{bps}} = \min\!\Big(2500,\; \Big(2 + 10{,}000 \cdot \frac{\text{TradeSizeUsd}}{\max(\text{ReserveUsd}, 500)}\Big) \cdot m_{\text{stress}}\Big)$$
4. **Tail Risk (`computeTailRiskMetrics`):** Empirically orders per-bar equity returns $r_1 \le r_2 \le \dots \le r_T$:
   - $\text{VaR}_{95\%} = |r_{\lfloor 0.05 T \rfloor}| \times 100$ (when negative)
   - $\text{CVaR}_{99\%} \approx \max(\text{VaR}_{95\%},\; \frac{1}{K}\sum_{k=1}^{K} |r_k| \times 100)$ across the worst $K = \max(1, \lfloor 0.03 T \rfloor)$ negative bars (maintaining Expected Shortfall $\ge \text{VaR}$ coherence).

#### Identified Mathematical Gaps (`v6.1` -> `v7.0` Upgrade Targets)
- **Missing Walk-Forward IS/OOS Split & Sensitivity Surface:** Current `runBacktest` evaluates fixed parameters `(EMA 9/21, Z -1.35/+0.25, Vol 1.5x)` purely In-Sample. Target architecture adds an **IS (`60%`) vs OOS (`40%`) Split** + **Parameter Neighborhood Stability Grid** (e.g., testing 9 adjacent `(fast, slow)` pairs and flagging brittle cliff behavior if median neighbor OOS Sharpe collapses relative to champion IS Sharpe).
- **Look-Ahead Pool Reserve Bias:** Currently uses static spot `reserveUsd` at $t = T$ for trades executed across $t \in [0, T]$. Target model scales historical depth proxies when volume/market-cap history diverges sharply, or flags explicit `Spot Reserve Proxy` assumption.

---

### 1.2 Concentrated Liquidity AMM Math (`CLMM`), LVR & Barrier Breach

#### Literature Basis
- **Milionis, Moallemi, Roughgarden & Zhang (2022–2024), *"Automated Market Making and Loss-Versus-Rebalancing (LVR)"*:** Decomposes AMM LP PnL into hedgeable market exposure plus **microstructural alpha = Fee Income − LVR**. Unlike path-reversible **Impermanent Loss (`IL`, Loss-Versus-Holding)**, **LVR is a permanent, non-decreasing running arbitrage bleed** proportional to instantaneous asset variance and pool liquidity depth:
  $$\mathrm{LVR}_T = \int_0^T \frac{\sigma_t^2}{2} P_t^2 |x'(P_t)| \, dt \implies \text{unit rate } \propto \sigma^2$$
- **Uniswap v3 / Orca Whirlpool / Raydium CLMM Exact Geometry & Brownian First-Passage:** Inside bounded price band $[P_a, P_b]$ normalized around $P_0 = 1$ with price ratio $r = P_1 / P_0$:
  - Initial reserves for unit liquidity $L = 1$: $x_0 = 1 - P_b^{-1/2}$, $y_0 = 1 - P_a^{1/2}$, $V_{\text{HODL}}(r) = x_0 r + y_0$.
  - Concentrated LP principal value:
    $$V_{\text{CLMM}}(r) = \begin{cases} \left(P_a^{-1/2} - P_b^{-1/2}\right) r, & r \le P_a \quad (\text{100\% Base Toxic Conversion}) \\ 2\sqrt{r} - \sqrt{P_a} - \dfrac{r}{\sqrt{P_b}}, & P_a < r < P_b \\ \sqrt{P_b} - \sqrt{P_a}, & r \ge P_b \quad (\text{100\% Quote Exit}) \end{cases}$$
  - Exact CLMM Impermanent Loss: $\mathrm{IL}_{\text{CLMM}}(r) = \dfrac{V_{\text{CLMM}}(r)}{V_{\text{HODL}}(r)} - 1$, amplified over full-range CPMM $\mathrm{IL}_{\text{CPMM}}(r) = \dfrac{2\sqrt{r}}{1+r} - 1$ by capital efficiency factor $M = \dfrac{2}{2 - \sqrt{P_a} - P_b^{-1/2}}$.

#### Identified Mathematical Gaps in `src/lib/lp-math.ts` (`v6.1` -> `v7.0`)
1. **Terminal Exceedance vs Continuous First-Passage Hitting Time:** `computeOutOfRangeBreachProb` currently computes $\Phi(z_{\text{low}}) + (1 - \Phi(z_{\text{high}}))$, which measures the **end-of-horizon ($t=T$) out-of-range probability**, NOT the continuous-time **first-passage barrier hitting probability** $\mathbb{P}(\min_{0\le t\le T} P_t \le P_a \text{ or } \max_{0\le t\le T} P_t \ge P_b)$. Under the Reflection Principle for Brownian motion with drift $\mu_T = -\frac{1}{2}\sigma^2$, one-sided barrier hitting is:
   $$\mathbb{P}\!\left(\min_{0 \le t \le T} W_t \le b\right) = \Phi\!\left(\frac{b - \mu T}{\sigma\sqrt{T}}\right) + \exp\!\left(\frac{2\mu b}{\sigma^2}\right) \Phi\!\left(\frac{b + \mu T}{\sigma\sqrt{T}}\right)$$
   for $b = \ln(P_a) < 0$. Separating **First-Passage Touch Prob (`% chance band gets breached before day T`)** from **Terminal Out-of-Range Prob** fixes a systemic understatement of active CLMM rebalancing triggers.
2. **Explicit LVR Term Alongside Expected IL:** Integrating $\mathbb{E}[\mathrm{LVR}]$ across active in-range volatility ($\approx \frac{1}{8} M \sigma_{\text{ann}}^2 \tau \cdot \mathrm{TIR}$) makes arbitrage adverse selection explicitly visible alongside HODL divergence loss (`IL`).

---

### 1.3 Optimal Execution, Almgren-Chriss Frontier & Market Microstructure

#### Literature Basis
- **Almgren & Chriss (2000), *"Optimal Execution of Portfolio Transactions"* (*Journal of Risk*):** Frames block liquidation of $X$ units over horizon $T$ into $N$ slices as a mean-variance tradeoff minimizing Implementation Shortfall utility $\min \{\mathbb{E}[C] + \lambda \cdot \text{Var}(C)\}$. Under linear TWAP execution ($\lambda \to 0$ limit), remaining inventory decays linearly and **cumulative timing variance** follows:
  $$\text{Var}(C_{\text{TWAP}}) = \sigma_{\text{hr}}^2 \tau_{\text{eff}} \approx \frac{1}{3} \sigma_{\text{hr}}^2 T_{\text{schedule}} \implies \text{90\% Symmetric Drift Cone} = \pm 1.64485 \cdot \sigma_{\text{hr}}\sqrt{\frac{T_{\text{schedule}}}{3}}$$

#### Current `TailQuant v6.1` Implementation (`src/lib/execution.ts`, `src/lib/execution-matrix.ts`, `src/lib/derivatives.ts`)
1. **Basis vs Size-Induced Impact Separation:** Queries Jupiter v1 Swap routes at a live `$100` concurrent micro-tier ($P_{\text{JUP}, \$100}$) alongside target tiers (`$1K`, `$5K`, `$25K`, `orderUsd/k`).
   - **Cross-Venue Basis (bps):** Spread between $P_{\text{JUP}, \$100}$ and CoinGecko fresh spot ($P_{\text{CG}}$).
   - **Size-Induced Market Impact (bps):** Marginal price degradation of `$Q` relative to $P_{\text{JUP}, \$100}$, guaranteeing non-contaminated route depth comparison.
2. **Per-Step Ladder + Historical OHLCV Replay:** Queries true Jupiter routes at `1×, 4×, 10×, 25×` slices, scores volume-paced durations ($5\%/10\%/20\%$ pool volume), overlays Almgren-Chriss `90%` Drift Cones, and replays the exact discrete TWAP schedule across up to `720h` historical CoinGecko candles.
3. **Multi-Asset Depth Matrix (`SOL, WIF, BONK, JUP, NVDAx`):** Ranks uniform notional fills (`$10K / $25K / $100K`) strictly by instant `1-Clip Impact bps` and quantifies dispersion (`595+ bps` observed live at `$100K`).
4. **300-Trade OFI Microstructure:** Order-Flow Imbalance $\mathrm{OFI} = \frac{V_{\text{buy}} - V_{\text{sell}}}{V_{\text{buy}} + V_{\text{sell}}} \in [-1, 1]$, Buy/Sell VWAP spread, median/p95 print size, and anomaly flagging.

---

### 1.4 Portfolio Risk, Empirical OLS Beta, Anti-Spoof Quarantine & Tokenized RWAs

- **Portfolio Concentration (`HHI`):** $\mathrm{HHI} = \sum_i (100 \cdot w_i)^2 \in [0, 10{,}000]$ (`>= 5,000 CRITICAL`, `>= 2,500 CONCENTRATED`).
- **Empirical `30d` OLS Beta vs SOL:** Computed over aligned daily log returns from CoinGecko OHLCV ($\ge 8$ paired bars): $\hat{\beta}_i = \operatorname{clamp}\!\left(\frac{\widehat{\operatorname{Cov}}(r_i, r_{\text{SOL}})}{\widehat{\operatorname{Var}}(r_{\text{SOL}})},\; -2.0,\; +4.0\right)$; portfolio $\beta_P = \sum_i w_i \hat{\beta}_i$.
- **True Net Exit Value:** Subtracts CPMM-modeled liquidation haircut per holding (`bucket !== 'STABLE'`, weighted by `poolReserveUsd`) from paper marks (`TrueExit <= TotalNAV`).
- **Anti-Spoof Quarantine (`isPhantomAirdropMark`):** Neutralizes unsolicited airdrop spoofs claiming $\ge \$5{,}000$ via legacy indexer marks while exhibiting $<\$100$ 24h DEX volume or total absence from CoinGecko `/onchain/simple/networks/solana/token_price`.
- **Tokenized US Equity (`xStocks` / `Ondo`) Arbitrage & Session Risk:** Tracks live 24/7 Solana DEX pricing vs CoinGecko global equity RWA marks while classifying NYSE/Nasdaq session windows (`REGULAR_OPEN`, `PRE_MARKET`, `AFTER_HOURS`, `OVERNIGHT_CLOSED`, `WEEKEND_CLOSED` in `America/New_York`), exposing Monday-open gap risk when TradFi primary creation/redemption rails pause.

---

## 2. Prior-Art Competitive Benchmark (`Honest Comparison`)

| Dimension | **Revert Finance** | **Gauntlet / Chaos Labs** | **Coinglass** | **Birdeye / DeFiLlama** | **TailQuant (`v6.1` -> `v7.0`)** |
|---|---|---|---|---|---|
| **Survivorship-Free DEX Backtesting** | None (LP cash-flow only) | Protocol-level internal simulations (closed SaaS) | None | None (OHLCV/TVL display only) | **CoinGecko inactive directory (`3,832+` dead mints) + Custom Pool Injection + Dynamic TVL Cap** *(Gap to close: Walk-Forward IS/OOS & Sensitivity)* |
| **Concentrated LP Quantitative Math** | **Industry Gold Standard** for live Uniswap/EVM LP position accounting, P&L, & auto-compound | Vault risk parameterization (enterprise only) | None | Macro APY/TVL tables | **168h realized $\sigma$, exact closed-form CLMM IL, `-40%` zero-fee halt shock, whale holder skew, Solana pools** *(Gap: First-Passage Touch + explicit LVR line)* |
| **Multi-Size Execution Shortfall & Frontier** | None | Internal liquidation calibration | CEX funding & liquidation heatmaps (CDRI) | Single instant swap quotes / Token pair views | **Per-step Jupiter v1 (`1×..25×`) + Almgren-Chriss 90% Drift Cone + 720h Replay + 5-Asset Depth Matrix** |
| **Solana Portfolio Integrity & Anti-Spoof** | LP NFTs only | Protocol collateral risk | Exchange wallet flows | Rich smart-money PnL tables (often polluted by phantom dust marks on protocol vaults) | **RPC + CoinGecko priority merge (zero dropped SOL on 250+ accounts) + `$0`-vol Spoof Quarantine + Beta-scaled crash tests** |
| **RWA Session Risk Monitoring** | None | None | Limited CEX stock perps | Token spot only | **Solana xStocks DEX vs Global Spread + NYSE/Nasdaq Clock State** *(Target: net spread after Jupiter round-trip impact)* |
| **Public Openness & Reproducibility** | Proprietary EVM dApp | Closed enterprise contracts | Closed API/UI | Freemium rate-limited | **Full open-source Next.js + unit-tested formulas (`/methodology`) + Markdown/CSV/PDF brief (`/brief`)** |

### Core Synthesis
- **What we adopt directly from prior art:** Exact closed-form LP accounting & HODL benchmark rigor (*Revert Finance*), liquidation-haircut stress thinking (*Gauntlet/Chaos Labs*), perp funding vs spot basis framing (*Coinglass*), and academic PBO/LVR/Almgren-Chriss math.
- **TailQuant's unique moat:** No single existing tool connects **CoinGecko inactive/live Solana DEX history**, **executable multi-clip Jupiter liquidity quotes**, **CLMM diffusion & toxic conversion risk**, and **Solana RPC portfolio stress with anti-spoof quarantine** in one coherent, mathematically transparent risk workstation.
