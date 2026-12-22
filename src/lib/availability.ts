// How many hours a person can work on a day: HOURS_PER_DAY, except on weekends, Dutch public holidays,
// company days (a day off for the whole team) and the days the person has vacation/leave on the Team page,
// which have no capacity. Used by the occupancy
// view and the overbooking warnings. Planning aid only - nothing here changes hours or price.

import { HOURS_PER_DAY } from "./planning";
import { isWeekend, publicHolidayOn } from "./holidays";
import type { Absence, TeamDayOff, TeamState } from "./types";

export type DayOffReason = "weekend" | "holiday" | "company" | "vacation";

/** The company day (a day off for the whole team, entered on the Team page or on a calendar) on this day, or null. */
export function companyDayOn(day: string, team: TeamState): TeamDayOff | null {
  return team.daysOff?.find((d) => d.from <= day && day <= d.to) ?? null;
}

const absenceOf = (personId: string, day: string, team: TeamState): Absence | null =>
  team.members.find((m) => m.id === personId)?.absences?.find((a) => a.from <= day && day <= a.to) ?? null;

/** Whether this person has vacation/leave entered on this day (a weekend or public holiday inside a period counts too). */
export function hasAbsenceOn(day: string, personId: string, team: TeamState): boolean {
  return absenceOf(personId, day, team) !== null;
}

/** Why this person cannot work on this day, or null when they can. */
export function dayOffReason(day: string, personId: string, team: TeamState): DayOffReason | null {
  if (isWeekend(day)) return "weekend";
  if (publicHolidayOn(day)) return "holiday";
  if (companyDayOn(day, team)) return "company";
  return absenceOf(personId, day, team) ? "vacation" : null;
}

/** Hours this person can work on this day: 0 on a day off. */
export function dayCapacity(day: string, personId: string, team: TeamState): number {
  return dayOffReason(day, personId, team) ? 0 : HOURS_PER_DAY;
}

export function periodCapacity(days: string[], personId: string, team: TeamState): number {
  return days.reduce((sum, d) => sum + dayCapacity(d, personId, team), 0);
}

/** Names of the (non-archived) people on vacation/leave on a weekday that is not a public holiday - for a note in a calendar cell. */
export function peopleOffOn(day: string, team: TeamState): string[] {
  if (isWeekend(day) || publicHolidayOn(day) || companyDayOn(day, team)) return [];
  return team.members.filter((m) => !m.archived && m.absences?.some((a) => a.from <= day && day <= a.to)).map((m) => m.name);
}

/** Wording for a day off, for warnings and cell notes. */
export const DAY_OFF_TEXT: Record<DayOffReason, { en: string; nl: string }> = {
  weekend: { en: "weekend", nl: "weekend" },
  holiday: { en: "public holiday", nl: "feestdag" },
  company: { en: "company day", nl: "bedrijfsdag" },
  vacation: { en: "vacation", nl: "vakantie" },
};

export function absenceLabelOn(day: string, personId: string, team: TeamState): string | null {
  return absenceOf(personId, day, team)?.label ?? null;
}
