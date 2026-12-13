# 05 — Operations Runbook, CoinGecko Quota Budget & Scaling (`TailQuant v12.1`)

> **Scope:** Operational engineering manual covering local verification, CoinGecko Analyst API credit economics under `v8.0` upgrades, structured telemetry contracts, production failure playbooks, and multi-tier infrastructure evolution.

---

## 1. Local Onboarding & Mechanical Verification Gate (`npm run check:arch`)

```bash
# 1. Configure Secrets (NEVER commit .env.local; .env.example shows safe template)
cp .env.example .env.local
# Optional Upstash Redis distributed cache / rate-limiter across multi-lambda Vercel:
# Supports UPSTASH_REDIS_REST_* or Vercel Storage Marketplace native KV_REST_API_*:
# UPSTASH_REDIS_REST_URL=https://...
# UPSTASH_REDIS_REST_TOKEN=...
# KV_REST_API_URL=https://...
# KV_REST_API_TOKEN=...

# 2. Install & Verify Hard Harness Gate (0 ESLint errors, 0 DepCruise violations, 0 TS errors, 100% Vitest pass)
npm install
npm run check:arch
npm run build

# 3. Run Local Production Workstation (isolated port 3002)
npm run start
```

### Mandatory Pre-Release Checklist (All Must Pass 100%)
1. `npm run check:arch`: `eslint` (`max-lines <= 300`, `0` `eslint-disable`), `depcruise src` (`0` violations), `tsc --noEmit` (`0` errors), `vitest run` (`100%` specs pass across all suites).
2. `npm run build` (`0` errors, all dynamic API routes + static routes + `/.well-known/actions.json` + `/opengraph-image` compiled cleanly).
3. Live API security & `v12.1` payload check on `http://localhost:3002`: verify `/api/health` includes `{ version: '12.1.0', commitSha, cacheBackend }`, Strict Nonce + SHA-256 `Content-Security-Policy` + `X-RateLimit-*`, `/api/execution/carry` resolves live Cash-and-Carry rows under `<= 8.8s`, `/api/wallet/rollup` merges `1–3` wallets before HHI under `<= 8.8s`, and `$5M` `NVDAx` remains `UNROUTABLE` & quarantined from matrix dispersion.
4. Playwright Chromium audit across **BOTH Dark & Light Themes** at Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844` and `320×568`: `consoleErrors === 0`, `pageErrors === 0`, `unexpectedResponses === 0`, `failedRequests === 0`, `scrollWidth <= viewportWidth`, zero controls `< 44px` on `320px`/`390px`/`768px`, and zero-flash `ThemeToggle` hydration.
5. Secret scan: verify `.gitignore` blocks `.env*` & `*keypair*.json` (`git ls-files "*.env*"` shows only `.env.example`; `0` real `CG-*` keys anywhere in repo history).

---

## 2. CoinGecko Analyst Plan Quota Economics (`v8.0` Impact Analysis)

**Plan Limits (CoinGecko Analyst — `$129/mo`):** `500 calls/min` burst, **`500,000 credits/month`** (`~16,666 credits/day`).

### Cold Upstream Cost Profile (`Shared CacheStore` Absorbs Overlap)

| Route | Incremental CoinGecko Calls (Cold) | Cache TTL & Edge CDN Headers | `v8.0` Net Incremental Delta vs `v7.0` |
|---|---|---|---|
| `GET /api/pools` | `4` discovery / `1` search | `45–60s` + `s-maxage=30, swr=120` | `+0` |
| `GET /api/backtest` (single / basket) | `2` single / `17–21` basket (`1h` inactive TTL) | `60s–3600s` | **`+0`** (`DSR`, `MinBTL`, `Cornish-Fisher`, `Bootstrap`, `Regimes` run 100% in pure CPU TS!) |
| `GET /api/lp` | `3–4` (`pools`, `168h OHLCV`, `top_holders`, cached `/derivatives`) | `60s–90s` | **`+0–1`** (reuses `60s` cached `getDerivativesTickers()` + computes Parkinson/GK/YZ & Break-Even $\sigma^*$ from existing `168h OHLCV`!) |
| `GET /api/execution` | `8–12` (incl. existing `getTokenPools`, `rwa`, `derivatives`) | `20s–90s` | **`+0`** (reuses `getTokenPools` pool mid-prices for **Cross-DEX Dislocation Scanner**!) |
| `GET /api/execution/matrix` | `12` (+ `25` staggered Jupiter) | `45s` + `s-maxage=30, swr=120` | **`+0`** |
| **`GET /api/correlation` (`NEW v8.0`)** | `<= 7` (`30d/90d` daily pool OHLCV for SOL, JUP, BONK, WIF, NVDAx, TSLAx, GOOGLx) | **`180s`–`300s` + `s-maxage=60, swr=240`** | **`<= +7`** only on initial cold hit (and reuses `SOL`/`NVDAx`/`JUP`/`BONK`/`WIF` pool OHLCV already warmed by wallet/execution!) |
| `GET /api/wallet` | `6–10` | `45s–60s` | **`+0`** |
| `GET /api/wallet/forensics` (`v12.0`) | `1` trades + `1` `/pools/multi` + `<= 6` OHLCV | `45s` `tq:` Upstash cache (`<= 8.8s` AbortSignal) | Realized shortfall audit without bloating `/api/wallet` NAV scan |
| `GET /api/execution/carry` (`NEW v12.1`) | `1` `/tokens/multi` + `<= 4` perp exchange/global feeds (shared 60s cache) | `45s` `tq:` Upstash cache + `s-maxage=30, swr=120` | Spot+Perp carry arbitrage scanner (`<= 8.8s` AbortSignal) |
| `GET / POST /api/wallet/rollup` (`NEW v12.1`) | `1–3` parallel `runWalletAuditService` calls | Reuses `wallet:v7:*` cache + `no-store` | Multi-wallet DAO treasury rollup (`<= 8.8s` AbortSignal) |
| `GET /api/brief` (Unified BFF) | Shares cache cleanly (`~22` cold max total) | `30s` + `s-maxage=30, swr=120` | Reuses overlapping pool/OHLCV/derivatives promises in-flight (`single-flight` deduplication). |

### Scaling Budget Forecast (`100 / 1,000 / 10,000 DAU`)
- **`100 DAU` (Safe Single or Multi-Lambda):** `~650–800 CG credits/day` (`~20K–24K/mo` = **`< 5%`** of 500K monthly budget).
- **`1,000 DAU` (With Upstash Redis Enabled):** Edge `s-maxage` + shared `UpstashRedisCacheStore` (`~88–92%` cache hit ratio on `/api/brief`, `discovery`, `inactive`, `matrix`, `/api/correlation`, `derivatives`, `rwa`) holds consumption at **`~6,500–8,500 credits/day` (`~195K–255K/mo`) — comfortably inside Analyst 500K quota**. *(Without Redis across multi-lambda Vercel, 1,000 DAU exceeds 500K/mo — activate `UPSTASH_REDIS_REST_*` above ~400 DAU.)*
- **`10,000 DAU`:** Requires pre-warmed Cron Snapshot Cache (Edge KV / TimescaleDB) refreshing `/api/brief`, `inactive`, `matrix`, `rwa`, and `/api/correlation` every 5m + CoinGecko Pro tier upgrade (`2M+ credits/mo`).

---

## 3. CacheStore, Rate Limiting & Telemetry Operations

1. **Dual Cache Architecture (`src/adapters/cache/`):**
   - Local / default: `MemoryLruCacheStore(1000)` + `15m` stale-while-error safety window + single-flight `inflight` Map coalescing concurrent cold stamps.
   - Multi-lambda production: Set `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` -> seamlessly switches BOTH `CacheStore` and distributed sliding-window `RateLimiter` to Upstash REST with automatic in-memory fallback on Redis transport errors.
2. **Structured Telemetry Envelope (`src/services/telemetry.ts`):**
   Every `/api/*` request emits 1 JSON line to stdout (`ts`, `route`, `status`, `durationMs`, `cacheHit`, `staleServed`, `upstreams`, scrubbed `error`). `CG-*` keys, Bearer tokens, credentials-in-URLs, and filesystem paths are regex-redacted by `sanitizeErrorMessage`.

---

## 4. Failure Modes & Operational Playbooks

| Failure Scenario | Degradation / Fallback Behavior | Operator Playbook |
|---|---|---|
| **CoinGecko `429` or Temporary `5xx`** | `withTtlCache` automatically serves last known good cached payload up to **`15 minutes`** (`stale: true`); `getFreshSolSpotUsd` falls back to deep Orca SOL/USDC pool spot; `/api/brief` isolates failing panels in `partialFailures`. | Verify `UPSTASH_REDIS_REST_*` hit ratio; raise hot TTLs (`/api/correlation`, `matrix`) to `180–300s` during spikes. |
| **Extreme Fat-Tail / Illiquid Bar Gaps on `Cornish-Fisher` or `Range Vol`** | When skewness/kurtosis fail **Maillard (`2018`)** monotonicity, `statistics.ts` skips non-monotonic polynomial quantiles cleanly and relies on deterministic Bootstrap CI (`cornishFisherValid: false`); when `>35%` bars have `H == L`, volatility smoothly picks Close-to-Close / Yang-Zhang without returning `0` or `NaN`. | Inspect `volatilityEstimator` badge and `Maillard Valid` indicator on the panel — expected econometric behavior on thin micro-pools. |
| **Jupiter `lite-api` Timeout or RWA Off-Hours Maintenance** | Individual order tier quotes fail soft per tier while retaining valid tiers; Blink `POST` degrades to explicit route-verified summary; `Net Arb` on RWA & Cross-DEX strictly floors to `0` (`Sub-Fee`). | Monitor Jupiter errors in telemetry JSON (`upstreams: ['jupiter']`); secondary fallback host `api.jup.ag/swap/v1` already wired cleanly. |
| **Theme Persistence / Private Browsing Storage Disabled** | Blocking `<head>` Anti-FOUC script wraps `localStorage.getItem('tq-theme')` in `try/catch`; when blocked, uses `(prefers-color-scheme: light) ? 'light' : 'dark'` cleanly in React state without runtime errors. | Zero console errors expected in Incognito/strict browser modes. |

## Data gaps

Inspect cohortMeta in a basket JSON export. Compare failed requests, unavailable sources, histories shorter than six bars and stale inputs separately. Empty baskets return 422 or 503. Degraded basket and Brief HTTP responses use no-store. Server-side market caches have their own TTLs.
