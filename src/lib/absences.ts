// Edits to a person's vacation periods (Team page / calendars): add a range of days, or clear one.
// Pure functions over the list; ids for new periods come from the caller. Capacity only - never hours or price.

import { addDaysISO } from "./planning";
import type { Absence, TeamDayOff } from "./types";

/**
 * Adds the days from..to (both included). Periods that overlap it or touch it (the day before or after)
 * are merged into one; the merged period keeps the label of the earliest merged one.
 */
export function addAbsenceRange(list: Absence[], from: string, to: string, newId: () => string, label?: string): Absence[] {
  let start = from <= to ? from : to;
  let end = from <= to ? to : from;
  let keptLabel = label;
  const rest: Absence[] = [];
  const merged = list.filter((a) => a.from <= addDaysISO(end, 1) && a.to >= addDaysISO(start, -1)).sort((a, b) => a.from.localeCompare(b.from));
  for (const a of list) if (!merged.includes(a)) rest.push(a);
  for (const a of merged) {
    if (a.from < start) start = a.from;
    if (a.to > end) end = a.to;
  }
  keptLabel = merged.find((a) => a.label)?.label ?? keptLabel;
  const id = merged[0]?.id ?? newId();
  return [...rest, { id, from: start, to: end, ...(keptLabel ? { label: keptLabel } : {}) }].sort((a, b) => a.from.localeCompare(b.from));
}

/** Clears the days from..to (both included): a period that is cut in the middle becomes two. */
export function removeAbsenceRange(list: Absence[], from: string, to: string, newId: () => string): Absence[] {
  const lo = from <= to ? from : to;
  const hi = from <= to ? to : from;
  const out: Absence[] = [];
  for (const a of list) {
    if (a.to < lo || a.from > hi) {
      out.push(a);
      continue;
    }
    if (a.from < lo) out.push({ ...a, to: addDaysISO(lo, -1) });
    if (a.to > hi) out.push({ ...a, id: a.from < lo ? newId() : a.id, from: addDaysISO(hi, 1) });
  }
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

/**
 * Company days (days off for the whole team): adds from..to under a name. Only periods with the SAME name that
 * overlap or touch are merged; a differently named period next to it stays its own (two closures back to back
 * keep their own names).
 */
export function addDayOffRange(list: TeamDayOff[], from: string, to: string, label: string, newId: () => string): TeamDayOff[] {
  const same = list.filter((d) => d.label === label);
  const other = list.filter((d) => d.label !== label);
  const merged = addAbsenceRange(same, from, to, newId, label) as TeamDayOff[];
  return [...other, ...merged.map((d) => ({ ...d, label }))].sort((a, b) => a.from.localeCompare(b.from));
}

/** Clears the days from..to from the company days, whatever their name (a period cut in the middle becomes two). */
export function removeDayOffRange(list: TeamDayOff[], from: string, to: string, newId: () => string): TeamDayOff[] {
  return removeAbsenceRange(list, from, to, newId) as TeamDayOff[];
}
