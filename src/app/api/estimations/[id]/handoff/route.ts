import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeEstimationState } from "@/lib/normalizeEstimation";
import { buildProjectHandoff, handoffFileBaseName, isHandoffPhase } from "@/lib/export/handoff";
import type { EstimationState } from "@/lib/types";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * Downloads the estimator -> Projects hand-off (see src/lib/export/handoff.ts).
 * Built from the latest SAVED version, so the file's `version` always matches
 * its content, and refused unless the deal is FORECASTED or CLOSED_WON - the
 * button in the editor only mirrors this check; this is where it's enforced.
 */
export async function GET(_request: NextRequest, { params }: RouteParams) {
  const { id } = await params;
  const estimation = await prisma.estimation.findUnique({ where: { id } });
  if (!estimation) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const latest = await prisma.estimationVersion.findFirst({
    where: { estimationId: id },
    orderBy: { versionNumber: "desc" },
  });
  if (!latest) {
    return NextResponse.json(
      { error: "This estimation has no saved version yet - save it first.", code: "NO_VERSION" },
      { status: 409 }
    );
  }

  // Both the live row and the version the file is built from must be in an
  // exportable phase. They only differ if someone edited the database by hand.
  if (!isHandoffPhase(estimation.opportunityPhase) || !isHandoffPhase(latest.opportunityPhase)) {
    return NextResponse.json(
      {
        error: "The hand-off is only available when the phase is Forecasted or Closed Won.",
        code: "PHASE_NOT_ELIGIBLE",
        phase: estimation.opportunityPhase,
      },
      { status: 409 }
    );
  }

  const source = {
    estimateId: id,
    version: latest.versionNumber,
    clientName: latest.clientName,
    projectName: latest.projectName,
    ownerName: latest.ownerName,
    status: latest.status,
    opportunityPhase: latest.opportunityPhase,
    closedWonDeadline: latest.closedWonDeadline ? latest.closedWonDeadline.toISOString() : null,
    data: normalizeEstimationState(latest.data as unknown as EstimationState),
  };
  const body = JSON.stringify(buildProjectHandoff(source), null, 2);

  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${handoffFileBaseName(source)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
