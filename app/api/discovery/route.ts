import { NextResponse } from "next/server";
import { getDiscoveryReport } from "../../../lib/discovery";

export const maxDuration = 60;

export async function GET() {
  try {
    const report = await getDiscoveryReport(false);
    return NextResponse.json(report, {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Daily discovery is temporarily unavailable",
      },
      { status: 503 },
    );
  }
}
