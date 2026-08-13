import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import {
  MARKET_ASSETS,
  MARKET_ASSET_SYMBOLS,
  parseMarketAsset,
  parseQuoteSizeTokens,
} from "../lib/assets";
import { NVDA_TOKEN_ADDRESS, replayPoints } from "../lib/replay";
import { getLiveMarketSnapshot } from "../lib/market";
import {
  rankMarketSnapshots,
  resetOpportunityScanCacheForTests,
} from "../lib/scanner";
import { detectLiveOpportunity, detectRwaAnomaly } from "../lib/signals";

const options = {
  asset: "NVDA",
  tokenAddress: NVDA_TOKEN_ADDRESS,
  observedAt: "2026-07-20T14:30:45.000Z",
};

test("does not emit while the normalized premium stays below threshold", () => {
  const signal = detectRwaAnomaly(replayPoints.slice(0, 9), options);
  assert.equal(signal, null);
});

test("detects a premium dislocation with canonical contract evidence", () => {
  const signal = detectRwaAnomaly(replayPoints.slice(0, 10), options);
  assert.ok(signal);
  assert.equal(signal.trigger, "premium_dislocation");
  assert.equal(signal.premium_pct, 3.39);
  assert.equal(signal.chain_id, 4663);
  assert.equal(signal.source, "robinhood_replay");
  assert.equal(signal.evidence.kind, "canonical_stock_token");
  assert.equal(signal.token_address, NVDA_TOKEN_ADDRESS);
});

test("oracle safety conditions take priority over price dislocation", () => {
  const signal = detectRwaAnomaly(
    [
      {
        ...replayPoints[9],
        oraclePaused: true,
      },
    ],
    options,
  );
  assert.ok(signal);
  assert.equal(signal.trigger, "oracle_paused");
});

test("live detector uses the executable side and does not fire inside threshold", () => {
  const base = {
    asset: "NVDA" as const,
    observedAt: "2026-07-21T12:00:00.000Z",
    tokenAddress: NVDA_TOKEN_ADDRESS,
    bidUsd: 199,
    askUsd: 201,
    fairValueUsd: 200,
    oracleAgeSeconds: 15,
    uiMultiplier: 1,
    quoteSizeTokens: 2,
    bidRouting: "DUTCH_V3",
    askRouting: "DUTCH_V3",
    bidRequestId: "bid-request",
    askRequestId: "ask-request",
    oracleAddress: "0x4881A4418b5F2460B21d6F08CD5aA0678a7f262F",
    oracleName: "Chainlink NVDA / USD",
    oracleUpdatedAt: "2026-07-21T11:59:45.000Z",
    oracleChainId: 1,
  };

  assert.equal(detectLiveOpportunity(base), null);
  assert.equal(detectLiveOpportunity({ ...base, bidUsd: 204.1 }), null);

  const signal = detectLiveOpportunity({ ...base, bidUsd: 205 });
  assert.ok(signal);
  assert.equal(signal.direction, "sell_token");
  assert.equal(signal.executable_price_usd, 205);
  assert.equal(signal.gross_edge_pct, 2.5);
  assert.equal(signal.estimated_costs_pct, 0.15);
  assert.equal(signal.net_edge_pct, 2.35);
  assert.equal(signal.source, "live_uniswap_chainlink");
  assert.equal(signal.evidence.quote_request_id, "bid-request");
});

test("keeps the supported asset registry complete and rejects unknown symbols", () => {
  assert.deepEqual(MARKET_ASSET_SYMBOLS, [
    "WETH",
    "USDE",
    "NVDA",
    "AAPL",
    "SPY",
    "GOOGL",
    "TSLA",
    "AMZN",
    "COIN",
    "META",
    "MSFT",
    "MSTR",
    "QQQ",
    "NFLX",
    "GME",
  ]);
  assert.equal(parseMarketAsset(null), "WETH");
  assert.equal(parseMarketAsset("tsla"), "TSLA");
  assert.equal(parseMarketAsset("DOGE"), null);
  assert.equal(parseQuoteSizeTokens("WETH", null), 0.05);
  assert.equal(parseQuoteSizeTokens("WETH", "1"), 1);
  assert.equal(parseQuoteSizeTokens("WETH", "100"), null);
});

test("returns a live evidence packet without payment when free preview is enabled", async () => {
  const previousValue = process.env.NEXT_PUBLIC_X402_ENABLED;
  const previousKey = process.env.UNISWAP_API_KEY;
  const previousFetch = global.fetch;
  process.env.NEXT_PUBLIC_X402_ENABLED = "false";
  process.env.UNISWAP_API_KEY = "test-key";
  global.fetch = mockMarketFetch;

  try {
    const { GET } = await import("../app/api/signal/latest/route");
    const response = await GET(
      new NextRequest("http://localhost/api/signal/latest"),
    );
    const body = (await response.json()) as {
      status?: string;
      signal?: { source?: string } | null;
      market?: { asset?: string; asset_class?: string; session?: string };
    };

    assert.equal(response.status, 200);
    assert.equal(body.status, "ready");
    assert.equal(body.signal?.source, "live_uniswap_chainlink");
    assert.equal(body.market?.asset, "WETH");
    assert.equal(body.market?.asset_class, "crypto");
    assert.equal(body.market?.session, "24/7");
    assert.equal(response.headers.get("payment-required"), null);
  } finally {
    global.fetch = previousFetch;
    if (previousValue === undefined) {
      delete process.env.NEXT_PUBLIC_X402_ENABLED;
    } else {
      process.env.NEXT_PUBLIC_X402_ENABLED = previousValue;
    }
    if (previousKey === undefined) {
      delete process.env.UNISWAP_API_KEY;
    } else {
      process.env.UNISWAP_API_KEY = previousKey;
    }
  }
});

test("uses a crypto safety profile for WETH without calling stock-token methods", async () => {
  const previousKey = process.env.UNISWAP_API_KEY;
  const previousFetch = global.fetch;
  const tokenStateSelectors: string[] = [];
  process.env.UNISWAP_API_KEY = "test-key";
  global.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    if (
      !url.includes("trade-api.gateway.uniswap.org") &&
      body.method === "eth_call" &&
      body.params?.[0]?.to?.toLowerCase() === MARKET_ASSETS.WETH.tokenAddress.toLowerCase()
    ) {
      tokenStateSelectors.push(body.params[0].data);
    }
    return mockMarketFetch(input, init);
  };

  try {
    const snapshot = await getLiveMarketSnapshot("WETH");
    assert.equal(snapshot.asset, "WETH");
    assert.equal(snapshot.assetClass, "crypto");
    assert.equal(snapshot.sessionLabel, "24/7");
    assert.equal(snapshot.quoteSizeTokens, 0.05);
    assert.equal(snapshot.tokenState.uiMultiplier, 1);
    assert.equal(snapshot.tokenState.corporateActionPending, false);
    assert.deepEqual(tokenStateSelectors, []);
  } finally {
    global.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.UNISWAP_API_KEY;
    else process.env.UNISWAP_API_KEY = previousKey;
  }
});

test("uses the observed daily heartbeat window for the 24/7 USDE reference", async () => {
  const previousKey = process.env.UNISWAP_API_KEY;
  const previousMaxAge = process.env.CHAINLINK_MAX_AGE_SECONDS;
  const previousFetch = global.fetch;
  process.env.UNISWAP_API_KEY = "test-key";
  delete process.env.CHAINLINK_MAX_AGE_SECONDS;
  global.fetch = mockMarketFetch;

  try {
    const snapshot = await getLiveMarketSnapshot("USDE");
    assert.equal(snapshot.assetClass, "crypto");
    assert.equal(snapshot.sessionLabel, "24/7");
    assert.equal(snapshot.oracle.maxAgeSeconds, 90_000);
    assert.equal(snapshot.tokenState.uiMultiplier, 1);
  } finally {
    global.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.UNISWAP_API_KEY;
    else process.env.UNISWAP_API_KEY = previousKey;
    if (previousMaxAge === undefined) delete process.env.CHAINLINK_MAX_AGE_SECONDS;
    else process.env.CHAINLINK_MAX_AGE_SECONDS = previousMaxAge;
  }
});

test("ranks actionable and tradable markets above a larger blocked edge", async () => {
  const previousKey = process.env.UNISWAP_API_KEY;
  const previousFetch = global.fetch;
  process.env.UNISWAP_API_KEY = "test-key";
  global.fetch = mockMarketFetch;

  try {
    const [weth, nvda, spy] = await Promise.all([
      getLiveMarketSnapshot("WETH"),
      getLiveMarketSnapshot("NVDA"),
      getLiveMarketSnapshot("SPY"),
    ]);
    const ranked = rankMarketSnapshots([
      {
        ...weth,
        venue: {
          ...weth.venue,
          bidUsd: 201,
          askUsd: 199,
          midpointUsd: 200,
          spreadPct: -1,
        },
        opportunity: null,
      },
      nvda,
      {
        ...spy,
        status: "stale_oracle",
        venue: {
          ...spy.venue,
          bidUsd: 400,
          askUsd: 390,
          midpointUsd: 395,
          spreadPct: -2.53,
        },
        opportunity: null,
      },
    ]);

    assert.equal(ranked[0].asset, "NVDA");
    assert.equal(ranked[0].actionable, true);
    assert.equal(ranked[1].asset, "WETH");
    assert.equal(ranked[1].tradable, true);
    assert.equal(ranked[2].asset, "SPY");
    assert.equal(ranked[2].tradable, false);
  } finally {
    global.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.UNISWAP_API_KEY;
    else process.env.UNISWAP_API_KEY = previousKey;
  }
});

test("returns a complete ranked universe from a bounded rolling scan", async () => {
  const previousKey = process.env.UNISWAP_API_KEY;
  const previousFetch = global.fetch;
  process.env.UNISWAP_API_KEY = "test-key";
  global.fetch = mockMarketFetch;
  resetOpportunityScanCacheForTests();

  try {
    const { GET } = await import("../app/api/opportunities/route");
    const response = await GET();
    const body = (await response.json()) as {
      scannedAssets?: number;
      tradableCount?: number;
      actionableCount?: number;
      watchCount?: number;
      confirmedCount?: number;
      primaryAsset?: string;
      refreshAfterSeconds?: number;
      confirmationNotionalsUsd?: number[];
      rotation?: {
        batch?: number;
        batchCount?: number;
        scannedThisTick?: string[];
        fullSweepSeconds?: number;
      };
      results?: Array<{
        rank?: number;
        asset?: string;
        tradable?: boolean;
        actionable?: boolean;
        confirmationStatus?: string;
        quoteBands?: unknown[];
      }>;
    };

    assert.equal(response.status, 200);
    assert.equal(body.scannedAssets, MARKET_ASSET_SYMBOLS.length);
    assert.equal(body.tradableCount, 7);
    assert.equal(body.actionableCount, 2);
    assert.equal(body.watchCount, 0);
    assert.equal(body.confirmedCount, 2);
    assert.equal(body.primaryAsset, body.results?.[0].asset);
    assert.equal(body.refreshAfterSeconds, 15);
    assert.equal(body.rotation?.batch, 1);
    assert.equal(body.rotation?.batchCount, 3);
    assert.equal(body.rotation?.scannedThisTick?.length, 7);
    assert.equal(body.rotation?.fullSweepSeconds, 45);
    assert.deepEqual(body.confirmationNotionalsUsd, [100, 500, 2_000]);
    assert.deepEqual(
      body.results?.map((result) => result.rank),
      MARKET_ASSET_SYMBOLS.map((_, index) => index + 1),
    );
    assert.equal(body.results?.[0].tradable, true);
    assert.equal(body.results?.[0].actionable, true);
    assert.equal(body.results?.[0].confirmationStatus, "confirmed");
    assert.equal(
      body.results?.filter(
        (result) => result.confirmationStatus === "confirmed",
      ).length,
      2,
    );
    assert.ok(
      body.results
        ?.filter((result) => result.confirmationStatus === "confirmed")
        .every((result) => result.quoteBands?.length === 3),
    );
    assert.match(
      response.headers.get("cache-control") ?? "",
      /s-maxage=10/,
    );
  } finally {
    resetOpportunityScanCacheForTests();
    global.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.UNISWAP_API_KEY;
    else process.env.UNISWAP_API_KEY = previousKey;
  }
});

test("routes a selected asset through its token, oracle, and live signal", async () => {
  const previousValue = process.env.NEXT_PUBLIC_X402_ENABLED;
  const previousKey = process.env.UNISWAP_API_KEY;
  const previousFetch = global.fetch;
  const quoteTokens: string[] = [];
  const oracleContracts: string[] = [];
  process.env.NEXT_PUBLIC_X402_ENABLED = "false";
  process.env.UNISWAP_API_KEY = "test-key";
  global.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    if (url.includes("trade-api.gateway.uniswap.org")) {
      quoteTokens.push(body.tokenIn, body.tokenOut);
    }
    if (body.method === "eth_call" && body.params?.[0]?.data === "0xfeaf968c") {
      oracleContracts.push(body.params[0].to);
    }
    return mockMarketFetch(input, init);
  };

  try {
    const { GET } = await import("../app/api/signal/latest/route");
    const response = await GET(
      new NextRequest("http://localhost/api/signal/latest?asset=TSLA"),
    );
    const body = (await response.json()) as {
      market?: { asset?: string };
      signal?: { asset?: string; evidence?: { oracle?: string } } | null;
    };

    assert.equal(response.status, 200);
    assert.equal(body.market?.asset, "TSLA");
    assert.equal(body.signal?.asset, "TSLA");
    assert.equal(body.signal?.evidence?.oracle, "Chainlink TSLA / USD");
    assert.ok(quoteTokens.includes(MARKET_ASSETS.TSLA.tokenAddress));
    assert.ok(
      oracleContracts.some(
        (address) => address.toLowerCase() === MARKET_ASSETS.TSLA.oracleAddress.toLowerCase(),
      ),
    );
  } finally {
    global.fetch = previousFetch;
    if (previousValue === undefined) delete process.env.NEXT_PUBLIC_X402_ENABLED;
    else process.env.NEXT_PUBLIC_X402_ENABLED = previousValue;
    if (previousKey === undefined) delete process.env.UNISWAP_API_KEY;
    else process.env.UNISWAP_API_KEY = previousKey;
  }
});

test("returns 400 for an unsupported asset before invoking paid routing", async () => {
  const { GET } = await import("../app/api/signal/latest/route");
  const response = await GET(
    new NextRequest("http://localhost/api/signal/latest?asset=DOGE"),
  );
  const body = (await response.json()) as {
    error?: string;
    supported_assets?: string[];
  };

  assert.equal(response.status, 400);
  assert.equal(body.error, "Unsupported asset");
  assert.deepEqual(body.supported_assets, MARKET_ASSET_SYMBOLS);
  assert.equal(response.headers.get("payment-required"), null);
});

async function mockMarketFetch(input: string | URL | Request, init?: RequestInit) {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};

  if (url.includes("trade-api.gateway.uniswap.org")) {
    const exactInput = body.type === "EXACT_INPUT";
    const isWeth = [body.tokenIn, body.tokenOut]
      .filter(Boolean)
      .some(
        (address: string) =>
          address.toLowerCase() === MARKET_ASSETS.WETH.tokenAddress.toLowerCase(),
      );
    const usdAmount = isWeth
      ? exactInput
        ? "10250000"
        : "9750000"
      : exactInput
        ? "410000000"
        : "390000000";
    return Response.json({
      routing: "DUTCH_V3",
      requestId: exactInput ? "bid-request" : "ask-request",
      quote: exactInput
        ? { input: { amount: body.amount }, output: { amount: usdAmount } }
        : { input: { amount: usdAmount }, output: { amount: body.amount } },
    });
  }

  if (body.method === "eth_blockNumber") {
    return Response.json({ jsonrpc: "2.0", id: 1, result: "0x64" });
  }

  const selector = body.params?.[0]?.data;
  const contract = body.params?.[0]?.to?.toLowerCase();
  const word = (value: bigint) => `0x${value.toString(16).padStart(64, "0")}`;
  if (
    selector === "0xfeaf968c" &&
    [
      "0xfdb631f5ee196f0ed6faa767959853a9f217697d",
      "0x371ead81c9102c9bf4874a9075ffff170f2ee389",
    ].includes(contract)
  ) {
    const startedAt = BigInt(Math.floor(Date.now() / 1_000) - 7_200);
    const words = [BigInt(1), BigInt(0), startedAt, startedAt, BigInt(1)];
    return Response.json({
      jsonrpc: "2.0",
      id: 1,
      result: `0x${words.map((value) => value.toString(16).padStart(64, "0")).join("")}`,
    });
  }
  if (selector === "0xfeaf968c") {
    const now = BigInt(Math.floor(Date.now() / 1_000) - 15);
    const words = [BigInt(1), BigInt(20_000_000_000), BigInt(0), now, BigInt(1)];
    return Response.json({
      jsonrpc: "2.0",
      id: 1,
      result: `0x${words.map((value) => value.toString(16).padStart(64, "0")).join("")}`,
    });
  }
  if (selector === "0x313ce567") {
    return Response.json({ jsonrpc: "2.0", id: 1, result: word(BigInt(8)) });
  }
  if (selector === "0xa60bf13d" || selector === "0xdc767007") {
    return Response.json({
      jsonrpc: "2.0",
      id: 1,
      result: word(BigInt("1000000000000000000")),
    });
  }
  return Response.json({ jsonrpc: "2.0", id: 1, result: word(BigInt(0)) });
}
