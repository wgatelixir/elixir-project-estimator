// What the dashboard calendar shows the moment a chip is dropped, before the server has answered:
// the same planning change applied straight to the flat occurrence list. It is a quick approximation
// (the server applies the exact rules - weekends, parts that follow each other - and its answer replaces
// this as soon as it arrives), so a drop feels immediate instead of waiting for the network.

import { HOURS_PER_DAY, addDaysISO, nextWorkday, parseISODate } from "./planning";
import type { OtherOccurrence } from "./otherPlanning";
import type { PlanningOccurrenceRequest } from "./planningOps";

const sameSlot = (o: OtherOccurrence, req: PlanningOccurrenceRequest) =>
  o.estimationId === req.estimationId && o.wsKey === req.wsKey && o.itemId === req.itemId && o.occurrenceIndex === req.occurrenceIndex;

function shifted(o: OtherOccurrence, delta: number): OtherOccurrence {
  if (!o.date) return o;
  const date = addDaysISO(o.date, delta);
  return {
    ...o,
    date,
    endDate: o.endDate ? addDaysISO(o.endDate, delta) : null,
    month: date.slice(0, 7),
    parts: o.parts.map((p) => ({ ...p, date: addDaysISO(p.date, delta) })),
    dayHours: o.dayHours.map((d) => ({ ...d, day: addDaysISO(d.day, delta) })),
  };
}

function scheduled(o: OtherOccurrence, date: string): OtherOccurrence {
  const count = Math.max(1, Math.ceil(o.slotHours / HOURS_PER_DAY));
  const parts = [];
  let day = date;
  for (let i = 0; i < count; i++) {
    parts.push({ date: day, hours: i < count - 1 ? HOURS_PER_DAY : Math.round((o.slotHours - HOURS_PER_DAY * (count - 1)) * 10) / 10, partIndex: i, partCount: count });
    day = nextWorkday(day);
  }
  return { ...o, date, endDate: null, month: date.slice(0, 7), parts, dayHours: parts.map((p) => ({ day: p.date, hours: p.hours })) };
}

export function applyOptimistic(list: OtherOccurrence[], req: PlanningOccurrenceRequest): OtherOccurrence[] {
  return list.map((o) => {
    if (!sameSlot(o, req)) return o;
    return { ...applied(o, req), tentative: false }; // moved by hand = no longer a proposal
  });
}

function applied(o: OtherOccurrence, req: PlanningOccurrenceRequest): OtherOccurrence {
  if (req.op === "shift") return shifted(o, req.deltaDays);
  if (req.op === "schedule") return scheduled(o, req.date);
  // movePart: only that part's day changes.
  const part = o.parts[req.partIndex];
  if (!part) return o;
  return {
    ...o,
    parts: o.parts.map((p) => (p.partIndex === req.partIndex ? { ...p, date: req.date } : p)),
    dayHours: o.dayHours.map((d) => (d.day === part.date ? { ...d, day: req.date } : d)),
  };
}

/** Whole days between two ISO dates. */
export const daysBetween = (from: string, to: string) => Math.round((parseISODate(to).getTime() - parseISODate(from).getTime()) / 86_400_000);
