import Link from 'next/link';
import { ArrowLeft, BookOpen, CheckCircle2, Database, ShieldAlert } from 'lucide-react';

export default function MethodologyPage() {
  const formulas = [
    {
      title: '1. Dead & Delisted Cohort Backtester + Survivorship Bias Model',
      source: 'src/lib/backtest.ts · CoinGecko /coins/list?status=inactive + include_inactive_source=true',
      equations: [
        'Exact PnL Accounting: Net_PnL = Gross_PnL − Fee_Drag − Slippage_Drag (strict cent-level identity)',
        'Dynamic Liquidity Slippage: Slippage_bps = min(2500, (2 + 10,000 × Position_USD / Pool_Reserve_USD) × Stress_Multiplier)',
        'Dead & Delisted Universe: Pulls inactive Solana mints via /coins/list?status=inactive and historical /tokens/{mint}/ohlcv?include_inactive_source=true',
        'Historical Tail Risk: 95% VaR = |Q_0.05(r_bar)|; 99% CVaR = mean(worst 3% negative bar returns) ≥ VaR',
        'Survivorship Bias Gap = Survivor_Only_Return (healthy surviving pools) − Unbiased_Cohort_Return (live + dead/delisted assets)',
      ],
    },
    {
      title: '2. Constant-Product (CPMM) & Concentrated (CLMM) Impermanent Loss',
      source: 'src/lib/lp-math.ts · CoinGecko /tokens/{mint}/pools + 168h OHLCV + /top_holders',
      equations: [
        'CPMM Exact IL: IL_cpmm(r) = 2√r / (1 + r) − 1   (verified r = 2.0 → −5.7191%)',
        'CLMM Range IL [Pa, Pb]: compares V_lp(r) across 3 regimes (≤ Pa 100% base, in-range, ≥ Pb 100% quote) against V_hodl(r) = x₀r + y₀',
        'Realized Volatility: σ_annual = std(ln(C_t / C_{t−1})) × √periods_per_year from sorted CoinGecko OHLCV',
        'Horizon Expected IL: Lognormal midpoint quadrature over z ∈ [−4.5, +4.5] weighting r(z) = exp(−0.5σ²τ + σ√τ·z)',
        'Breakeven Daily Turnover = (|Expected_IL| / Horizon_Days) / (Fee_Rate × CLMM_Efficiency × Time_In_Range)',
      ],
    },
    {
      title: '3. Per-Step Jupiter Execution, Almgren-Chriss Drift Cone & Perp Basis',
      source: 'src/lib/execution.ts · src/lib/jupiter.ts · Jupiter Quote v1 + CoinGecko 720h OHLCV + /derivatives',
      equations: [
        'Cross-Venue Basis (bps) = (Jupiter_$100_Effective − CoinGecko_Spot) / CoinGecko_Spot × 10,000 (isolated from size impact)',
        'Per-Step Live Quotes: Audits real Jupiter Swap v1 routes for every ladder clip size (1×, 4×, 10×, 25×), guaranteeing 1:1 Optimal TWAP alignment',
        'Almgren-Chriss 90% Price-Drift Cone: Drift_90%(bps) = 1.64485 × σ_1h × √(τ / 3) × 10,000 over schedule horizon τ (paced at 5%/10%/20% DEX volume)',
        'Historical Hourly Replay: Evaluates TWAP vs 1-clip fills across rolling trailing CoinGecko hourly OHLCV windows (net of measured Jupiter slippage)',
        'OI-Weighted Funding & Basis = ∑(Metric_k × OI_k) / ∑OI_k vs Solana DEX spot across CoinGecko /derivatives venues',
      ],
    },
    {
      title: '4. Onchain Wallet HHI, Empirical 30d Beta & Analyst Historical PnL',
      source: 'src/lib/wallet-risk.ts · Solana RPC + CoinGecko /simple/token_price + 30d OHLCV + /wallets/{addr}/pnl',
      equations: [
        'Herfindahl-Hirschman Index: HHI = ∑(w_i%)² ∈ [0, 10,000] (10,000 = 100% single asset; <1,500 Diversified)',
        'Empirical 30d Beta: β_i = Cov(r_{i,30d}, r_{SOL,30d}) / Var(r_{SOL,30d}) using aligned daily CoinGecko OHLCV log returns',
        'True Net Exit Value = Paper_Marks − ∑ min(0.90, Value_i / Pool_TVL_i) × Value_i (stables remain 1:1 cash)',
        'Wallet Historical Attribution: Realized & Unrealized USD PnL queried live from CoinGecko /onchain/wallets/{address}/pnl?networks=solana',
      ],
    },
  ];

  const auditChecks = [
    {
      claim: 'Zero Synthetic Fallback Slippage',
      proof: 'Verified in src/lib/quant.test.ts: recommendTwapSplits returns 1 clip / $0 saved when Jupiter impact is flat or ≤ 25 bps.',
    },
    {
      claim: 'Real Delisted Coins in Backtests',
      proof: 'Verified against CoinGecko /coins/list?status=inactive (3,800+ inactive Solana coins) + include_inactive_source=true OHLCV.',
    },
    {
      claim: 'CPMM r = 2.0x Math Identity',
      proof: 'Exact 2√2/(1+2)−1 = −5.719096% unit-tested; slider shock UI runs 0ms pure useMemo with 0 net::ERR_ABORTED.',
    },
    {
      claim: 'Zero Exposed API Secrets',
      proof: 'COINGECKO_API_KEY lives exclusively server-side in src/lib/coingecko.ts; never bundled into Next.js client JS.',
    },
  ];

  const limitations = [
    'Backtest fills occur at bar close (and bar low for stop-loss checks) without sub-block MEV sandwich simulation beyond the selectable 1x/2x/3x illiquidity stress multiplier.',
    'Delisted tokens whose short-horizon 24h/7d candles ceased earlier automatically fall back to trailing 90-day inactive-source daily OHLCV so crashed tokens are never silently filtered out.',
    'CoinGecko /derivatives returns the top 100 global perpetual tickers by open interest; long-tail tokens absent from top-100 OI display SOL ecosystem perp funding as benchmark (explicitly labeled).',
    'Almgren-Chriss drift cones measure Brownian lognormal volatility uncertainty over the execution window assuming time-homogeneous hourly sigma.',
  ];

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-200">
      <div className="mx-auto max-w-5xl px-4 py-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <BookOpen className="h-6 w-6 text-cyan-400" />
            <div>
              <h1 className="text-xl font-bold text-white">
                TailQuant v4.0 — Mathematical Methodology &amp; Verification
              </h1>
              <p className="text-xs text-slate-400">
                Full formula transparency, CoinGecko + Jupiter provenance &amp; explicit model boundaries
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#111827] px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:border-emerald-500/50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Terminal
          </Link>
        </div>

        <div className="space-y-4">
          <section className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5">
            <h2 className="mb-3 text-sm font-bold text-emerald-300">
              Can You Trust These Numbers? · Verification Ledger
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
              All historical candles, trade prints, top holder distributions, derivatives funding,
              token prices, and tokenized equity feeds are served strictly server-side from{' '}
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
              Reproduce automated mathematical verification locally with: <code>npm test</code> (Vitest
              suite in <code>src/lib/quant.test.ts</code>).
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
