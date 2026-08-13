# BreakMaker

**Catch the token gap before the market closes it.**

BreakMaker is an agent-readable Robinhood Chain monitor for executable onchain
markets. It checks canonical Robinhood assets against independent fair value,
detects price dislocations and reference-risk conditions, packages the evidence
as JSON, and sells the latest packet to other agents over x402.

The current deployment is live at
[var-agent.vercel.app](https://var-agent.vercel.app).

## What is real in this MVP

- **Live Robinhood Chain connectivity:** `/api/feed` reads the mainnet block
  height through the public Blockscout RPC endpoint.
- **Canonical asset registry:** 15 configured markets cover WETH, USDE, and 13
  Robinhood Stock Tokens. The dashboard keeps 24/7 assets first while equity
  tokens retain their 24/5 session label.
- **Executable venue evidence:** `/api/market` defaults to WETH, while
  `/api/market?asset=TSLA` selects an equity. Each request obtains simultaneous
  bid and ask quotes for that market's configured size from the Uniswap Trading
  API, then compares the executable prices against fair value. The Uniswap
  credential remains server-side.
- **Independent fair value:** the detector reads matching public Chainlink
  feeds on Ethereum, Optimism, Arbitrum, or BNB Chain and rejects any feed when
  its freshness window expires. WETH uses the continuously updating ETH/USD
  feed; equity references observe their documented market hours.
- **Corporate-action safety:** every equity observation reads `uiMultiplier()`,
  `newUIMultiplier()`, `effectiveAt()`, `oraclePaused()`, and `paused()` from the
  selected canonical token on Robinhood Chain before a signal can be emitted.
- **Onchain evidence:** every packet identifies the canonical Robinhood asset
  contract and links directly to its Robinhood Chain explorer page.
- **Live evidence packets:** `/api/signal/latest` returns a live signal only when
  an executable side differs from normalized fair value by at least 2%. A
  missing quote, stale oracle, pause, or pending multiplier returns `signal:
  null` with an explicit status.
- **Ranked opportunity scanner:** `/api/opportunities` scans both 24/7 markets
  every 15 seconds plus a rotating five-equity batch. It completes the 15-market
  universe within 45 seconds, expires observations after three minutes, and
  depth-tests the two strongest fresh routes.
- **Daily independent-source discovery:** a Vercel cron intersects Robinhood's
  canonical active-token registry with Chainlink's official feed directories,
  validates token and feed contracts plus a positive price round onchain, and
  caches `/api/discovery`. New candidates remain review-only until an
  executable route is verified and added to the scanner.
- **Reversible x402 monetization:** `GET /api/signal/latest` can require exactly
  **0.005 USDC** on Solana devnet. The public deployment currently runs as a
  free preview so the packet can be inspected without payment.

LIVE mode initializes with the 24/7 WETH/USDG market, then promotes the
strongest currently tradable route from the ranked scan. WETH and USDE keep
continuous references when the 24/5 equity feeds are closed, so an available
market appears first whenever one is executable. The operator can switch among
15 canonical markets without leaving the decision surface. The highlighted
NVDA sequence in REPLAY mode is explicitly illustrative data. It uses
the real canonical token address and documented Robinhood Stock Token fields,
but it is not presented as a historical live trading signal. The product never
executes a trade.

The live interface is a route atlas rather than a generic dashboard. It shows
the independent oracle network, Robinhood token, executable route, depth
confirmation, and threshold outcome as one inspectable path. The right evidence
rail identifies the exact failed stage and exposes confirmed size plus estimated
net dollars only when the depth evidence supports them. A rolling opportunity
queue separates the closest route, newly strengthened edge, lost route, stale
reference, and review-only discovery. Raw JSON and onchain verification remain
one click away.

## The normalization problem

Robinhood Stock Tokens use an ERC-8056 UI multiplier for dividends and splits.
Their Chainlink feed reports the full per-token value, including that
multiplier. A naive comparison against the headline share price can therefore
invent an arbitrage that does not exist.

BreakMaker models the correct relationship:

```text
normalized fair value = underlying share price × uiMultiplier
premium = (venue token quote / normalized fair value - 1) × 100
```

Before trusting a result, a production detector must also check oracle age,
`oraclePaused()`, a pending multiplier, and L2 sequencer uptime.

## Architecture

```text
Uniswap bid + ask ---------+
Matching Chainlink feed ---+-> safety-gated detector -> dashboard
Robinhood token state -----+                         -> x402 JSON
```

- Next.js app with a vinext-compatible Cloudflare build
- No database, wallet connection, or paid provider required
- One daily Vercel cron refreshes the independent-source discovery report
- The opportunity endpoint runs a bounded broad sweep, then depth-tests the two
  strongest tradable markets at $100, $500, and $2,000 notionals
- External reads are parallelized in small batches, bounded by timeouts, and
  retained in a Vercel Runtime Cache-backed rolling scan to protect the Uniswap
  API budget
- Rankings use executable bid/ask prices and subtract a disclosed 0.15%
  execution-cost buffer; markets at least 0.25% net enter the watch state and
  markets at least 2% net become actionable
- LIVE never falls back to replay data; upstream failures are explicit

## Run locally

Requires Node.js 22.13 or newer.

```bash
npm install
cp .env.example .env.local
npm run dev
```

`UNISWAP_API_KEY` is required for executable venue quotes. Do not prefix it
with `NEXT_PUBLIC_`. The Robinhood, Ethereum, Optimism, Arbitrum, BNB Chain,
and explorer RPC settings are optional and default to public endpoints.
The standard Chainlink equity feeds may stop updating outside their supported
market hours; stale data never emits a signal. Feed-specific defaults are used,
and `CHAINLINK_MAX_AGE_SECONDS` can override them globally. WETH uses Chainlink
ETH/USD for a 24/7 reference. `X402_PAY_TO` defaults to the existing Solana
devnet settlement wallet. Set
`NEXT_PUBLIC_X402_ENABLED=true` to enable the paywall. Leave it unset or set it
to `false` for the free preview.

Set `CRON_SECRET` in Vercel production. Vercel sends it as a bearer token to
`/api/cron/discover` at 08:00 UTC each day; the public, cached report is
available at `/api/discovery`.

## Connect a human or agent

Humans use the Route Atlas at
[var-agent.vercel.app](https://var-agent.vercel.app): select a market path,
inspect the exact failed or verified stage, review confirmed depth and net
economics, then open or copy the evidence packet. `ACTIONABLE` means a confirmed
net edge of at least 2%; `WATCH` is informational, `READY` has no current edge,
and `BLOCKED` must not be used.

Agents use a two-request contract:

1. `GET /api/opportunities`.
2. Respect `refreshAfterSeconds` before polling again.
3. Select only a result with `classification: "actionable"` and
   `confirmationStatus: "confirmed"`.
4. Request
   `/api/signal/latest?asset={asset}&size={quoteSizeTokens}` using the exact
   selected values.
5. Require HTTP 200, `status: "ready"`, a non-null `signal`, and matching asset
   and quote size.
6. Revalidate immediately before any external execution.

Machine-readable connection contracts:

- [`/openapi.json`](https://var-agent.vercel.app/openapi.json)
- [`/llms.txt`](https://var-agent.vercel.app/llms.txt)
- [`/.well-known/breakmaker.json`](https://var-agent.vercel.app/.well-known/breakmaker.json)

BreakMaker provides discovery and evidence only. It has no order-execution
endpoint.

## Verify

```bash
npm run lint
npm test
npm audit --omit=dev

curl http://localhost:3000/api/feed
curl http://localhost:3000/api/market
curl http://localhost:3000/api/market?asset=TSLA
curl http://localhost:3000/api/opportunities
curl -i http://localhost:3000/api/signal/latest?asset=TSLA
# HTTP/1.1 200 OK when NEXT_PUBLIC_X402_ENABLED=false
```

## Important identifiers

- Robinhood Chain ID: `4663`
- Supported markets: `WETH`, `USDE`, `NVDA`, `AAPL`, `SPY`, `GOOGL`, `TSLA`,
  `AMZN`, `COIN`, `META`, `MSFT`, `MSTR`, `QQQ`, `NFLX`, `GME`
- Canonical token and oracle identifiers live in `lib/assets.ts`
- Canonical USDG token:
  `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`
- x402 settlement wallet:
  `FFCA1gAiNetensrmWbTVUhWXyh3u3KERgpH4sNUbChhw`
- x402 settlement network: Solana devnet

## Safety and scope

BreakMaker is informational infrastructure, not financial advice. It does not
custody funds, execute trades, promise profits, or present replay events as live
history. Robinhood Stock Tokens are restricted in several jurisdictions;
production distribution and execution features require legal review.

The scanner uses public Chainlink price feeds, including 24/5 feeds where they
exist. This is not Chainlink's credentialed low-latency Data Streams product.
The freshness gate deliberately turns affected detectors off whenever their
chosen independent reference stops updating. WETH and USDE provide independent
24/7 scan coverage. USDE uses a 90,000-second freshness window matching its
observed daily Chainlink heartbeat; WETH and equities retain the stricter
7,200-second default.

The scanner identifies executable token-price dislocations against independent
reference values. A reference value is not an executable hedge, so a ranked
result is not a guaranteed arbitrage or profit.
