import Link from 'next/link';
import { Activity, ArrowLeft, BookOpen, CheckCircle2, Database, Lock, ShieldAlert } from 'lucide-react';

export default function MethodologyPage() {
  const formulas = [
    {
      title: '1. Dead & Delisted Cohort Backtester + 60/40 Walk-Forward + 3×3 Stability',
      source: 'src/domain/backtest/{engine,validation,basket}.ts · CoinGecko /coins/list?status=inactive',
      equations: [
        'Exact PnL Accounting: Net_PnL = Gross_PnL − Fee_Drag − Slippage_Drag (strict cent-level identity)',
        'Walk-Forward Validation (60/40 IS/OOS): splits chronological OHLCV into first 60% In-Sample vs unseen final 40% Out-of-Sample to flag data-snooped Sharpe cliff drops',
        '3×3 Parameter Neighborhood Stability Grid: evaluates 9 local parameter perturbations on OOS bars to detect brittle spikes vs flat robust plateaus',
        'Dynamic Liquidity Slippage: Slippage_bps = min(2500, (2 + 10,000 × Position_USD / Pool_Reserve_USD) × Stress_Multiplier)',
        'Strict Economic Classifier (classifyCohortPool): DEAD_DELISTED (status=inactive); DRAWDOWN_COLLAPSED only if Return ≤ −35% & (DD ≥ 70% OR TVL < $25K) or TVL < $10K',
      ],
    },
    {
      title: '2. Continuous 1st-Passage CLMM Breach, Milionis LVR Bleed & Fee Halt',
      source: 'src/domain/lp/{math,breach-lvr,evaluator}.ts · CoinGecko /pools + 168h OHLCV + /top_holders',
      equations: [
        'CPMM Exact IL: IL_cpmm(r) = 2√r / (1 + r) − 1   (verified r = 2.0 → −5.7191%)',
        'Continuous 1st-Passage Barrier Prob (Reflection Principle): P_touch(τ) ≥ P_terminal(τ) captures intrahorizon path breaches that revert before expiry',
        'LVR Arbitrage Bleed (Milionis et al.): Expected_LVR = (σ² × Eff × √τ / 8) × P_in_range, separated cleanly from discrete Rebalance Gas/Slippage Drag',
        'Simulated Breach Halt: strictly zeroes accrued fees ($0) out-of-range and warns on 100% Toxic Base-Asset Conversion when r ≤ Pa',
        'Breakeven Daily Turnover = (|Expected_IL + Rebal_Drag| / Horizon_Days) / (Fee_Rate × CLMM_Efficiency × Time_In_Range)',
      ],
    },
    {
      title: '3. Per-Step Jupiter Execution, Almgren-Chriss Drift & RWA Net Arb Spread',
      source: 'src/domain/execution/{pacing,ladder,rwa-arb,matrix}.ts · Jupiter v1 + CoinGecko 720h OHLCV',
      equations: [
        'Fresh SOL Cross-Check: pulls /simple/price?ids=solana alongside CoinGecko onchain feeds',
        'Cross-Venue Basis (bps) = (Jupiter_$100_Effective − CoinGecko_Spot) / CoinGecko_Spot × 10,000 (isolated from size impact)',
        'Per-Step Live Quotes: queries Jupiter v1 for every ladder split (1×, 4×, 10×, 25×) keeping Optimal TWAP & Exit Ladder 100% locked',
        'Almgren-Chriss 90% Drift Cone: Drift_90%(bps) = 1.64485 × σ_1h × √(τ / 3) × 10,000 over volume-paced schedule τ',
        'Executable RWA Net Arb Spread: Net_Arb = max(0, |Gross_Spread_bps| − RoundTrip_Swap_And_Priority_bps) paired with NYSE/Nasdaq session detection',
      ],
    },
    {
      title: '4. Wallet Reconciliation, Unicode Homoglyph Quarantine & Empirical 30d β',
      source: 'src/domain/portfolio/{risk-engine,stress}.ts · Solana RPC + CoinGecko /wallets + /pnl',
      equations: [
        'Zero-Drop Prioritization (prioritizeWalletMintsForPricing): SOL, LSTs, stables & top CoinGecko /wallets/balances holdings ALWAYS rank ahead of batch limits on 250+ token wallets',
        'Anti-Spoof & Homoglyph Defense: blocks Cyrillic/Greek/Armenian confusable ticker spoofs (e.g. MASΚ, LΑΥER) + $0-volume phantom airdrops before NAV/HHI rollup',
        'Herfindahl-Hirschman Index: HHI = ∑(w_i%)² ∈ [0, 10,000] | Empirical 30d Beta: β_i = Cov(r_i, r_SOL) / Var(r_SOL)',
        'True Net Exit Value = Paper_Marks − ∑ min(0.90, Value_i / Pool_TVL_i) × Value_i (stables remain 1:1 cash)',
      ],
    },
  ];

  const auditChecks = [
    {
      claim: 'Whale Wallet Prioritization Fixed',
      proof: 'prioritizeWalletMintsForPricing guarantees SOL & USDC rank #1/#2 before batch slicing on 250+ SPL wallets (unit-tested).',
    },
    {
      claim: 'Economic Cohort Integrity Locked',
      proof: 'classifyCohortPool forbids tagging +402% rallies or deep pools as collapsed; default cohort opens at 90d daily horizon.',
    },
    {
      claim: 'Zero Synthetic Slippage & Blink Safety',
      proof: 'recommendTwapSplits returns 1 clip / $0 saved if deep; Blink queries concurrent $100 vs $1K Jupiter quotes & Top-Pool TVL.',
    },
    {
      claim: 'Non-Custodial Security & Secret Hygiene',
      proof: 'HTTP headers (X-Frame-Options, nosniff, Referrer/Permissions), strict base58 validation, error scrubbing, 0 bps swap fee & server-only API keys.',
    },
  ];

  const limitations = [
    'Backtest fills occur at bar close (and bar low for stop-loss checks) without sub-block MEV sandwich simulation beyond the selectable 1x/2x/3x illiquidity stress multiplier.',
    'Delisted tokens whose short-horizon 24h/7d candles ceased earlier automatically fall back to trailing 90-day inactive-source daily OHLCV so crashed tokens are never silently dropped.',
    'CoinGecko /derivatives returns the top 100 global perpetual tickers by open interest; long-tail tokens absent from top-100 OI display SOL ecosystem perp funding as benchmark.',
    'Almgren-Chriss drift cones and LP breach probabilities assume lognormal price diffusion calibrated to trailing realized volatility.',
  ];

  return (
    <div className="min-h-screen bg-tq-bg text-slate-200">
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-tq-border pb-4">
          <div className="flex items-center gap-3">
            <BookOpen className="h-6 w-6 text-cyan-400" />
            <div>
              <h1 className="text-xl font-bold text-white">
                TailQuant v7.0 — Mathematical Methodology &amp; Verification
              </h1>
              <p className="text-xs text-slate-400">
                Full formula transparency, non-custodial security controls &amp; explicit model boundaries
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/brief"
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/20"
            >
              <Activity className="h-3.5 w-3.5" />
              60s Risk Brief
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-md border border-tq-border bg-tq-surface px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:border-emerald-500/50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Terminal
            </Link>
          </div>
        </div>

        <div className="space-y-4">
          <section className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5">
            <h2 className="mb-3 inline-flex items-center gap-2 text-sm font-bold text-emerald-300">
              <Lock className="h-4 w-4" />
              Can You Trust These Numbers? · Verification &amp; Security Ledger
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {auditChecks.map((item) => (
                <div key={item.claim} className="rounded-lg border border-tq-border bg-tq-surface-alt p-3">
                  <div className="text-xs font-semibold text-white">{item.claim}</div>
                  <div className="mt-1 text-[11px] text-slate-300">{item.proof}</div>
                </div>
              ))}
            </div>
          </section>

          {formulas.map((f) => (
            <section
              key={f.title}
              className="rounded-xl border border-tq-border bg-tq-surface p-5"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-emerald-300">{f.title}</h2>
                <span className="font-mono-num text-[11px] text-slate-400">{f.source}</span>
              </div>
              <ul className="space-y-1.5 font-mono-num text-xs text-slate-300">
                {f.equations.map((eq) => (
                  <li key={eq} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                    <span>{eq}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          <section className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-5">
            <h2 className="mb-2 inline-flex items-center gap-2 text-sm font-bold text-amber-300">
              <ShieldAlert className="h-4 w-4" />
              Explicit Model Assumptions &amp; Risk Boundaries
            </h2>
            <ul className="list-disc space-y-1.5 pl-5 text-xs text-slate-300">
              {limitations.map((lim) => (
                <li key={lim}>{lim}</li>
              ))}
            </ul>
          </section>

          <section className="rounded-xl border border-tq-border bg-tq-surface p-5 text-xs text-slate-300">
            <h2 className="mb-2 inline-flex items-center gap-2 text-sm font-bold text-white">
              <Database className="h-4 w-4 text-emerald-400" />
              Data Attribution &amp; Unit Test Reproducibility
            </h2>
            <p className="mb-2">
              All historical candles, inactive coin directories, trade prints, top holder distributions, derivatives funding, token prices, wallet balances/PnL, and tokenized equity feeds are served strictly server-side from{' '}
              <a
                href="https://www.coingecko.com/en/api"
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-emerald-400 hover:underline"
              >
                CoinGecko API (Analyst Plan)
              </a>{' '}
              and GeckoTerminal onchain endpoints, paired with Solana Mainnet JSON-RPC and Jupiter Swap
              v1.
            </p>
            <p className="font-mono-num text-[11px] text-slate-400">
              Reproduce automated architectural, mathematical &amp; security verification locally with: <code>npm run check:arch</code> (39 Vitest specs across 4 test files + ESLint <code>max-lines</code> + Dependency Cruiser).
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
