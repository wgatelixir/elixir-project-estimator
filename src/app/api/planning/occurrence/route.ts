import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { isWeekendDate } from "@/lib/planning";
import { applyPlanningOp, planningOccurrenceRequestSchema } from "@/lib/planningOps";
import { snapshotEstimationVersion } from "@/lib/versioning";
import { loadTeam } from "@/lib/team";
import { flattenOtherPlanning } from "@/lib/otherPlanning";
import type { EstimationState } from "@/lib/types";
import { denyAnonymous } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Plans one occurrence of any estimation from the dashboard calendar: moves it,
 * gives it a date, or moves one part of a split block. Only dates change - never
 * hours, price or anything else - so totals stay as they are. Like every save, it
 * leaves a version snapshot behind. Answers with that estimation's occurrences as they are now, so the
 * dashboard can update itself without reloading everything. An estimation someone has open in the editor
 * keeps its own copy until reloaded; their next save would overwrite this change.
 */
export async function PATCH(request: NextRequest) {
  const denied = await denyAnonymous();
  if (denied) return denied;

  const body = await request.json().catch(() => null);
  const parsed = planningOccurrenceRequestSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const req = parsed.data;

  const existing = await prisma.estimation.findUnique({ where: { id: req.estimationId } });
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const data = existing.data as unknown as EstimationState;
  const ws = data.standardWorkstreams.find((w) => w.key === req.wsKey);
  if (!ws || !ws.items.some((i) => i.id === req.itemId)) return NextResponse.json({ error: "Occurrence not found" }, { status: 404 });

  // Planning never lands on a weekend: the date functions leave the data as it was when they refuse, and that is answered as 422.
  const applied = applyPlanningOp(ws, req);
  if (applied === ws) {
    const weekend = req.op === "shift" || isWeekendDate(req.date);
    return NextResponse.json({ error: weekend ? "weekend" : "no_change" }, { status: 422 });
  }
  const next: EstimationState = {
    ...data,
    standardWorkstreams: data.standardWorkstreams.map((w) => (w.key === req.wsKey ? applied : w)),
  };

  const [updated, team] = await Promise.all([
    prisma.$transaction(async (tx) => {
      const row = await tx.estimation.update({ where: { id: existing.id }, data: { data: next as unknown as Prisma.InputJsonValue } });
      await snapshotEstimationVersion(tx, row);
      return row;
    }),
    loadTeam(),
  ]);
  return NextResponse.json({ ok: true, occurrences: flattenOtherPlanning(updated, next, team, true) });
}
