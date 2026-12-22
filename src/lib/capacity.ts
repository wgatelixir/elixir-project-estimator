// Bezetting (staffing load): how many hours each role and each person ends
// up with, worked out from the estimation itself - no separate input.
//
// The hours come from the same formula as every total: a line's Final Effort
// is (standard effort + complexity) x people x occurrences (x months on a
// retainer). One "slot" is one person on one occurrence of a line, worth
// (standard effort + complexity) hours (x months). Each assignee row on an
// occurrence (see Assignee) fills one slot; slots nobody filled - because the
// line calls for more people than were assigned - stay "not assigned", so
// the report always adds up to the estimation's own line hours. Naming more
// people than the line calls for is allowed but flagged, since those hours
// are not in the budget.
//
// A slot lands in the month of its occurrence's start date (the date the
// Planning tab holds); slots without a date count as "not scheduled yet".
// Percentage-based project management is not a line, so it is not in the
// role/person tables; the named project manager(s) (EstimationState.
// projectManagers) are reported next to them with their share of those hours. Integrations (Third Party,
// ElixirSync) have no occurrences or assignees and are not included.
//
// Pure planning aid: nothing here feeds back into any hours or price.

import { computeEstimationTotals, lineItemComplexityHours, lineItemOccurrences, lineItemPeopleCount, workstreamMonths } from "./calculations";
import { effectiveProjectManagers } from "./defaultRoles";
import { dayCapacity, dayOffReason, type DayOffReason } from "./availability";
import { HOURS_PER_DAY, occurrenceAssignees, occurrenceDate, occurrenceDayHours, occurrenceEndDate, occurrencePlannedMonth, occurrenceTopic } from "./planning";

export { HOURS_PER_DAY };
import type { EstimationState, LineActivityType, LocalizedString, TeamState } from "./types";


export interface CapacityDetail {
  wsLabel: LocalizedString;
  topic: LocalizedString;
  activity: LineActivityType;
  date: string | null;
  endDate: string | null;
  /** The month ("YYYY-MM") it is planned in while it has no date yet - hours then count in that month, just without a day. */
  plannedMonth: string | null;
  hours: number;
}

export type CapacityRowKind =
  /** A named person (id = TeamMember id) or a role (id = TeamRole id). */
  | "entry"
  /** Person table only: a role was picked but no named person yet. Role table only: a person was picked who has no role. */
  | "incomplete"
  /** Slots nobody was assigned to. */
  | "unassigned";

export interface CapacityRow {
  kind: CapacityRowKind;
  id: string | null;
  hours: number;
  /** Number of person-slots (one person on one occurrence). */
  slots: number;
  /** Hours by start month ("YYYY-MM"). */
  byMonth: Record<string, number>;
  unscheduledHours: number;
  details: CapacityDetail[];
}

export interface CapacityReport {
  /** Every month with scheduled hours, sorted ("YYYY-MM"). */
  months: string[];
  persons: CapacityRow[];
  roles: CapacityRow[];
  /** Hours of the estimation's lines (excl. percentage PM, integrations): assigned + not assigned. */
  lineHours: number;
  assignedHours: number;
  unassignedHours: number;
  /** Hours assigned beyond the line's people count - not in the estimation's budget. */
  overAssignedHours: number;
  /** Percentage-based project management across the enabled workstreams - not attributable to a person here. */
  pmPercentHours: number;
  /** The named project manager(s) (EstimationState.projectManagers) with their equal share of the percentage PM hours. Reported next to the tables, not inside them: PM has no dates or occurrences. */
  projectManagers: { roleId: string | null; personId: string | null; hours: number }[];
  /** Named people with more than HOURS_PER_DAY on one day (an occurrence's hours spread over the weekdays of its range). */
  overbooked: { personId: string; date: string; hours: number; capacity: number; reason: DayOffReason | null }[];
}

function newRow(kind: CapacityRowKind, id: string | null): CapacityRow {
  return { kind, id, hours: 0, slots: 0, byMonth: {}, unscheduledHours: 0, details: [] };
}

function add(row: CapacityRow, hours: number, detail: CapacityDetail) {
  row.hours += hours;
  row.slots += 1;
  const month = detail.date?.slice(0, 7) ?? detail.plannedMonth;
  if (month) {
    row.byMonth[month] = (row.byMonth[month] ?? 0) + hours;
  } else {
    row.unscheduledHours += hours;
  }
  row.details.push(detail);
}

export function computeCapacity(data: EstimationState, team: TeamState): CapacityReport {
  const persons = new Map<string, CapacityRow>();
  const roles = new Map<string, CapacityRow>();
  const noName = newRow("incomplete", null);
  const noRole = newRow("incomplete", null);
  const unassignedPersons = newRow("unassigned", null);
  const unassignedRoles = newRow("unassigned", null);
  const dayLoad = new Map<string, number>();
  const monthSet = new Set<string>();
  let lineHours = 0;
  let assignedHours = 0;
  let unassignedHours = 0;
  let overAssignedHours = 0;

  const usualRole = (personId: string) => team.members.find((m) => m.id === personId)?.roleId ?? null;
  const rowFor = (map: Map<string, CapacityRow>, id: string) => {
    let row = map.get(id);
    if (!row) {
      row = newRow("entry", id);
      map.set(id, row);
    }
    return row;
  };

  for (const ws of data.standardWorkstreams) {
    if (!ws.enabled) continue;
    const months = workstreamMonths(ws);
    for (const item of ws.items) {
      if (!item.enabled) continue;
      const slotHours = (item.standardEffort + lineItemComplexityHours(item, ws)) * months;
      const people = lineItemPeopleCount(item);
      const occurrences = lineItemOccurrences(item);
      lineHours += slotHours * people * occurrences;
      for (let i = 0; i < occurrences; i++) {
        const filled = occurrenceAssignees(item, i).filter((a) => a.personId || a.roleId);
        const detail: CapacityDetail = {
          wsLabel: ws.label,
          topic: occurrenceTopic(item, i),
          activity: item.activity,
          date: occurrenceDate(item, i),
          endDate: occurrenceEndDate(item, i),
          plannedMonth: occurrencePlannedMonth(item, i),
          hours: slotHours,
        };
        const detailMonth = detail.date?.slice(0, 7) ?? detail.plannedMonth;
        if (detailMonth) monthSet.add(detailMonth);
        for (const a of filled) {
          const roleId = a.roleId ?? (a.personId ? usualRole(a.personId) : null);
          add(a.personId ? rowFor(persons, a.personId) : noName, slotHours, detail);
          add(roleId ? rowFor(roles, roleId) : noRole, slotHours, detail);
          if (a.personId && detail.date) {
            // The hours of each calendar block (a block over 8 hours is split over days) or, for a range, spread over its weekdays - same as the Planning calendar.
            for (const { day, hours } of occurrenceDayHours(item, ws, i)) {
              const key = `${a.personId}|${day}`;
              dayLoad.set(key, (dayLoad.get(key) ?? 0) + hours);
            }
          }
        }
        assignedHours += slotHours * Math.min(filled.length, people);
        if (filled.length > people) overAssignedHours += slotHours * (filled.length - people);
        const missing = Math.max(0, people - filled.length);
        for (let m = 0; m < missing; m++) {
          add(unassignedPersons, slotHours, detail);
          add(unassignedRoles, slotHours, detail);
          unassignedHours += slotHours;
        }
      }
    }
  }

  const byHours = (a: CapacityRow, b: CapacityRow) => b.hours - a.hours;
  const finish = (map: Map<string, CapacityRow>, incomplete: CapacityRow, unassigned: CapacityRow) => {
    const rows = [...map.values()].sort(byHours);
    if (incomplete.slots > 0) rows.push(incomplete);
    if (unassigned.slots > 0) rows.push(unassigned);
    for (const r of rows) r.details.sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999"));
    return rows;
  };

  const totals = computeEstimationTotals(data);
  const pmPercentHours = totals.workstreams.filter((w) => w.enabled).reduce((sum, w) => sum + w.pmHours, 0);

  const pms = effectiveProjectManagers(data, team);

  const overbooked = [...dayLoad.entries()]
    .map(([key, hours]) => {
      const [personId, date] = key.split("|");
      return { personId, date, hours: Math.round(hours * 10) / 10, capacity: dayCapacity(date, personId, team), reason: dayOffReason(date, personId, team) };
    })
    .filter((o) => o.hours > o.capacity + 1e-9)
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    months: [...monthSet].sort(),
    persons: finish(persons, noName, unassignedPersons),
    roles: finish(roles, noRole, unassignedRoles),
    lineHours,
    assignedHours,
    unassignedHours,
    overAssignedHours,
    pmPercentHours,
    projectManagers: pms.map((a) => ({ roleId: a.roleId ?? (a.personId ? usualRole(a.personId) : null), personId: a.personId, hours: pmPercentHours / pms.length })),
    overbooked,
  };
}
