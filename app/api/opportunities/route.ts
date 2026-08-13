import { NextResponse } from "next/server";
import { scanLiveMarkets } from "../../../lib/scanner";

export async function GET() {
  const scan = await scanLiveMarkets();

  return NextResponse.json(scan, {
    headers: {
      "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30",
    },
  });
}
