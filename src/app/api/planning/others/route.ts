import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadTeam } from "@/lib/team";
import { flattenOtherPlanning, type OtherOccurrence } from "@/lib/otherPlanning";
import type { EstimationState } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * The planning of every OTHER estimation (`?exclude=<id>` = the one being
 * edited): one flat list of dated or month-planned occurrences, for the
 * Planning tab's "other proposals" overlay. Closed lost opportunities and
 * estimations with Planning switched off are left out.
 */
export async function GET(request: NextRequest) {
  const exclude = request.nextUrl.searchParams.get("exclude");
  const [rows, team] = await Promise.all([
    prisma.estimation.findMany({
      where: {
        ...(exclude ? { id: { not: exclude } } : {}),
        opportunityPhase: { not: "CLOSED_LOST" },
        data: { path: ["planningEnabled"], equals: true },
      },
      select: { id: true, clientName: true, projectName: true, opportunityPhase: true, closedWon: true, data: true },
    }),
    loadTeam(),
  ]);

  const occurrences: OtherOccurrence[] = rows.flatMap((row) => flattenOtherPlanning(row, row.data as unknown as EstimationState, team));
  return NextResponse.json(occurrences);
}
