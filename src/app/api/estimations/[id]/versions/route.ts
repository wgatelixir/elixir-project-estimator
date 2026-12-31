import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toVersionSummary } from "@/lib/serialize";
import { denyAnonymous } from "@/lib/auth";

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  const denied = await denyAnonymous();
  if (denied) return denied;

  const { id } = await params;
  const rows = await prisma.estimationVersion.findMany({
    where: { estimationId: id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      estimationId: true,
      versionNumber: true,
      clientName: true,
      projectName: true,
      ownerName: true,
      status: true,
      opportunityPhase: true,
      closedWon: true,
      closedWonDeadline: true,
      totalHours: true,
      totalPrice: true,
      note: true,
      savedBy: true,
      createdAt: true,
    },
  });
  return NextResponse.json(rows.map(toVersionSummary));
}
