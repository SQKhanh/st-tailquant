# 05 — Operations Runbook, Quota Budget & Evolution Roadmap

> **Scope:** Operational engineering handbook covering Day-1 developer onboarding, CoinGecko Analyst API quota economics, structured observability contracts, production incident playbooks, and infrastructure scaling from hackathon serverless to persistent institutional deployment.

---

## 1. Day-1 Engineer & Quant Onboarding

### 1.1 Mandatory Reading Order (`~45 Minutes`)
1. Root agent/repo constraints & secret safety rules (`AGENTS.md` / `.gitignore`).
2. `README.md` (live URLs, CoinGecko/Solana attribution, screenshot parity).
3. **`docs/01-PRD.md`** -> **`docs/02-THEORY-AND-BENCHMARK.md`** -> **`docs/03-ARCHITECTURE.md`** -> **`docs/04-UX-CONTRACT.md`**.
4. `src/lib/quant.test.ts` (`1,104` lines, `28` executable quantitative specs) — the canonical truth for every mathematical formula and security invariant.

### 1.2 Local Verification Workflow
```bash
# 1. Environment (NEVER commit .env.local; copy from .env.example)
cp .env.example .env.local
# Required keys:
#   COINGECKO_API_KEY=<pro_or_demo_key>
#   COINGECKO_API_TIER=pro   # "pro" -> pro-api.coingecko.com | "demo" -> api.coingecko.com
#   SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
#   NEXT_PUBLIC_APP_URL=https://st-tailquant.vercel.app

# 2. Install & verify quantitative/security baseline
npm install
npm test        # Vitest mathematical + security suite (28/28 must pass)
npm run lint    # ESLint static checks (0 errors/warnings)
npm run build   # Full Next.js 16 TypeScript + Turbopack + OG build

# 3. Local workstation (runs cleanly on isolated port 3002)
npm run start   # Serves /, /brief, /methodology, /actions.json, /api/* on localhost:3002
```

### 1.3 Pre-Merge & Production Release Gate (Vercel)
Every candidate release must pass 5 non-negotiable gates before deployment:
1. `npm test` (`100%` pass, `0` skipped specs).
2. `npm run lint` + `npm run build` (`0` TypeScript errors, all routes including `/opengraph-image` compiled cleanly).
3. Live API smoke check against `http://localhost:3002`: `GET /api/health` (`ok: true`), negative `400` checks zero-leak, and wallet/cohort/matrix parity.
4. Headless Chromium check across Desktop `1440×900` and Mobile `390×844`: `consoleErrors === 0`, `pageErrors === 0`, `scrollWidth <= 390`.
5. Secret audit: confirm zero `.env*` files staged and zero `CG-*` patterns in `.next/static` or `git log --all -p`.

---

## 2. CoinGecko Analyst API Quota & Cost Budget

**Verified Plan Constraints (CoinGecko Analyst Plan — `$129/mo`):**
- **Burst Rate Limit:** **`500 calls / minute`**
- **Monthly Allowance:** **`500,000 call credits / month`** (~`16,666 credits / day` sustainable average; 1 standard request = 1 credit)

### 2.1 Measured Cold Call Fanout per Route (`Observed in Codebase`)

| API Route | CoinGecko Upstream Calls (Cold Lambda) | Solana RPC Calls | Jupiter v1 Calls | Cache TTL |
|---|---|---|---|---|
| `GET /api/health` | `1` (`/ping`) | `1` (`getSlot`) | `1` (`$10` quote) | None |
| `GET /api/pools` (discovery / search) | `4` discovery / `1` search | `0` | `0` | `60s` / `45s` |
| `GET /api/backtest?mode=single` | `2` (`pool` + `ohlcv`) | `0` | `0` | `60s` |
| `GET /api/backtest?mode=basket` | **`17–21`** (`4` discovery + `6` live ohlcv + `1` inactive list `[1h TTL]` + `4–6` dead ohlcv + `~4` dead pools + `2×N` custom) | `0` | `0` | `60s`–`3600s` |
| `GET /api/lp` | `3` (`tokens/{mint}/pools` + `ohlcv` + `top_holders`) | `0` | `0` | `60s`–`90s` |
| `GET /api/execution` | **`8–12`** (`simple/price`, `token_price`, `pool`, `trades`, `rwa` + dynamic `/coins`, `derivatives`, `2× ohlcv`) | `0–1` (`mint auth`) | **`7`** (`100..25K` tiers) | `20s`–`90s` |
| `GET /api/execution/matrix` | **`12`** (`token_price`, `simple/price`, `5× pool`, `5× 168h ohlcv`) | `0` | **`25`** (staggered 2 waves) | `45s` |
| `GET /api/wallet` | **`6–10`** (`balances`, `simple/price`, `token_price`, `tokens/multi`, `<=4× 30d ohlcv`, `pnl`) | **`4`** (`getBalance`, `SPL`, `T22`, `getMulti`) | `0` | `45s`–`60s` |
| `POST /api/actions/quote/[mint]` | `3` (`token_price`, `simple/price`, `tokens/multi`) | `0–1` | `3` (`$100`, target quote, `/swap`) | `20s`–`90s` |
| **Full `/brief` Load (`v6.1` 6 parallel client calls)** | **`~45–55`** if lambda cold (`~18` warm overlap / unified BFF target) | **`5`** | **`33`** | Mixed `20s–1h` |

### 2.2 Traffic Scaling Scenarios (`100 / 1,000 / 10,000 DAU`)

*Assumptions per DAU session:* App load (`health` + `pools` + default `single backtest`) + 1 Cohort run + 1 LP check + 1 Execution/Matrix visit + 1 Wallet scan ($\approx 35$ cold CG credits uncached; **`~6–8` incremental CG credits when warm shared cache absorbs overlapping `discovery`, `inactive list`, `rwa`, `derivatives`, `simple/price`**, and ~12 req/session total HTTP actions).

| Scale Tier | Daily Sessions | Multi-Lambda Serverless (Current In-Memory `Map`, ~30% Effective Hit Ratio) | Shared Redis Cache (Proposed `Upstash`, ~88% Effective Hit Ratio + Unified `/api/brief` + 6h Inactive Directory) | Verdict Against `500K / mo` Budget |
|---|---|---|---|---|
| **100 DAU** | `100` | `100 × ~26 CG calls` = **`~2,600 / day`** (`~78,000 / mo`) | `100 × ~6 CG calls` = **`~600 / day`** (`~18,000 / mo`) | **SAFE** under both (`~15%` or `~3.6%` of monthly budget). Cold `/brief` spikes remain minor. |
| **1,000 DAU** | `1,000` | `1,000 × ~26 CG calls` = **`~26,000 / day`** (**`~780,000 / mo` — EXCEEDS 500K!** + cold-lambda `429` bursts during traffic spikes) | `1,000 × ~6 CG calls` = **`~6,000 / day`** (`~180,000 / mo`) | **BREAKS without Redis + Pre-warmed Inactive Snapshot!** Exceeds Analyst 500K credit quota around `~640 DAU` under isolated lambda `Map` caches. |
| **10,000 DAU** | `10,000` | Unviable (`~7.8M credits/mo` -> constant HTTP `429`) | **With Redis + 5-min Cron Snapshot Pre-warm (`getInactive`, `rwa`, `derivatives`, `matrix` shared):** ~120 shared cron/background calls/hr = `~12K–25K credits/day` (`~360K–500K/mo` ONLY when matrix & cohort presets share global keys; arbitrary wallet/custom-pool tails require Pro tier `$499/mo` `2M credits`) | **Requires Persistent Store + Cron Pre-warming + Tier Upgrade** (`Pro 2M–5M+` or cached pool OHLCV store in Postgres/Timescale). |

---

## 3. Observability, Health Check & Structured Telemetry Contract

### 3.1 Current Baseline (`v6.1`) & Observability Deficit
- `GET /api/health` cleanly probes live upstream reachability (`CoinGecko ping`, `Solana RPC slot`, `Jupiter $10 USDC->SOL quote`).
- **Identified Gap:** Individual `/api/*` routes return `provenance.cached / stale / ageSeconds`, but server logs do NOT emit structured JSON telemetry tracking upstream latency (`cgMs`, `rpcMs`, `jupMs`), HTTP status histograms (`429`/`5xx` rate), or stale-while-error fallback triggers.

### 3.2 Target Structured Request Log Contract (`JSON stdout -> Vercel Log Drain / Datadog`)
Every `/api/*` handler wrapper should emit a single structured line (guaranteed **zero API keys / zero raw query PII** via `sanitizeErrorMessage`):
```json
{
  "ts": "2026-12-09T17:30:00.123Z",
  "route": "/api/execution/matrix",
  "status": 200,
  "durationMs": 412,
  "cacheHitRatio": 0.72,
  "staleServed": false,
  "upstreams": {
    "coingecko": { "calls": 2, "ms": 148, "errors": 0 },
    "jupiter": { "calls": 5, "ms": 385, "errors": 0 },
    "solanaRpc": { "calls": 0, "ms": 0, "errors": 0 }
  }
}
```
**Key Operational Alert Thresholds:**
- **Warning (`Slack/PagerDuty`):** `coingecko.status === 429` > `3` events / `5m`, OR `staleServed` rate > `10%`, OR `/api/execution/matrix` `p95 > 4,500ms`.
- **Critical:** `/api/health` `coingecko.ok === false` or `solanaRpc.ok === false` for `>= 2` consecutive `60s` probes; any `CG-` string matched in logs or public HTTP payload (`immediate secret rotation`).

---

## 4. Failure Modes & Incident Playbooks

| Failure Scenario | Symptoms | Blast Radius & Root Cause | Automated Fallback in Code | Operator Action Playbook |
|---|---|---|---|---|
| **FM-1: CoinGecko `429 Rate Limit` or `5xx` Outage** | Slow responses; routes return HTTP `500` or stale cached payloads (`stale: true`) | Traffic spike on uncached wallets/custom pools or shared public rate saturation (`500/min`) | `withTtlCache` automatically serves last known good snapshot up to **`15 minutes` stale-while-error** (`src/lib/cache.ts:75`). `getFreshSolSpotUsd` falls back to deep Orca SOL/USDC pool spot. | 1. Inspect telemetry for hot uncached keys (often repeated `/coins/list?status=inactive` or custom pools).<br>2. Temporarily increase OHLCV/Matrix TTLs from `45–60s` -> `120–180s` or enable Edge CDN `Cache-Control: s-maxage=30, stale-while-revalidate=120`. |
| **FM-2: Inactive Directory Endpoint Timeout** | `/api/backtest?mode=basket` latency spikes > `5s` or dead cohort drops to `DEAD_COHORT_SEED_MINTS` only | `/coins/list?status=inactive&include_platform=true` returns large payload on cold lambda start | `deadCohortRes` catches failure (`presets.ts` `DEAD_COHORT_SEED_MINTS` still supplies verified dead/collapsed candles if `/tokens/{mint}/ohlcv` succeeds; `totalInactiveSolanaTracked` gracefully drops to seed count). | Pre-compute daily minimal Solana inactive lookup JSON (`<150 KB`) into KV/static asset so zero multi-MB CoinGecko download runs during user requests. |
| **FM-3: Public Solana Mainnet RPC `429` (`api.mainnet-beta.solana.com`)** | `/api/wallet` fails `getBalance` or omits Token-2022 / `getMultipleAccounts` authority flags | Free public Solana RPC enforces tight per-IP burst limits | `tok22Res`, `getBatchMintAuthorities`, and `getTokenMetadataBatch` have `.catch()` degradations; `getBalance` + `classic SPL` failure propagates sanitized `500`. | Configure dedicated RPC (`SOLANA_RPC_URL` -> Helius / QuickNode / Triton) via Vercel Production environment variables (keeping server-only — zero `NEXT_PUBLIC_`). |
| **FM-4: Jupiter `lite-api.jup.ag` Timeout / Partial Route Drop** | Missing tier dots on Slippage Curve, `$0` optimal savings in Matrix, or Blink `POST` falls back from `transaction` to `completed` quote audit message | Jupiter v1 rate burst (Matrix runs 25 quotes) or thin token route outage (e.g., RWA weekend maintenance) | Staggered 2-wave Matrix dispatch; individual tier errors fail soft (`error: ...` per tier, valid baseline retained); Blink `POST` returns explicit `"Quote Audit Ready"` instructions (`actions/quote/[mint]/route.ts:247`). | Reduce concurrency wave size or increase `exec_matrix` TTL; verify secondary `api.jup.ag/swap/v1` fallback domain reachability in `src/lib/jupiter.ts:6`. |
| **FM-5: Novel Spoof Airdrop Attack Bypasses Volume Filter** | Treasury wallet shows inflated multi-million USD NAV on suspicious long-tail mint (`>= $5K`) | Attacker washes `$150` fake volume in a private pool (> `$100` cutoff) or uses Unicode/Greek lookalike symbol (`MASΚ`, `LΑΥER`) | Currently catches `< $100` 24h DEX vol and zero-onchain-price fallback marks (`JUP6L` `$171M ETH` stopped), plus Cyrillic/Armenian pool checks. | 1. Reproduce via `GET /api/wallet?address=<victim>` safely on local staging.<br>2. Update `isPhantomAirdropMark` rule (require minimum distinct LP reserve depth + pool existence + broaden Unicode confusable regex to Greek/Math blocks) + lock regression fixture into `quant.test.ts`. |

---

## 5. Scale & Architecture Evolution Roadmap

### Phase A — Surgical Modularization & Distributed Caching (`Next Sprint / v7.0`)
1. Execute the **God-File Refactoring Plan** (`docs/03-ARCHITECTURE.md` §2): split all `>500` line files into pure `<250`-line `domain/`, `adapters/`, `services/`, `features/` modules; reverse the `coingecko -> backtest` import cycle; add **Walk-Forward IS/OOS + Parameter Sensitivity**, **Continuous Barrier First-Passage + LVR**, and **RWA Net Spread**.
2. Introduce **`CacheStore` & `RateLimiter` backed by Upstash Redis REST**: Share cache hits across all Vercel serverless lambdas cleanly; fix `/brief` 6-request fanout with a unified `/api/brief` aggregator.
3. Add explicit `Content-Security-Policy` headers & structured JSON request timing logs.

### Phase B — Persistent Historical Warehouse & Scheduled Ingestion (`3–6 Months`)
1. Provision **Postgres + TimescaleDB** (or **ClickHouse**) with scheduled Cron ingestion (`vercel-cron` / Worker):
   - Snapshot CoinGecko `/coins/list?status=inactive` + top 200 Solana DEX pool hourly OHLCV + historical pool reserve snapshots (`TVL_t`) to **eliminate Look-Ahead Liquidity Bias** completely.
   - Store historical user-agnostic backtest/matrix snapshots cleanly for instant `<50ms` queries and multi-month cohort lookbacks beyond CoinGecko's on-demand window.

### Phase C — Real-Time Institutional SaaS & Public Quant API (`6–12 Months`)
1. Versioned **Public REST API (`/api/v1/quant/*`)** with OpenAPI 3.1 schema, deterministic API-key quota tiers, webhook/Telegram/Discord risk alerts (CLMM out-of-range breach alerts, whale pool exit spikes, RWA weekend dislocation spreads), and Solana Blink execution integrations.
