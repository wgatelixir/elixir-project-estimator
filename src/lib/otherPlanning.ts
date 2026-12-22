// Planning of the OTHER estimations, shown next to this one's own planning so
// nobody books the same day twice. Read-only, planning aid only: nothing here
// changes hours or price.
//
// The server flattens every other estimation into a list of dated occurrences
// (`flattenOtherPlanning`), the Planning tab fetches that list once and
// overlays it on the calendar, and `findConflicts` marks where the same named
// person is booked in both.

import { addDaysISO, allOccurrences, occurrenceSpan, type PlannedOccurrence } from "./planning";
import { applyDefaultRoles } from "./defaultRoles";
import { migrateActivityTypes } from "./migrateActivityTypes";
import { migrateAssignees } from "./migrateAssignees";
import type { Assignee, EstimationState, LineActivityType, LocalizedString, OpportunityPhase, TeamState } from "./types";

/** One dated (or month-only) occurrence of another estimation. */
export interface OtherOccurrence {
  estimationId: string;
  clientName: string;
  projectName: string | null;
  opportunityPhase: OpportunityPhase;
  closedWon: boolean;
  wsLabel: LocalizedString;
  topic: LocalizedString;
  activity: LineActivityType;
  /** Start date, "YYYY-MM-DD"; null while only a month is planned. */
  date: string | null;
  endDate: string | null;
  /** "YYYY-MM": the date's own month, else the planned month. */
  month: string;
  assignees: Assignee[];
}

/** Longest range expanded to single days when matching people (a mis-typed end date must not explode). */
const MAX_SPAN_DAYS = 90;

export function flattenOtherPlanning(
  row: { id: string; clientName: string; projectName: string | null; opportunityPhase: OpportunityPhase; closedWon: boolean },
  rawData: EstimationState,
  team: TeamState
): OtherOccurrence[] {
  // Same soft migrations the editor runs on open, so an estimation that was never re-saved reads the same here as in its own editor.
  const data = applyDefaultRoles(migrateActivityTypes(migrateAssignees(rawData)), team);
  const result: OtherOccurrence[] = [];
  for (const occ of allOccurrences(data)) {
    if (!occ.month) continue; // neither a date nor a month: nothing to show
    result.push({
      estimationId: row.id,
      clientName: row.clientName,
      projectName: row.projectName,
      opportunityPhase: row.opportunityPhase,
      closedWon: row.closedWon,
      wsLabel: occ.wsLabel,
      topic: occ.topic,
      activity: occ.activity,
      date: occ.date,
      endDate: occ.endDate,
      month: occ.month,
      assignees: occ.assignees.filter((a) => a.roleId || a.personId),
    });
  }
  return result;
}

/** Every day an occurrence covers (a single day, or its start-end range). */
export function occurrenceDays(date: string, endDate: string | null): string[] {
  const span = occurrenceSpan(date, endDate);
  const days: string[] = [];
  for (let d = span.start, i = 0; i < MAX_SPAN_DAYS && d <= span.end; i++, d = addDaysISO(d, 1)) days.push(d);
  return days;
}

export interface PlanningConflict {
  day: string;
  personId: string;
  own: Pick<PlannedOccurrence, "wsKey" | "itemId" | "occurrenceIndex" | "topic" | "wsLabel">;
  other: OtherOccurrence;
}

/**
 * Where a person named on one of this estimation's dated occurrences is also
 * named on an occurrence of another estimation on the same day. Only named
 * people count - a role alone ("Technical consultant") is too coarse to call a
 * double booking.
 */
export function findConflicts(own: PlannedOccurrence[], others: OtherOccurrence[]): PlanningConflict[] {
  const othersByDayPerson = new Map<string, OtherOccurrence[]>();
  for (const o of others) {
    if (!o.date) continue;
    const people = new Set(o.assignees.map((a) => a.personId).filter((p): p is string => !!p));
    if (people.size === 0) continue;
    for (const day of occurrenceDays(o.date, o.endDate)) {
      for (const p of people) {
        const key = `${day}|${p}`;
        const list = othersByDayPerson.get(key) ?? [];
        list.push(o);
        othersByDayPerson.set(key, list);
      }
    }
  }
  const conflicts: PlanningConflict[] = [];
  for (const occ of own) {
    if (!occ.date) continue;
    const people = new Set(occ.assignees.map((a) => a.personId).filter((p): p is string => !!p));
    for (const day of occurrenceDays(occ.date, occ.endDate)) {
      for (const p of people) {
        for (const other of othersByDayPerson.get(`${day}|${p}`) ?? []) {
          conflicts.push({
            day,
            personId: p,
            own: { wsKey: occ.wsKey, itemId: occ.itemId, occurrenceIndex: occ.occurrenceIndex, topic: occ.topic, wsLabel: occ.wsLabel },
            other,
          });
        }
      }
    }
  }
  return conflicts.sort((a, b) => a.day.localeCompare(b.day));
}
