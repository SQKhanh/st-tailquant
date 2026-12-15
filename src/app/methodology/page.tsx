import Link from 'next/link';
import { Activity, ArrowLeft, BookOpen, CheckCircle2, Database, Lock, ShieldAlert } from 'lucide-react';
import { BrandAttribution } from '@/components/ui/BrandAttribution';
import { ThemeToggle } from '@/components/ui/ThemeToggle';

export default function MethodologyPage() {
  const formulas = [
    {
      title: '1. Dead & Delisted Cohort Backtester, DSR / MinBTL & Cornish-Fisher Tail Risk',
      source: 'src/domain/backtest/{engine,validation,statistics,track-record,basket}.ts · CoinGecko /coins/list?status=inactive',
      equations: [
        'Exact PnL Accounting: Net_PnL = Gross_PnL − Fee_Drag − Slippage_Drag (strict cent-level identity)',
        'Deflated Sharpe Ratio (Bailey & López de Prado 2014): DSR = Φ[(SR − E[max SR]) · √(T − 1) / √(max(0.0001, 1 − γ₃·SR + ((γ₄ − 1)/4)·SR²))]. SR is per return interval, T counts returns, not candles.',
        'MinTRL (95%, one-sided) is the smallest T for which the DSR z-score reaches 1.6448536269514722. It holds the observed Sharpe, trial benchmark and moments fixed. No finite T works at or below that benchmark. Missing variation or no trades is N/A. Counts above the safe integer range are not reported.',
        'The median spacing of the bars actually used sets the annualization rate, including daily fallback. A return count is not a calendar forecast. A sufficient sample must meet both MinTRL and the separate minimum backtest length (MinBTL).',
        'Cornish-Fisher 4-Moment mVaR/mES (Boudt et al. 2008 analytical Edgeworth left-tail integral + φ(z99)) + Maillard (2018) Monotonicity Guard: the derivative must be positive throughout [−3.5, 3.5] or the correction is skipped. A flat series does not establish a tail estimate. Includes 500-iteration central 90% bootstrap intervals (5th–95th percentiles). Historical 99% CVaR averages the worst 1% of return mass with a fractional cutoff',
        '6 Strategy Families (EMA, Z-Score, Vol-Breakout, RSI Mean-Reversion, Donchian Channel, Buy & Hold) + Next-Bar Open fills use the actual opening price of the following candle',
        'Walk-forward validation requires 30 usable candles. The same rule runs independently on the first 60% (rounded down) and the remaining bars. A window without a trade has no measured return or Sharpe. Overfit risk needs both windows. Sharpe drift also requires |in-sample Sharpe| ≥ 0.1.',
        'The 3×3 sensitivity grid receives a grade only when all nine variations traded out of sample. For Sharpe trial calibration only, idle rules use a cash baseline. Before a split is possible, calibration uses full-history trials, not unseen evidence.',
        'Dead-Pool Terminal Carry-Forward & Percentage-Point (pp) Gap Diagnostics: multi-pool equity curves align on calendar timestamps through the latest live bar; Survivorship Bias Gap & Asset B&H Gap are reported in percentage points (pp) using exact unweighted arithmetic means, paired with leave-one-out single-pool outlier attribution, window-alignment counts, and explicit N/A handling when either comparison group is absent',
        'Strict Economic Classifier (classifyCohortPool): DEAD_DELISTED (status=inactive); DRAWDOWN_COLLAPSED only if Return ≤ −35% & (DD ≥ 70% OR TVL < $25K) or Return ≤ −10% and TVL < $10K',
      ],
    },
    {
      title: '2. Yang-Zhang Vol, Continuous 1st-Passage CLMM Breach, Milionis σ* & Hedged Carry',
      source: 'src/domain/{shared/volatility,lp/carry-hedging,lp/evaluator}.ts · CoinGecko /pools + 168h OHLCV + /derivatives',
      equations: [
        'Range Volatility Hierarchy (buildVolatilityProfile): compares Close-to-Close (1×) vs Parkinson (5.2×), Garman-Klass (7.4×) & Yang-Zhang (14× drift & open-jump invariant), auto-falling back to C2C if >35% of thin-pool bars are zero-range',
        'Continuous 1st-Passage Barrier Prob (Reflection Principle): P_touch(τ) ≥ P_terminal(τ) captures intrahorizon path breaches that revert before expiry',
        'Active-Pool CLMM Concentration Normalization & Capital Dilution: normalizes CLMM fee density relative to baseline active ticks (10× for ≤5 bps tiers, 6× otherwise) and scales by Reserve / (Reserve + Capital), preventing 2,000%+ synthetic APR inflation while preserving geometric Milionis LVR scaling',
        'Unified Asymmetric & Out-of-Range CLMM IL (evaluateClmmRatio): handles ±1%, -60%/+100%, and single-sided out-of-range bounds cleanly with exact token-weighted HODL benchmarks',
        'Delta-Hedged 0.5× Short-Perp Carry: Hedged_Carry = Fee_APR − LVR_APR − Rebal_APR + 0.5 × AnnPerpFunding (+funding pays short hedger; tokens without direct perps stay cleanly Unhedged without SOL proxy mismatch)',
        'Simulated Breach Halt: strictly zeroes accrued fees ($0) out-of-range and warns on 100% Toxic Base-Asset Conversion when r ≤ Pa',
      ],
    },
    {
      title: '3. Jupiter quote tiers, split scenarios and cross-venue comparisons',
      source: 'src/domain/{execution/cross-dex,execution/matrix,portfolio/correlation}.ts · Jupiter v1 + CoinGecko OHLCV',
      equations: [
        'Cross-DEX Dislocation Audit ($5K Clip): Net_Spread_bps = max(0, Gross_Spread_bps − Buy/Sell_Pool_Fees − Reserve_Impact_bps − 2 bps Priority Tip)',
        'Jupiter v1: $100 reference, $1K, $5K, $25K and exact order size. A split matching a quoted tier uses that quote. Other clips use linear interpolation or the nearest endpoint, not a live split quote. Raw quotes cache for 30s, curves and matrices for 45s each; reported ages date the snapshot, not its oldest underlying quote. These are not guaranteed fills.',
        'Replay holds current modeled impact fixed over complete hourly price windows. For equal-dollar buys, each clip buys USD × (1 − impact) / price tokens. Equal-token sells receive units × price × (1 − impact) dollars. Compare outputs at the initial price. Windows overlap and ties are not wins.',
        'Split schedules model 1–48h with volume floors of $10K/day and $500/hour. Drift_90%(bps) = 1.64485 × σ_1h × √(τ / 3) × 10,000. Hourly volatility comes from hourly returns, scaled daily returns or a labeled 1.2% assumption',
        'Crash-Tail Dependence Matrix (/api/correlation, lazy Tab 3 only): compares 30d/60d/90d Pearson (ρ), Spearman Rank & conditional SOL Bottom-25% Crash-Tail Beta across Solana tokens & tokenized xStocks',
        'Executable RWA Net Arb Spread: Net_Arb = max(0, |Gross_Spread_bps| − RoundTrip_Swap_And_Priority_bps) paired with NYSE/Nasdaq session detection',
      ],
    },
    {
      title: '4. Wallet Reconciliation, Unicode Homoglyph Quarantine & Empirical 30d β',
      source: 'src/domain/portfolio/{risk-engine,stress}.ts · Solana RPC + CoinGecko /wallets + /pnl',
      equations: [
        'Full 150-Token Portfolio Valuation & Stress Parity: evaluates 100% of valued holdings (up to 150 accounts) before computing NAV, HHI, empirical betas, and stress scenarios; EURC & USDG classified as zero-beta STABLE settlement assets',
        'Strict 32-Byte Ed25519 Base58 & Unicode Homoglyph Defense: decodes pubkeys strictly to 32 bytes (rejecting truncated addresses), blocks Fullwidth/Zero-Width/Bidi/Cyrillic spoofs + reserve-ratio phantom airdrops, and falls back gracefully to CoinGecko balances on RPC degradation',
        'Herfindahl-Hirschman Index: HHI = ∑(w_i%)² ∈ [0, 10,000] | Empirical 30d Beta: β_i = Cov(r_i, r_SOL) / Var(r_SOL)',
        'True Net Exit Value = Paper_Marks − ∑ min(0.90, Value_i / Pool_TVL_i) × Value_i (stables remain 1:1 cash)',
        'Monotonic Realizable Stress Theorem: V_post = ∑ V_i · (1 + Shock_i) · (1 − min(0.95, Freeze · Value_i / TVL_i)) guarantees 0 ≤ Post-Stress ≤ Current True Exit Value ≤ Paper NAV unconditionally',
      ],
    },
  ];

  const auditChecks = [
    {
      claim: 'Whale Wallet Prioritization Fixed',
      proof: 'prioritizeWalletMintsForPricing guarantees SOL & USDC rank #1/#2 before batch slicing on 250+ SPL wallets (unit-tested).',
    },
    {
      claim: 'Sample selection',
      proof: 'CoinGecko inactive status takes priority. Each member uses up to 90 daily bars by default. Their first and last dates can differ.',
    },
    {
      claim: 'Zero Synthetic Slippage & Blink Safety',
      proof: 'recommendTwapSplits returns 1 clip / $0 saved if deep; Blink queries concurrent $100 vs $1K Jupiter quotes & Top-Pool TVL.',
    },
    {
      claim: 'Monotonic Realizable Stress & Strict Security Hardening',
      proof: 'Full 150-token stress parity guarantees 0 ≤ Severe ≤ Moderate+Freeze ≤ Base ≤ TrueExit ≤ PaperNAV; cryptographic per-request Nonce + SHA-256 CSP (zero unsafe-inline in script-src), route-namespaced LRU rate limits with X-RateLimit-Reset & no 503 health caching.',
    },
  ];

  const limitations = [
    'Signal fills use the selected bar close or next open. A low touching the stop exits at the lower of the stop and bar open. Remaining positions close on the final candle. Slippage stress does not simulate MEV.',
    'Historical candidates use token candles with inactive sources enabled. Other candidates use pool candles. The sample excludes missing liquidity and histories with fewer than six bars. Failed lookups are listed separately. This retrospective comparison cannot estimate population bias.',
    'CoinGecko /derivatives returns the top 100 global perpetual tickers by open interest; a missing direct match may use a labeled SOL benchmark only if both a SOL mark and a current SOL spot reference are available.',
    'Almgren-Chriss drift cones and LP breach probabilities assume lognormal price diffusion calibrated to trailing realized volatility.',
  ];

  return (
    <div className="min-h-screen overflow-x-hidden bg-tq-bg text-tq-ink">
      <div className="mx-auto max-w-5xl px-3 py-6 sm:px-4 sm:py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-tq-border pb-4">
          <div className="flex min-w-0 items-center gap-3">
            <BookOpen className="h-6 w-6 shrink-0 text-tq-accent" />
            <div className="min-w-0">
              <h1 className="font-display break-words text-xl font-bold text-tq-ink-strong sm:text-2xl">
                TailQuant v13.2 — Mathematical Methodology &amp; Verification
              </h1>
              <p className="text-xs text-tq-muted">
                Full formula transparency, non-custodial security controls &amp; explicit model boundaries
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ThemeToggle />
            <Link
              href="/brief"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded border border-tq-border bg-tq-surface px-3 py-1.5 text-xs font-semibold text-tq-warn hover:border-tq-accent lg:min-h-0"
            >
              <Activity className="h-3.5 w-3.5" />
              60s Risk Brief
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded border border-tq-border bg-tq-surface px-3 py-1.5 text-xs font-semibold text-tq-pos hover:border-tq-accent lg:min-h-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Terminal
            </Link>
          </div>
        </div>

        <div className="space-y-3.5">
          <section className="rounded-md border border-tq-border border-l-2 border-l-[var(--tq-accent)] bg-tq-surface p-4 sm:p-5">
            <h3 className="mb-3 inline-flex items-center gap-2 text-sm font-bold text-tq-pos">
              <Lock className="h-4 w-4" />
              Can You Trust These Numbers? · Verification &amp; Security Ledger
            </h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {auditChecks.map((item) => (
                <div key={item.claim} className="rounded border border-tq-border bg-tq-surface-alt p-3">
                  <div className="text-xs font-semibold text-tq-ink-strong">{item.claim}</div>
                  <div className="mt-1 text-[11px] text-tq-muted">{item.proof}</div>
                </div>
              ))}
            </div>
          </section>

          {formulas.map((f) => (
            <section
              key={f.title}
              className="rounded-md border border-tq-border bg-tq-surface p-4 sm:p-5"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="min-w-0 break-words text-sm font-bold text-tq-pos">{f.title}</h3>
                <span className="min-w-0 break-words [overflow-wrap:anywhere] tq-code text-[11px] text-tq-muted">{f.source}</span>
              </div>
              <ul className="space-y-1.5 tq-code text-xs text-tq-ink">
                {f.equations.map((eq) => (
                  <li key={eq} className="flex min-w-0 items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-tq-info" />
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">{eq}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          <section className="rounded-md border border-tq-border border-l-2 border-l-[var(--tq-warn)] bg-tq-surface p-4 sm:p-5">
            <h3 className="mb-2 inline-flex items-center gap-2 text-sm font-bold text-tq-warn">
              <ShieldAlert className="h-4 w-4" />
              Explicit Model Assumptions &amp; Risk Boundaries
            </h3>
            <ul className="list-disc space-y-1.5 pl-5 text-xs text-tq-muted">
              {limitations.map((lim) => (
                <li key={lim}>{lim}</li>
              ))}
            </ul>
          </section>

          <section className="rounded-md border border-tq-border bg-tq-surface p-4 text-xs text-tq-muted sm:p-5">
            <h3 className="mb-2 inline-flex items-center gap-2 text-sm font-bold text-tq-ink-strong">
              <Database className="h-4 w-4 text-tq-pos" />
              Data Attribution &amp; Unit Test Reproducibility
            </h3>
            <p className="mb-2">
              All historical candles, inactive coin directories, trade prints, top holder distributions, derivatives funding, token prices, wallet balances/PnL, and tokenized equity feeds are served strictly server-side from{' '}
              <a
                href="https://www.coingecko.com/en/api"
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[44px] items-center font-semibold text-tq-pos hover:underline lg:inline lg:min-h-0"
              >
                CoinGecko API (Analyst Plan)
              </a>{' '}
              and GeckoTerminal onchain endpoints, paired with Solana Mainnet JSON-RPC and Jupiter Swap
              v1.
            </p>
            <div className="mb-3">
              <BrandAttribution showDisclaimer={true} />
            </div>
            <p className="break-words tq-code text-[11px] text-tq-muted">
              Reproduce automated architectural, mathematical &amp; security verification locally with: <code>npm run check:arch</code> (99 Vitest specs across 16 test files + ESLint <code>max-lines</code> + Dependency Cruiser).
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
