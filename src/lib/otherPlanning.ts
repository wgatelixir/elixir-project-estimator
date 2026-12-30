// Planning of the OTHER estimations, shown next to this one's own planning so
// nobody books the same day twice. Planning aid only: nothing here changes
// hours or price.
//
// The server flattens every estimation into a list of occurrences
// (`flattenOtherPlanning`); the Planning tab overlays the other estimations on
// its calendar and the dashboard calendar shows (and lets you plan) all of
// them. `findConflicts` / `findOverloads` / `findPortfolioConflicts` mark where
// the same named person is booked twice or for more than a day's hours.

import { allOccurrences, occurrenceDays, type OccurrencePart, type PlannedOccurrence } from "./planning";
import { dayCapacity, dayOffReason, type DayOffReason } from "./availability";
import { applyDefaultRoles } from "./defaultRoles";
import { migrateActivityTypes } from "./migrateActivityTypes";
import { migrateAssignees } from "./migrateAssignees";
import type { Assignee, EstimationState, LineActivityType, LocalizedString, OpportunityPhase, TeamState } from "./types";

export { occurrenceDays };

/** One occurrence of an estimation, with enough to draw it, find it again in its estimation and add up its hours. */
export interface OtherOccurrence {
  estimationId: string;
  clientName: string;
  projectName: string | null;
  opportunityPhase: OpportunityPhase;
  closedWon: boolean;
  wsKey: string;
  wsLabel: LocalizedString;
  itemId: string;
  occurrenceIndex: number;
  topic: LocalizedString;
  activity: LineActivityType;
  /** Start date, "YYYY-MM-DD"; null while only a month is planned (or nothing yet). */
  date: string | null;
  endDate: string | null;
  /** "YYYY-MM": the date's own month, else the planned month; null = not planned at all yet. */
  month: string | null;
  /** Proposed by the automatic planner, not confirmed yet. */
  tentative: boolean;
  assignees: Assignee[];
  peopleCount: number;
  /** Hours one person spends on this occurrence: (standard effort + complexity) x months - the same slot as the Staffing tab. */
  slotHours: number;
  /** Its calendar blocks: a block of more than 8 hours is split over days (see occurrenceParts). */
  parts: OccurrencePart[];
  /** Hours per person on each day it occupies. */
  dayHours: { day: string; hours: number }[];
}

/**
 * Every occurrence of one estimation. Occurrences with neither a date nor a
 * month are left out unless `includeUnscheduled` - the dashboard calendar needs
 * them to plan them from there.
 */
export function flattenOtherPlanning(
  row: { id: string; clientName: string; projectName: string | null; opportunityPhase: OpportunityPhase; closedWon: boolean },
  rawData: EstimationState,
  team: TeamState,
  includeUnscheduled = false
): OtherOccurrence[] {
  // Same soft migrations the editor runs on open, so an estimation that was never re-saved reads the same here as in its own editor.
  const data = applyDefaultRoles(migrateActivityTypes(migrateAssignees(rawData)), team);
  const result: OtherOccurrence[] = [];
  for (const occ of allOccurrences(data)) {
    if (!occ.month && !includeUnscheduled) continue;
    result.push({
      estimationId: row.id,
      clientName: row.clientName,
      projectName: row.projectName,
      opportunityPhase: row.opportunityPhase,
      closedWon: row.closedWon,
      wsKey: occ.wsKey,
      wsLabel: occ.wsLabel,
      itemId: occ.itemId,
      occurrenceIndex: occ.occurrenceIndex,
      topic: occ.topic,
      activity: occ.activity,
      date: occ.date,
      endDate: occ.endDate,
      month: occ.month,
      tentative: occ.tentative,
      assignees: occ.assignees.filter((a) => a.roleId || a.personId),
      peopleCount: occ.peopleCount,
      slotHours: occ.slotHours,
      parts: occ.parts,
      dayHours: occ.dayHours,
    });
  }
  return result;
}

const peopleOf = (list: { personId: string | null }[]) => [...new Set(list.map((a) => a.personId).filter((p): p is string => !!p))];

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
    for (const p of peopleOf(o.assignees)) {
      for (const { day } of o.dayHours) {
        const key = `${day}|${p}`;
        othersByDayPerson.set(key, [...(othersByDayPerson.get(key) ?? []), o]);
      }
    }
  }
  const conflicts: PlanningConflict[] = [];
  for (const occ of own) {
    for (const p of peopleOf(occ.assignees)) {
      for (const { day } of occ.dayHours) {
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
  /** What the person can work that day: 8, or 0 on a weekend, public holiday or their own vacation. */
  capacity: number;
  /** Why the capacity is 0 (null on a normal day). */
  reason: DayOffReason | null;
  /** Where the hours come from: `client` null = this estimation. */
  parts: { client: string | null; hours: number }[];
}

/**
 * Days on which a named person has more hours than they can work (8, or 0 on a weekend, Dutch public
 * holiday or one of their own vacation periods on the Team page) across this
 * estimation and the others together. Each occurrence's hours (per person) sit
 * on the days of its calendar blocks - a block over 8 hours is split over
 * days - or, for a start-end range, are spread over the range's weekdays
 * (`occurrenceDayHours`), the same as on the Staffing tab. Rule of thumb, not a
 * roster: Team has no availability field.
 */
export function findOverloads(own: PlannedOccurrence[], others: OtherOccurrence[], team: TeamState): DayOverload[] {
  const load = new Map<string, DayOverload>();
  function add(personIds: string[], dayHours: { day: string; hours: number }[], client: string | null) {
    for (const { day, hours } of dayHours) {
      if (hours <= 0) continue;
      for (const personId of personIds) {
        const key = `${day}|${personId}`;
        const entry = load.get(key) ?? { day, personId, totalHours: 0, capacity: dayCapacity(day, personId, team), reason: dayOffReason(day, personId, team), parts: [] };
        entry.totalHours += hours;
        const part = entry.parts.find((p) => p.client === client);
        if (part) part.hours += hours;
        else entry.parts.push({ client, hours });
        load.set(key, entry);
      }
    }
  }
  for (const occ of own) add(peopleOf(occ.assignees), occ.dayHours, null);
  for (const o of others) add(peopleOf(o.assignees), o.dayHours, o.clientName);
  return [...load.values()]
    .filter((e) => e.totalHours > e.capacity + 1e-9)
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
    const people = peopleOf(o.assignees);
    for (const { day } of o.dayHours) {
      for (const personId of people) {
        const key = `${day}|${personId}`;
        const entry = byKey.get(key) ?? { day, personId, items: [] };
        if (!entry.items.includes(o)) entry.items.push(o);
        byKey.set(key, entry);
      }
    }
  }
  return [...byKey.values()].filter((c) => new Set(c.items.map((i) => i.estimationId)).size > 1).sort((a, b) => a.day.localeCompare(b.day));
}
