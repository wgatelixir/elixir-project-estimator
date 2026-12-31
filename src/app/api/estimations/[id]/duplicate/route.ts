import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { toSummary } from "@/lib/serialize";
import { snapshotEstimationVersion } from "@/lib/versioning";
import { denyAnonymous } from "@/lib/auth";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * "Snapshot" a working estimation: copies its current state into a new,
 * independent record so the original can keep being edited while this copy
 * is frozen for a proposal.
 */
export async function POST(_request: NextRequest, { params }: RouteParams) {
  const denied = await denyAnonymous();
  if (denied) return denied;

  const { id } = await params;
  const existing = await prisma.estimation.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.estimation.create({
      data: {
        clientName: existing.clientName,
        projectName: existing.projectName,
        ownerName: existing.ownerName,
        status: "DRAFT",
        data: existing.data as Prisma.InputJsonValue,
        totalHours: existing.totalHours,
        totalPrice: existing.totalPrice,
      },
    });
    await snapshotEstimationVersion(tx, created, `Duplicated from "${existing.clientName}"`);
    return created;
  });

  return NextResponse.json(toSummary(row), { status: 201 });
}
