// A planning change to ONE occurrence of ONE estimation, as sent by the dashboard
// calendar (which edits estimations it does not have open). The same functions the
// Planning tab uses do the actual work (planning.ts), so both behave identically.

import { z } from "zod";
import { scheduleOccurrenceOn, setOccurrencePartDate, shiftOccurrence } from "./planning";
import type { StandardWorkstream } from "./types";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const planningOpSchema = z.discriminatedUnion("op", [
  /** Moves a scheduled block (and its parts) by this many days. */
  z.object({ op: z.literal("shift"), deltaDays: z.number().int().min(-3650).max(3650) }),
  /** Gives a not yet dated occurrence this date. */
  z.object({ op: z.literal("schedule"), date: isoDate }),
  /** Moves one continuation part (2nd, 3rd...) of a split block to this date. */
  z.object({ op: z.literal("movePart"), partIndex: z.number().int().min(1).max(50), date: isoDate }),
]);

export const planningOccurrenceRequestSchema = z
  .object({
    estimationId: z.string().min(1),
    wsKey: z.string().min(1),
    itemId: z.string().min(1),
    occurrenceIndex: z.number().int().min(0).max(500),
  })
  .and(planningOpSchema);

export type PlanningOccurrenceRequest = z.infer<typeof planningOccurrenceRequestSchema>;

export function applyPlanningOp(ws: StandardWorkstream, req: PlanningOccurrenceRequest): StandardWorkstream {
  switch (req.op) {
    case "shift":
      return shiftOccurrence(ws, req.itemId, req.occurrenceIndex, req.deltaDays);
    case "schedule":
      return scheduleOccurrenceOn(ws, req.itemId, req.occurrenceIndex, req.date);
    case "movePart":
      return setOccurrencePartDate(ws, req.itemId, req.occurrenceIndex, req.partIndex, req.date);
  }
}
