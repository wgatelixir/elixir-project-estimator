import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { createDefaultEstimationState } from "@/lib/templates";
import { computeEstimationTotals } from "@/lib/calculations";
import { createEstimationSchema } from "@/lib/validation";
import { toSummary } from "@/lib/serialize";
import { snapshotEstimationVersion } from "@/lib/versioning";
import { denyAnonymous } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const denied = await denyAnonymous();
  if (denied) return denied;

  const q = request.nextUrl.searchParams.get("q")?.trim();

  const rows = await prisma.estimation.findMany({
    where: q
      ? {
          OR: [
            { clientName: { contains: q, mode: "insensitive" } },
            { projectName: { contains: q, mode: "insensitive" } },
          ],
        }
      : undefined,
    orderBy: { updatedAt: "desc" },
  });

  return NextResponse.json(rows.map(toSummary));
}

export async function POST(request: NextRequest) {
  const denied = await denyAnonymous();
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const parsed = createEstimationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  const data = createDefaultEstimationState();
  const totals = computeEstimationTotals(data);

  const row = await prisma.$transaction(async (tx) => {
    const created = await tx.estimation.create({
      data: {
        clientName: parsed.data.clientName,
        projectName: parsed.data.projectName || null,
        ownerName: parsed.data.ownerName || null,
        status: parsed.data.status ?? "DRAFT",
        data: data as unknown as Prisma.InputJsonValue,
        totalHours: totals.totalEffortHours,
        totalPrice: totals.grandTotalPrice,
      },
    });
    await snapshotEstimationVersion(tx, created);
    return created;
  });

  return NextResponse.json(toSummary(row), { status: 201 });
}
