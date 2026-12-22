import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { applyPlanningOp, planningOccurrenceRequestSchema } from "@/lib/planningOps";
import { snapshotEstimationVersion } from "@/lib/versioning";
import type { EstimationState } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * Plans one occurrence of any estimation from the dashboard calendar: moves it,
 * gives it a date, or moves one part of a split block. Only dates change - never
 * hours, price or anything else - so totals stay as they are. Like every save, it
 * leaves a version snapshot behind. An estimation someone has open in the editor
 * keeps its own copy until reloaded; their next save would overwrite this change.
 */
export async function PATCH(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = planningOccurrenceRequestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const req = parsed.data;

  const existing = await prisma.estimation.findUnique({ where: { id: req.estimationId } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const data = existing.data as unknown as EstimationState;
  const ws = data.standardWorkstreams.find((w) => w.key === req.wsKey);
  if (!ws || !ws.items.some((i) => i.id === req.itemId)) return NextResponse.json({ error: "Occurrence not found" }, { status: 404 });

  const next: EstimationState = {
    ...data,
    standardWorkstreams: data.standardWorkstreams.map((w) => (w.key === req.wsKey ? applyPlanningOp(w, req) : w)),
  };

  await prisma.$transaction(async (tx) => {
    const updated = await tx.estimation.update({ where: { id: existing.id }, data: { data: next as unknown as Prisma.InputJsonValue } });
    await snapshotEstimationVersion(tx, updated);
  });
  return NextResponse.json({ ok: true });
}
