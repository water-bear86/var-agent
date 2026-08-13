import { NextRequest, NextResponse } from "next/server";
import { getDiscoveryReport } from "../../../../lib/discovery";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (
    !secret ||
    request.headers.get("authorization") !== `Bearer ${secret}`
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const report = await getDiscoveryReport(true);
    return NextResponse.json({
      ok: true,
      checkedAt: report.checkedAt,
      registeredMatches: report.registeredMatches,
      newCandidates: report.newCandidates,
      rejectedCandidates: report.rejectedCandidates,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error ? error.message : "Daily discovery failed",
      },
      { status: 502 },
    );
  }
}
