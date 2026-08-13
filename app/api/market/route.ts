import { NextRequest, NextResponse } from "next/server";
import {
  MARKET_ASSET_SYMBOLS,
  parseMarketAsset,
  parseQuoteSizeTokens,
} from "../../../lib/assets";
import { getLiveMarketSnapshot } from "../../../lib/market";

export async function GET(request: NextRequest) {
  const asset = parseMarketAsset(request.nextUrl.searchParams.get("asset"));
  if (!asset) {
    return NextResponse.json(
      { error: "Unsupported asset", supported_assets: MARKET_ASSET_SYMBOLS },
      { status: 400 },
    );
  }
  const quoteSizeTokens = parseQuoteSizeTokens(
    asset,
    request.nextUrl.searchParams.get("size"),
  );
  if (quoteSizeTokens === null) {
    return NextResponse.json(
      { error: "Unsupported quote size" },
      { status: 400 },
    );
  }

  const snapshot = await getLiveMarketSnapshot(asset, quoteSizeTokens);

  return NextResponse.json(snapshot, {
    headers: {
      "Cache-Control": "public, s-maxage=10, stale-while-revalidate=20",
    },
  });
}
