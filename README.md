# TailQuant — Solana trading and liquidity risk

> **Long Tail Hackathon Submission · Track: Trading & Financial Markets with CoinGecko Data**  
> **Track Lens:** *"The numbers must be right and the risk visible. You don't need to show profits."*

- **Live Production App:** [https://st-tailquant.vercel.app](https://st-tailquant.vercel.app)
- **60-Second Executive Risk Memo:** [https://st-tailquant.vercel.app/brief](https://st-tailquant.vercel.app/brief)
- **Verification Ledger & Formulas:** [https://st-tailquant.vercel.app/methodology](https://st-tailquant.vercel.app/methodology)
- **Public Repository:** [https://github.com/SQKhanh/st-tailquant](https://github.com/SQKhanh/st-tailquant)
- **Demo Video (<= 3 min):** [https://youtu.be/s4hi8ws7s8g](https://youtu.be/s4hi8ws7s8g) (`2m17s` live walkthrough)

How much of a strategy survives fees, price impact and the pools that stopped trading? TailQuant lets Solana traders replay the result, then inspect executable size and LP risk before putting capital to work. The sample workflow is read-only.

---

## CoinGecko Attribution & Model Independence Notice

**Data provided by [CoinGecko API](https://www.coingecko.com/en/api)** · On-chain DEX pool data by GeckoTerminal.

CoinGecko supplies candles, pool data, trades, holder distribution, inactive directory entries, wallet data and market references. TailQuant computes the classifications, P&L, risk estimates and scenario comparisons. See [methodology](src/app/methodology/page.tsx) for assumptions.

---

## Start with a position

1. Open **DEX Backtester**. On the default $10,000 illustration, compare net P&L with the cost of fees and slippage. Select **2x** to stress modeled market impact. The sample can change on refresh.
2. Open **Sample details**. Check missing sources, actual dates and the effect of leaving one pool out. **Export → JSON** preserves the run. The CSV provides a row per included pool.
3. Select **Verify in Brief** in the same tab. You can export the held backtest immediately; a warning marks other markets as excluded until they finish loading. The first section keeps the loaded basket fixed while the other sections query the standard scenarios. Compare estimated dollar savings from splitting a $25,000 order with the price drift over that schedule. Open the quoted asset to inspect its route.
4. Use **LP Planner** to change the range or shock the price. **Wallet Risk** can read a public sample address without connecting a wallet.

### What the sample measures

The default request takes up to 90 daily candles **per series**. It draws up to three benchmark pools, four trending, two new and three small pools, plus four historical seed mints and up to two more inactive directory picks. You can add six custom pools. Historical candidates use CoinGecko token candles with inactive sources enabled and matching pool metadata. Other runs use pool candles. Pool addresses are deduplicated. Different pools may share a mint.

- **Asset B&H Gap** is the mean first-to-last close return of survivors minus the mean for all included rows. **Strategy gap** uses modeled net returns. Both use equal weights and percentage points. Survivor status is assigned after observation. The comparison describes this selected sample and cannot estimate population bias.
- Each run uses an equal share of the capital. The chart holds cash before each history starts and carries its final value forward. Calendar dates and bar counts differ. The secondary check requires every timestamp in the latest requested window and both groups. An absent comparison is shown as **N/A**.
- A price at the final candle does not prove an exit was possible. Slippage uses a reserve-based approximation. The default charges 25 bps per side. A zero input selects the pool fee. **Bar Close** assumes an immediate fill at the signal close. **Next Bar Open** uses the following candle's open.
- The computation excludes histories shorter than six candles and reports failed lookups separately. Missing discovery sources leave the candidate population unknown. If no member is usable, the API responds with 422 for insufficient history or 503 for unavailable inputs.
- In JSON, `cohortMeta.sampledAt` identifies the run and `cohortMeta.oldestInputAt` dates the oldest retrieved market input. Inspect `matchedWindow`, `fetchFailures`, `sourceFailures` and `skippedShortHistoryPools`. Legacy `unbiased*` keys mean the full **included sample**. For an independent check, recompute `100 × (last price / first price − 1)` from each `runs[].result.equityCurve`. The main result retains outliers.
- A permalink reruns the inputs. A direct visit to `/brief` loads the default scenarios. A brief opened from Backtester holds **only the last completed basket in this tab**. Its Refresh button updates the other sections. For this handoff the client requests `/api/brief?basket=omit`, so the server skips a second backtest; a direct brief uses its own full-response cache. A browser reload, shared link, superseded handoff or unfinished basket leaves section 1 empty instead of silently substituting another run. Use the exported JSON to preserve the exact market snapshot.
- **Brief RPC receipt:** A positive safe-integer Solana slot is shown with the UTC time the server received it, not the block time or desk connection status. The report assembly time and the basket sampling time remain separate. A missing or invalid slot is N/A in the report and both exports; older reports with a valid slot but no receipt say “RPC time unavailable.” Refreshing a cached Brief does not advance those observations.
- **Reconcile net P&L:** sum the `netPnlUsd` column of the cohort CSV. It must equal final sample net equity minus starting capital. The survivor comparison uses the same total capital reallocated to survivors, not the sum of their original allocations. A fully surviving sample has no separate control group. The legacy JSON fields for raw arithmetic differences may be zero in that case; the reported comparisons in cohortMeta, the UI and CSV are unavailable. The aligned check is an asset return comparison, not the strategy result.
- **Risk and size:** Historical 99% expected shortfall averages the worst 1% of per-bar return mass, including a fractional boundary observation. With fewer than 100 bars this is the worst single bar, not a precise estimate of rare losses. The central 90% bootstrap interval uses the 5th and 95th percentiles over 500 resamples. Non-hold entries target 1–100% of remaining cash, limited to 10% of pool reserves including entry costs. Slippage is capped at 2,500 bps per fill.
- **Quote integrity:** Execution, Matrix and Brief accept whole dollars from $100 to $5,000,000. Impact requires a verified $100 reference and the exact order tier. Quotes must match both mints and the atomic input, and return a positive unsigned 64-bit output. Sell orders whose rounding changes the displayed cent are excluded. Unavailable data is not evidence of a failed route. Cached market snapshots are not firm quotes.
- **Verify the split example:** check coverage and the quote basis, then compare `order USD × (one-clip bps − split bps) / 10,000` against the 90% drift band `±1.64485 × order USD × hourly σ × √(hours / 3)`. Use decimal σ. The bounds are scenarios, not expected profit or a guarantee. A negative advantage means the split is **more expensive**. The schedule targets 25 bps, not the cheapest fill. Matrix, pacing and ladder report the same signed difference for a given clip count. A missing comparison is **N/A**, not zero. A missing reference is **N/A**, never a synthetic dollar price. Where hourly volatility cannot be estimated, the model identifies daily scaling or an explicit 1.2% hourly assumption. **Copy MD** and **Export CSV** carry the comparison and data warnings.

### Additional tools

| Desk | Inspect |
| --- | --- |
| [Single pool](src/domain/backtest/engine.ts) | EMA, RSI, Donchian, Z-score, volume and buy-and-hold strategies, 60/40 walk-forward results, parameter sensitivity, drawdown and trade costs |
| [LP replay](src/domain/lp/path-replay.ts) | Historical pair-ratio candles, time in range, fee assumptions, rebalancing and loss versus holding |
| [Execution](src/domain/execution/ladder.ts) | Jupiter size quotes relative to a small quote, replayed schedules, funding, basis and tokenized assets |
| [Wallet](src/features/wallet/WalletRiskTab.tsx) | Holdings, concentration, modeled exit value, stress and execution quality |

---

## Engineering Specifications & Harness Architecture

| Spec Document | Purpose |
|---|---|
| [`docs/01-PRD.md`](docs/01-PRD.md) | Product Requirements, Non-Goals & Success Metrics |
| [`docs/02-THEORY-AND-BENCHMARK.md`](docs/02-THEORY-AND-BENCHMARK.md) | Mathematical Models, Quant Upgrades (WF, LVR, Net Arb) & Invariants |
| [`docs/03-ARCHITECTURE.md`](docs/03-ARCHITECTURE.md) | 4-Layer DDD Boundaries (`domain`, `adapters`, `services`, `features`) & `/api/brief` BFF |
| [`docs/04-UX-CONTRACT.md`](docs/04-UX-CONTRACT.md) | Dashboard layout, Precision Rules & Responsive Guarantees |
| [`docs/05-OPERATIONS-RUNBOOK.md`](docs/05-OPERATIONS-RUNBOOK.md) | Cache/Redis Store, Structured Telemetry, Security Boundaries & Rollout |
| [`docs/06-EXECUTION-PLAN.md`](docs/06-EXECUTION-PLAN.md) | Atomic Slice Roadmap & Mechanical Harness Gates (`npm run check:arch`) |

---

## Screenshots

Captured from the local production build with live provider responses. The partial-sample warning stays visible when a lookup fails. Figures change with each market snapshot.

**Backtest** — compare the same capital across the full sample and the survivor subset.
![Solana basket net P&L, equity curves and pool dates](docs/screenshots/tab1-backtester-basket.png)

**LP Planner** — move the range and inspect where the position stopped earning fees.
![SOL and USDC range replay and price shock](docs/screenshots/tab2-lp-risk-lab.png)

**Execution Auditor** — weigh lower price impact against the uncertainty of waiting.
![Jupiter size quotes, execution ladder and drift estimates](docs/screenshots/tab3-execution-rwa.png)

**60s Brief** — review the sample and a dollar-sized execution decision.
![Light theme risk brief with sample coverage and order splitting estimates](docs/screenshots/v8-brief-light.png)

---

## How CoinGecko API is Used

All CoinGecko Analyst calls run **strictly server-side** inside [`src/adapters/coingecko/`](src/adapters/coingecko/index.ts) (`pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`) backed by bounded LRU (`1,000` keys) / optional Upstash Redis TTL caching, `15m` stale-while-error fallback, with credentials kept on the server.

| CoinGecko Analyst Endpoint | Purpose in TailQuant |
|---|---|
| `/coins/list?status=inactive&include_platform=true` | Identify inactive Solana mints and sample historical candidates |
| `/onchain/networks/solana/tokens/{mint}/ohlcv/{tf}?include_inactive_source=true` | Historical candles for delisted/collapsed Solana coins |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{day\|hour\|minute}` | Up to 90 daily candles per series, `720h` hourly replay, `168h` realized vol, VaR/CVaR & `30d` Beta |
| `/simple/price?ids=solana&include_last_updated_at=true` & `/simple/token_price` | Fresh SOL spot benchmark, token valuation & Solana xStocks arbitrage basis |
| `/onchain/wallets/{address}/balances` & `/pnl?networks=solana` | Priority wallet valuation cross-check & realized/unrealized PnL attribution |
| `/onchain/networks/solana/trending_pools`, `/new_pools`, `/search/pools` | Live Solana DEX pool discovery and arbitrary pool search |
| `/onchain/networks/solana/pools/{pool}/trades` & `/tokens/{mint}/top_holders` | Live pool microstructure OFI/VWAP spread & Top-10 whale concentration |
| `/derivatives` & `/derivatives/exchanges/{id}` | Global + Binance/Bybit/OKX perp funding, OI & spot-carry divergence |
| `/coins/markets?category=tokenized-stock` | Tokenized US equity & ETF RWAs on Solana (`xStocks`, `Ondo`) |

---

## How Solana is Used

- **Solana Mainnet JSON-RPC ([`src/adapters/solana-rpc.ts`](src/adapters/solana-rpc.ts)):** Live `getBalance`, `getTokenAccountsByOwner` (classic SPL Token + Token-2022), and batched `getMultipleAccounts` (`jsonParsed` mint/freeze authority audits).
- **Jupiter Swap API v1 ([`src/adapters/jupiter.ts`](src/adapters/jupiter.ts)):** Parallel per-step execution quoting (`1×`, `4×`, `10×`, `25×` + `$100` concurrent baseline + custom order size) and non-custodial unsigned swap transaction generation (`0 bps` platform fee).
- **Solana Actions & Blinks v2.1.3 ([`src/app/actions.json/route.ts`](src/app/actions.json/route.ts), [`src/app/.well-known/actions.json/route.ts`](src/app/.well-known/actions.json/route.ts), [`src/app/api/actions/quote/[mint]/route.ts`](src/app/api/actions/quote/[mint]/route.ts)):** CORS-compliant `GET` Blink metadata cards (`$1K Impact` + `Top Pool TVL`), non-custodial `POST` unsigned transaction construction, and browser **Wallet Standard / Phantom / Solflare** connection (`Connect Wallet` + `Sign & Send`).
- **System Telemetry (`GET /api/health`):** Exposes `{ ok, timestamp, stale, version: "13.2.0", commitSha, cacheBackend, upstashConfigured, services }` with positive-only 30s TTL caching (`no-store` on `503`), strict Nonce + SHA-256 `Content-Security-Policy` headers (`src/middleware.ts`, zero `'unsafe-inline'` in `script-src`), and route-namespaced `X-RateLimit-*` + `X-RateLimit-Reset` headers.
  - **Desk event** is a result load (including local cache), not market freshness. **Probe** records the last provider check, not continuous uptime. Visible tabs check once per minute and when returning to the tab. Cached reports expire on screen at 60 seconds from their server timestamp; an explicit stale flag, invalid date or clock reversal never grants extra time. A partial 503 keeps only independently validated services. Missing or expired RPC evidence yields a null audit slot.
  - **Jupiter SOL** scales a 0.1 SOL → USDC test quote to a per-SOL indication. Its own receipt time (`observedAtMs`) expires independently, even when served inside a newer health response. This is not a USD spot price or a tradable one-SOL quote.

---

## Local Setup & Reproducibility

### Prerequisites
- Node.js and npm (tested on Node `v26.2.0`)
- CoinGecko Analyst/Pro API key for full coverage. Demo tier may omit restricted endpoints.

### 1. Install & Configure Environment
```bash
git clone https://github.com/SQKhanh/st-tailquant.git
cd st-tailquant
npm ci
cp .env.example .env.local
```

Configure `.env.local` (gitignored — see [`.env.example`](.env.example)):
```env
COINGECKO_API_KEY=your_coingecko_api_key_here
COINGECKO_API_TIER=pro
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
NEXT_PUBLIC_APP_URL=http://localhost:3002
```

### 2. Verify Architectural Boundaries & Math Tests, Lint & Build
```bash
npm run check:arch
npm run build
```

### 3. Run Locally
```bash
npm run start
```
Open TailQuant on **`http://localhost:3002`** (`/`, `/brief`, `/methodology`).
