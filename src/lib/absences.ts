// Edits to a person's vacation periods (Team page / calendars): add a range of days, or clear one.
// Pure functions over the list; ids for new periods come from the caller. Capacity only - never hours or price.

import { addDaysISO } from "./planning";
import type { Absence } from "./types";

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
