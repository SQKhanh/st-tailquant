import Link from 'next/link';
import { Activity, ArrowLeft, BookOpen, CheckCircle2, Database, Lock, ShieldAlert } from 'lucide-react';

export default function MethodologyPage() {
  const formulas = [
    {
      title: '1. Dead & Delisted Cohort Backtester + Strict Cohort Classifier',
      source: 'src/lib/backtest.ts · CoinGecko /coins/list?status=inactive + include_inactive_source=true',
      equations: [
        'Exact PnL Accounting: Net_PnL = Gross_PnL − Fee_Drag − Slippage_Drag (strict cent-level identity)',
        'Dynamic Liquidity Slippage: Slippage_bps = min(2500, (2 + 10,000 × Position_USD / Pool_Reserve_USD) × Stress_Multiplier)',
        'Strict Economic Classifier (classifyCohortPool): DEAD_DELISTED (status=inactive); DRAWDOWN_COLLAPSED only if Return ≤ −35% & (DD ≥ 70% OR TVL < $25K), or losing <$10K TVL — positively trending pools (+400%) are NEVER mislabeled COLLAPSED',
        'Historical Tail Risk: 95% VaR = |Q_0.05(r_bar)|; 99% CVaR = mean(worst 3% negative bar returns) ≥ VaR',
        'Dual Survivorship Bias: exposes BOTH Strategy Net Return Gap and Underlying Universe Buy-and-Hold Gap',
      ],
    },
    {
      title: '2. Concentrated LP Diffusion, Breach Probability, Toxic Conversion & Rebalance Drag',
      source: 'src/lib/lp-math.ts · CoinGecko /tokens/{mint}/pools + 168h OHLCV + /top_holders',
      equations: [
        'CPMM Exact IL: IL_cpmm(r) = 2√r / (1 + r) − 1   (verified r = 2.0 → −5.7191%)',
        'Out-of-Range Breach Prob: P_out = N(z_low) + (1 − N(z_high)) under lognormal diffusion calibrated to 168h realized σ; simulated breach strictly sets accrued fees to $0 (halted) rather than adding phantom 30d fee credits',
        'Exact Toxic Asset Composition: computes w_base(r) ∈ [0%, 100%]; warns explicitly at 100% base token when r ≤ Pa',
        'Rebalance & Priority-Fee Overhead: deducts expected horizon rebalance swap slippage + Solana priority fees from CLMM Net Edge vs HODL',
        'Breakeven Daily Turnover = (|Expected_IL + Rebal_Drag| / Horizon_Days) / (Fee_Rate × CLMM_Efficiency × Time_In_Range)',
      ],
    },
    {
      title: '3. Per-Step Jupiter Execution, Almgren-Chriss Drift Cone & US Equity Sessions',
      source: 'src/lib/execution.ts · src/lib/rwa-session.ts · Jupiter Quote v1 + CoinGecko /simple/price + 720h OHLCV + /derivatives',
      equations: [
        'Fresh SOL Cross-Check: pulls /simple/price?ids=solana with updated_at telemetry alongside CoinGecko onchain feeds',
        'Cross-Venue Basis (bps) = (Jupiter_$100_Effective − CoinGecko_Spot) / CoinGecko_Spot × 10,000 (isolated from size impact)',
        'Per-Step Live Quotes: queries Jupiter v1 for every ladder split (1×, 4×, 10×, 25×) keeping Optimal TWAP & Exit Ladder 100% locked',
        'Almgren-Chriss 90% Price-Drift Cone: Drift_90%(bps) = 1.64485 × σ_1h × √(τ / 3) × 10,000 over volume-paced schedule τ',
        'US Equity Session Regime: classifies NYSE/Nasdaq hours (Open, Pre/After-Hours, Weekend Closed Snap-Back Risk) across 7 live Solana xStocks',
      ],
    },
    {
      title: '4. Wallet Reconciliation, Prioritized Batching, Empirical 30d Beta & Historical PnL',
      source: 'src/lib/solana.ts · src/lib/wallet-risk.ts · Solana RPC + CoinGecko /wallets/{addr}/balances + /pnl',
      equations: [
        'Zero-Drop Prioritization (prioritizeWalletMintsForPricing): SOL, LSTs, stables & top CoinGecko /wallets/balances holdings ALWAYS rank ahead of batch limits on 250+ token wallets',
        'Herfindahl-Hirschman Index: HHI = ∑(w_i%)² ∈ [0, 10,000] (10,000 = 100% single asset; <1,500 Diversified)',
        'Empirical 30d Beta: β_i = Cov(r_{i,30d}, r_{SOL,30d}) / Var(r_{SOL,30d}) using aligned daily CoinGecko OHLCV log returns',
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
    <div className="min-h-screen bg-[#090d16] text-slate-200">
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <BookOpen className="h-6 w-6 text-cyan-400" />
            <div>
              <h1 className="text-xl font-bold text-white">
                TailQuant v5.1 — Mathematical Methodology &amp; Verification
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
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#111827] px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:border-emerald-500/50"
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
                <div key={item.claim} className="rounded-lg border border-slate-800 bg-[#0b101b] p-3">
                  <div className="text-xs font-semibold text-white">{item.claim}</div>
                  <div className="mt-1 text-[11px] text-slate-300">{item.proof}</div>
                </div>
              ))}
            </div>
          </section>

          {formulas.map((f) => (
            <section
              key={f.title}
              className="rounded-xl border border-slate-800 bg-[#111827] p-5"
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

          <section className="rounded-xl border border-slate-800 bg-[#111827] p-5 text-xs text-slate-300">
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
              Reproduce automated mathematical &amp; security verification locally with: <code>npm test</code> (23 Vitest specs in <code>src/lib/quant.test.ts</code>).
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
