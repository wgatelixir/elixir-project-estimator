// Planning of the OTHER estimations, shown next to this one's own planning so
// nobody books the same day twice. Read-only, planning aid only: nothing here
// changes hours or price.
//
// The server flattens every other estimation into a list of dated occurrences
// (`flattenOtherPlanning`), the Planning tab fetches that list once and
// overlays it on the calendar, and `findConflicts` marks where the same named
// person is booked in both.

import { HOURS_PER_DAY } from "./capacity";
import { lineItemComplexityHours, workstreamMonths } from "./calculations";
import { allOccurrences, occurrenceDays, workDays, type PlannedOccurrence } from "./planning";

export { occurrenceDays };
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
  /** Hours one person spends on this occurrence: (standard effort + complexity) x months - the same slot as the Staffing tab. */
  hours: number;
}

/** Hours per person for each occurrence slot of a line, keyed "wsKey|itemId" (the same for every occurrence of the line). */
export function slotHoursByLine(data: EstimationState): Map<string, number> {
  const map = new Map<string, number>();
  for (const ws of data.standardWorkstreams) {
    const months = workstreamMonths(ws);
    for (const item of ws.items) map.set(`${ws.key}|${item.id}`, (item.standardEffort + lineItemComplexityHours(item, ws)) * months);
  }
  return map;
}

export function flattenOtherPlanning(
  row: { id: string; clientName: string; projectName: string | null; opportunityPhase: OpportunityPhase; closedWon: boolean },
  rawData: EstimationState,
  team: TeamState
): OtherOccurrence[] {
  // Same soft migrations the editor runs on open, so an estimation that was never re-saved reads the same here as in its own editor.
  const data = applyDefaultRoles(migrateActivityTypes(migrateAssignees(rawData)), team);
  const result: OtherOccurrence[] = [];
  const hoursByLine = slotHoursByLine(data);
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
      hours: hoursByLine.get(`${occ.wsKey}|${occ.itemId}`) ?? 0,
    });
  }
  return result;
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

export interface DayOverload {
  day: string;
  personId: string;
  totalHours: number;
  /** Where the hours come from: `client` null = this estimation. */
  parts: { client: string | null; hours: number }[];
}

/**
 * Days on which a named person has more than HOURS_PER_DAY hours across this
 * estimation and the others together. Each occurrence's hours (per person)
 * are spread evenly over the weekdays of its range (`workDays`) - a one-day
 * session sits on its day - so a two-day setup block counts half on each day,
 * the same way as on the Staffing tab. Rule of thumb, not a roster: Team has no
 * availability field. With no other estimations this is the Staffing tab's own
 * overbooking list.
 */
export function findOverloads(own: PlannedOccurrence[], ownHours: Map<string, number>, others: OtherOccurrence[]): DayOverload[] {
  const load = new Map<string, DayOverload>();
  function spread(personIds: string[], date: string, endDate: string | null, hours: number, client: string | null) {
    if (hours <= 0 || personIds.length === 0) return;
    const target = workDays(date, endDate);
    const perDay = hours / target.length;
    for (const day of target) {
      for (const personId of personIds) {
        const key = `${day}|${personId}`;
        const entry = load.get(key) ?? { day, personId, totalHours: 0, parts: [] };
        entry.totalHours += perDay;
        const part = entry.parts.find((p) => p.client === client);
        if (part) part.hours += perDay;
        else entry.parts.push({ client, hours: perDay });
        load.set(key, entry);
      }
    }
  }
  const people = (list: { personId: string | null }[]) => [...new Set(list.map((a) => a.personId).filter((p): p is string => !!p))];
  for (const occ of own) {
    if (occ.date) spread(people(occ.assignees), occ.date, occ.endDate, ownHours.get(`${occ.wsKey}|${occ.itemId}`) ?? 0, null);
  }
  for (const o of others) {
    if (o.date) spread(people(o.assignees), o.date, o.endDate, o.hours, o.clientName);
  }
  return [...load.values()]
    .filter((e) => e.totalHours > HOURS_PER_DAY + 1e-9)
    .map((e) => ({ ...e, totalHours: Math.round(e.totalHours * 10) / 10, parts: e.parts.map((p) => ({ ...p, hours: Math.round(p.hours * 10) / 10 })) }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/**
 * Overlay filter on the Planning calendar: "" = everyone, "role:<id>" = occurrences
 * with that role on them, "person:<id>" = occurrences with that named person. A
 * person's row without a role counts under their usual role from the Team page,
 * the same as on the Staffing tab.
 */
export function matchesPeopleFilter(o: OtherOccurrence, filter: string, team: TeamState): boolean {
  if (!filter) return true;
  const [kind, id] = filter.split(":");
  return o.assignees.some((a) => {
    if (kind === "person") return a.personId === id;
    const role = a.roleId ?? (a.personId ? (team.members.find((m) => m.id === a.personId)?.roleId ?? null) : null);
    return role === id;
  });
}

export interface PortfolioConflict {
  day: string;
  personId: string;
  /** The occurrences that day (from at least two different estimations) that name this person. */
  items: OtherOccurrence[];
}

/**
 * Dashboard calendar: days where one named person is planned in two or more
 * different estimations. The same idea as `findConflicts`, but across the
 * whole portfolio instead of against one open estimation.
 */
export function findPortfolioConflicts(all: OtherOccurrence[]): PortfolioConflict[] {
  const byKey = new Map<string, PortfolioConflict>();
  for (const o of all) {
    if (!o.date) continue;
    const people = new Set(o.assignees.map((a) => a.personId).filter((p): p is string => !!p));
    for (const day of occurrenceDays(o.date, o.endDate)) {
      for (const personId of people) {
        const key = `${day}|${personId}`;
        const entry = byKey.get(key) ?? { day, personId, items: [] };
        entry.items.push(o);
        byKey.set(key, entry);
      }
    }
  }
  return [...byKey.values()].filter((c) => new Set(c.items.map((i) => i.estimationId)).size > 1).sort((a, b) => a.day.localeCompare(b.day));
}
