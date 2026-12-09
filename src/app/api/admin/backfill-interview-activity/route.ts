import { NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import type { EstimationState, LineActivityType } from "@/lib/types";
import { prisma } from "@/lib/prisma";
import { computeEstimationTotals } from "@/lib/calculations";
import { snapshotEstimationVersion } from "@/lib/versioning";

// One-time migration: the five Business Assessment interview pairs (Strategy,
// Marketing, Sales, Service, Data/IT Reverse demo - NOT "Fit Gap Analysis &
// Solution Design", which isn't an interview) moved from "Session"/"Setup" to
// the new "Interview"/"Interview Setup" activity types in templates.ts, so
// their badge reads "Interview" instead of "Session" next to a topic that
// already says Interview. A line only gets patched when it's STILL EXACTLY
// the old activity, so one the user already changed themselves (to anything,
// the new type included) is never overwritten. Nothing else about the line
// (hours, complexity, linkedTo, enabled) changes, and since Interview/Interview
// Setup are mechanically identical to Session/Setup, totals don't move either
// - they're recomputed anyway, for parity with the label backfill this
// mirrors. Delete this route once it's been run against production.

const KEY = "business_assessment";

const PATCHES: { id: string; from: LineActivityType; to: LineActivityType }[] = [
  { id: "business_assessment-1-strategy-interview", from: "Session", to: "Interview" },
  { id: "business_assessment-2-marketing-interview", from: "Session", to: "Interview" },
  { id: "business_assessment-3-sales-interview", from: "Session", to: "Interview" },
  { id: "business_assessment-4-service-interview", from: "Session", to: "Interview" },
  { id: "business_assessment-5-datait-interview-reverse-demo", from: "Session", to: "Interview" },
  { id: "business_assessment-7-strategy-interview", from: "Setup", to: "Interview Setup" },
  { id: "business_assessment-8-marketing-interview", from: "Setup", to: "Interview Setup" },
  { id: "business_assessment-9-sales-interview", from: "Setup", to: "Interview Setup" },
  { id: "business_assessment-10-service-interview", from: "Setup", to: "Interview Setup" },
  { id: "business_assessment-11-datait-interview-reverse-demo", from: "Setup", to: "Interview Setup" },
];
const PATCH_BY_ID = new Map(PATCHES.map((p) => [p.id, p]));

export async function POST() {
  const rows = await prisma.estimation.findMany();

  let estimationsUpdated = 0;
  let itemsPatched = 0;

  for (const row of rows) {
    const data = row.data as unknown as EstimationState;
    const ws = (data.standardWorkstreams ?? []).find((w) => w.key === KEY);
    if (!ws) continue;

    let changed = false;
    for (const item of ws.items ?? []) {
      const patch = PATCH_BY_ID.get(item.id);
      if (!patch || item.activity !== patch.from) continue;
      item.activity = patch.to;
      changed = true;
      itemsPatched++;
    }
    if (!changed) continue;

    const totals = computeEstimationTotals(data);
    await prisma.$transaction(async (tx) => {
      const updated = await tx.estimation.update({
        where: { id: row.id },
        data: {
          data: data as unknown as Prisma.InputJsonValue,
          totalHours: totals.totalEffortHours,
          totalPrice: totals.grandTotalPrice,
        },
      });
      await snapshotEstimationVersion(tx, updated, 'Interview lines relabeled: "Session"/"Setup" → "Interview"/"Interview Setup"');
    });
    estimationsUpdated++;
  }

  return NextResponse.json({
    estimationsScanned: rows.length,
    estimationsUpdated,
    itemsPatched,
  });
}
