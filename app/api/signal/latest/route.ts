import { HTTPFacilitatorClient } from "@x402/core/server";
import { withX402, x402ResourceServer } from "@x402/next";
import { registerExactSvmScheme } from "@x402/svm/exact/server";
import { NextRequest, NextResponse } from "next/server";
import {
  DEFAULT_MARKET_ASSET,
  MARKET_ASSETS,
  MARKET_ASSET_SYMBOLS,
  parseMarketAsset,
  parseQuoteSizeTokens,
} from "../../../../lib/assets";
import { getLiveMarketSnapshot } from "../../../../lib/market";

const facilitator = new HTTPFacilitatorClient({
  url: "https://x402.org/facilitator",
});
const server = new x402ResourceServer(facilitator);
registerExactSvmScheme(server);
let initialization: Promise<void> | null = null;

async function latestSignal(request: NextRequest) {
  // GET validates the query before either the free or x402 handler reaches here.
  const asset =
    parseMarketAsset(request.nextUrl.searchParams.get("asset")) ??
    DEFAULT_MARKET_ASSET;
  const quoteSizeTokens =
    parseQuoteSizeTokens(asset, request.nextUrl.searchParams.get("size")) ??
    MARKET_ASSETS[asset].quoteSizeTokens;

  const snapshot = await getLiveMarketSnapshot(asset, quoteSizeTokens);
  return NextResponse.json(
    {
      signal: snapshot.opportunity,
      status: snapshot.status,
      observed_at: snapshot.observedAt,
      message: snapshot.message,
      market: {
        asset: snapshot.asset,
        asset_class: snapshot.assetClass,
        session: snapshot.sessionLabel,
        quote_size_tokens: snapshot.quoteSizeTokens,
        executable_bid_usd: snapshot.venue.bidUsd,
        executable_ask_usd: snapshot.venue.askUsd,
        normalized_fair_value_usd: snapshot.oracle.normalizedFairValueUsd,
        oracle_updated_at: snapshot.oracle.updatedAt,
        oracle_age_seconds: snapshot.oracle.ageSeconds,
        oracle_network: snapshot.oracle.network,
        oracle_chain_id: snapshot.oracle.chainId,
        sequencer_up: snapshot.oracle.sequencerUp,
        sequencer_grace_period_passed:
          snapshot.oracle.sequencerGracePeriodPassed,
        ui_multiplier: snapshot.tokenState.uiMultiplier,
        robinhood_block: snapshot.chain.blockNumber,
      },
      disclosure:
        "Live executable quote evidence only. A null signal means safety checks passed no actionable 2% dislocation, or a required source was unavailable or stale. No trade is executed.",
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=10, stale-while-revalidate=20",
      },
    },
  );
}

const protectedLatestSignal = withX402(
  latestSignal,
  {
    accepts: {
      scheme: "exact",
      price: "$0.005",
      network: "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
      payTo:
        process.env.X402_PAY_TO ??
        "FFCA1gAiNetensrmWbTVUhWXyh3u3KERgpH4sNUbChhw",
    },
    description:
      "Latest live RWA dislocation packet with executable Uniswap pricing, Chainlink fair value, oracle age, multiplier state, and Robinhood Chain evidence.",
    mimeType: "application/json",
  },
  server,
  undefined,
  undefined,
  false,
);

export async function GET(request: NextRequest) {
  const asset = parseMarketAsset(request.nextUrl.searchParams.get("asset"));
  if (!asset) {
    return unsupportedAsset();
  }
  if (
    parseQuoteSizeTokens(asset, request.nextUrl.searchParams.get("size")) ===
    null
  ) {
    return NextResponse.json(
      { error: "Unsupported quote size" },
      { status: 400 },
    );
  }
  if (process.env.NEXT_PUBLIC_X402_ENABLED === "false") {
    return latestSignal(request);
  }

  // Cloudflare workers forbid network I/O during module initialization. Fetch
  // facilitator capabilities lazily on the first request, then reuse them.
  initialization ??= server.initialize();
  try {
    await initialization;
  } catch (error) {
    initialization = null;
    throw error;
  }
  return protectedLatestSignal(request);
}

function unsupportedAsset() {
  return NextResponse.json(
    { error: "Unsupported asset", supported_assets: MARKET_ASSET_SYMBOLS },
    { status: 400 },
  );
}
