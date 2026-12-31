import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { loadTeam } from "@/lib/team";
import { flattenOtherPlanning, type OtherOccurrence } from "@/lib/otherPlanning";
import type { EstimationState } from "@/lib/types";
import { denyAnonymous } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * The planning of every OTHER estimation (`?exclude=<id>` = the one being
 * edited): one flat list of dated or month-planned occurrences, for the
 * Planning tab's "other proposals" overlay. Closed lost opportunities and
 * estimations with Planning switched off are left out.
 */
export async function GET(request: NextRequest) {
  const denied = await denyAnonymous();
  if (denied) return denied;

  const exclude = request.nextUrl.searchParams.get("exclude");
  // The dashboard calendar also needs the occurrences that have neither date nor month, to plan them from there.
  const includeUnscheduled = request.nextUrl.searchParams.get("unscheduled") === "1";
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

  const occurrences: OtherOccurrence[] = rows.flatMap((row) => flattenOtherPlanning(row, row.data as unknown as EstimationState, team, includeUnscheduled));
  return NextResponse.json(occurrences);
}
