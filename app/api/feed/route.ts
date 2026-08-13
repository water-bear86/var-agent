import { NextResponse } from "next/server";
import { getRobinhoodFeedStatus } from "../../../lib/robinhood";

export async function GET() {
  const status = await getRobinhoodFeedStatus();
  return NextResponse.json(status, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
