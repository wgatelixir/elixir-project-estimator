import { NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import type { EstimationState, StandardLineItem } from "@/lib/types";
import { prisma } from "@/lib/prisma";
import { STANDARD_WORKSTREAM_TEMPLATES } from "@/lib/templates";
import { computeEstimationTotals } from "@/lib/calculations";
import { snapshotEstimationVersion } from "@/lib/versioning";

// One-time migration: adds the five new "Interview Recap" lines (2h each,
// processing/elaborating an interview's own findings - distinct from the
// existing "Interview Setup" write-up) to every existing estimation's
// Business Assessment workstream. Confirmed with the Elixir team
// (2026-12) that this real scope increase should also land on
// already-saved estimations, not just new ones - this is NOT the usual
// "only patch if unchanged" backfill, since it adds a line rather than
// relabeling one; it DOES add +2h/line to any estimation that has the
// matching interview session, including ones already sent to a client.
//
// A recap line is only added when: its linked interview session still
// exists in that estimation (no session = nothing to process), and the
// recap line doesn't already exist there yet (id match) - safe to run
// more than once. Inserted right after that interview's own "Interview
// Setup" line when present, otherwise appended. Delete this route once
// it's been run against production.

const KEY = "business_assessment";
// Explicit triples rather than deriving setupId from sessionId by string
// surgery - less clever, but a wrong derivation here would silently insert
// a recap line in the wrong spot (or miss the "after Setup" placement)
// across every estimation in the database.
const RECAP_TRIPLES = [
  { sessionId: "business_assessment-1-strategy-interview", setupId: "business_assessment-7-strategy-interview", recapId: "business_assessment-13-strategy-interview-recap" },
  { sessionId: "business_assessment-2-marketing-interview", setupId: "business_assessment-8-marketing-interview", recapId: "business_assessment-14-marketing-interview-recap" },
  { sessionId: "business_assessment-3-sales-interview", setupId: "business_assessment-9-sales-interview", recapId: "business_assessment-15-sales-interview-recap" },
  { sessionId: "business_assessment-4-service-interview", setupId: "business_assessment-10-service-interview", recapId: "business_assessment-16-service-interview-recap" },
  { sessionId: "business_assessment-5-datait-interview-reverse-demo", setupId: "business_assessment-11-datait-interview-reverse-demo", recapId: "business_assessment-17-datait-interview-reverse-demo-recap" },
];

const businessAssessment = STANDARD_WORKSTREAM_TEMPLATES.find((ws) => ws.key === KEY);
const canonicalRecapLines = new Map(
  (businessAssessment?.items ?? [])
    .filter((item) => RECAP_TRIPLES.some((t) => t.recapId === item.id))
    .map((item) => [item.id, item])
);

export async function POST() {
  if (canonicalRecapLines.size !== RECAP_TRIPLES.length) {
    return NextResponse.json({ error: "Current template is missing one or more canonical recap lines" }, { status: 500 });
  }

  const rows = await prisma.estimation.findMany();

  let estimationsUpdated = 0;
  let linesAdded = 0;

  for (const row of rows) {
    const data = row.data as unknown as EstimationState;
    const ws = (data.standardWorkstreams ?? []).find((w) => w.key === KEY);
    if (!ws) continue;

    const existingIds = new Set(ws.items.map((item) => item.id));
    let changed = false;

    for (const { sessionId, setupId, recapId } of RECAP_TRIPLES) {
      if (existingIds.has(recapId)) continue;
      const sessionExists = ws.items.some((item) => item.id === sessionId);
      if (!sessionExists) continue;

      const canonical = canonicalRecapLines.get(recapId) as StandardLineItem;
      const setupIndex = ws.items.findIndex((item) => item.id === setupId);
      const insertAt = setupIndex >= 0 ? setupIndex + 1 : ws.items.length;
      ws.items.splice(insertAt, 0, { ...canonical });
      existingIds.add(recapId);
      changed = true;
      linesAdded++;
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
      await snapshotEstimationVersion(tx, updated, "Added Interview Wrap-up lines (2h each) for existing interview sessions");
    });
    estimationsUpdated++;
  }

  return NextResponse.json({
    estimationsScanned: rows.length,
    estimationsUpdated,
    linesAdded,
  });
}
