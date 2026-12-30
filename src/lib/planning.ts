// Planning: scheduling individual session occurrences on calendar dates, and
// deriving a per-workstream Gantt range from whatever's been scheduled.
// Entirely a planning aid - nothing here touches hours, price or any total.
// A planned date is always a plain "YYYY-MM-DD" calendar date, never a
// timestamp, so it can't shift a day depending on the viewer's time zone.

import { isWeekend, isWorkingDay } from "./holidays";

/**
 * Planning never lands on a Saturday or Sunday (decided 2026-12-22): every date-setting function below leaves
 * the data untouched (returns the very same object) when it would put a start, end or part on a weekend, and
 * the screens say why with this text. Holidays and vacation are different: they only warn.
 */
export const WEEKEND_PLANNING_TEXT: LocalizedString = {
  en: "Planning on a Saturday or Sunday is not possible - choose a weekday.",
  nl: "Inplannen op zaterdag of zondag kan niet - kies een werkdag.",
};
export const isWeekendDate = isWeekend;
/** Light diagonal stripes for Saturday/Sunday cells in a calendar: "nothing is planned here". */
export const WEEKEND_CELL_CLASS = "[background-image:repeating-linear-gradient(135deg,transparent,transparent_6px,rgba(148,163,184,0.18)_6px,rgba(148,163,184,0.18)_12px)]";
import { lineItemComplexityHours, lineItemOccurrences, lineItemPeopleCount, resolveLinePhase, resolvePhase, workstreamMonths } from "./calculations";
import { setLineOccurrences } from "./lineLinks";
import type { Assignee, EstimationState, LineActivityType, Locale, LocalizedString, ProjectPhase, StandardLineItem, StandardWorkstream } from "./types";

/** Parses a "YYYY-MM-DD" calendar date as UTC midnight, so date math never shifts a day with the viewer's local time zone. */
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** The reverse of parseISODate - always "YYYY-MM-DD", regardless of the viewer's time zone. */
export function toISODate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Today's date as a plain "YYYY-MM-DD" calendar date (UTC, so it's the same value everywhere). */
export function todayISODate(): string {
  return toISODate(new Date());
}

export function addDaysISO(iso: string, days: number): string {
  const date = parseISODate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return toISODate(date);
}

/** A locale-formatted date for display, always read as a calendar date (UTC) - see parseISODate. */
export function formatPlannedDate(iso: string, locale: "en" | "nl"): string {
  return parseISODate(iso).toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** A locale-formatted "Month Year" label (e.g. "January 2027") for grouping the Scheduled activities list by month - any day within the target month works, only its year/month are read. */
export function formatMonthLabel(iso: string, locale: "en" | "nl"): string {
  return parseISODate(iso).toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** The ISO-8601 week number (1-53, Monday-start weeks, week 1 = the week containing the year's first Thursday) for the Gantt chart's week-number ticks. */
export function isoWeekNumber(iso: string): number {
  const date = parseISODate(iso);
  const dayNum = (date.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  date.setUTCDate(date.getUTCDate() - dayNum + 3); // nearest Thursday
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const firstThursdayDayNum = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstThursdayDayNum + 3);
  return 1 + Math.round((date.getTime() - firstThursday.getTime()) / (7 * 24 * 60 * 60 * 1000));
}

/** The Monday on or before this date, as a plain "YYYY-MM-DD". */
export function mondayOnOrBeforeISO(iso: string): string {
  const date = parseISODate(iso);
  const dayNum = (date.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  date.setUTCDate(date.getUTCDate() - dayNum);
  return toISODate(date);
}

/** This line's planned date for one occurrence slot (0-indexed), or null if that occurrence isn't scheduled yet. */
export function occurrenceDate(item: Pick<StandardLineItem, "plannedDates">, index: number): string | null {
  return item.plannedDates?.[index] ?? null;
}

/** The month ("YYYY-MM") this occurrence is planned in without a date yet, or null. Ignored once the occurrence has a date - see occurrenceMonth for the effective month. */
export function occurrencePlannedMonth(item: Pick<StandardLineItem, "plannedMonths">, index: number): string | null {
  return item.plannedMonths?.[index] ?? null;
}

/** The month ("YYYY-MM") an occurrence falls in: its date's own month if it has a date, else the month it was planned in, else null. */
export function occurrenceMonth(item: Pick<StandardLineItem, "plannedDates" | "plannedMonths">, index: number): string | null {
  return occurrenceDate(item, index)?.slice(0, 7) ?? occurrencePlannedMonth(item, index);
}

/** True for a plain "YYYY-MM" month string - the only shape plannedMonths may hold. */
export function isMonthString(value: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** The first and last day of a "YYYY-MM" month, as plain "YYYY-MM-DD" dates - the bounds a date picker is limited to while an occurrence is only planned in that month. */
export function monthBounds(month: string): { first: string; last: string } {
  const [y, m] = month.split("-").map(Number);
  return { first: `${month}-01`, last: toISODate(new Date(Date.UTC(y, m, 0))) };
}

/** This occurrence's own topic, if it's been renamed independently of the line - otherwise the line's own topic. */
export function occurrenceTopic(item: Pick<StandardLineItem, "topic" | "occurrenceTopics">, index: number): LocalizedString {
  return item.occurrenceTopics?.[index] ?? item.topic;
}

/**
 * Renames one occurrence without touching the line's own topic or any other
 * occurrence's - so 3 occurrences of one line can read as 3 different
 * things (e.g. 3 workshops that turned out to cover 3 different teams)
 * instead of sharing one name. The first edit to an occurrence copies the
 * line's current topic as its starting point, so the untouched locale
 * isn't lost.
 */
export function setOccurrenceTopic(ws: StandardWorkstream, lineId: string, index: number, locale: Locale, text: string): StandardWorkstream {
  return {
    ...ws,
    items: ws.items.map((item) => {
      if (item.id !== lineId) return item;
      const overrides = [...(item.occurrenceTopics ?? [])];
      while (overrides.length <= index) overrides.push(null);
      const base = overrides[index] ?? item.topic;
      overrides[index] = { ...base, [locale]: text };
      return { ...item, occurrenceTopics: overrides };
    }),
  };
}

/** Who does this occurrence: its own list if it has one, else the line's default, else nobody yet. A line needing several people has several entries. */
export function occurrenceAssignees(item: Pick<StandardLineItem, "assignees" | "occurrenceAssignees">, index: number): Assignee[] {
  return item.occurrenceAssignees?.[index] ?? item.assignees ?? [];
}

/** Sets one occurrence's own people (null = follow the line's default again), without touching any other occurrence. */
export function setOccurrenceAssignees(ws: StandardWorkstream, lineId: string, index: number, list: Assignee[] | null): StandardWorkstream {
  return {
    ...ws,
    items: ws.items.map((item) => {
      if (item.id !== lineId) return item;
      const lists = [...(item.occurrenceAssignees ?? [])];
      while (lists.length <= index) lists.push(null);
      lists[index] = list;
      return { ...item, occurrenceAssignees: lists };
    }),
  };
}

/** Whether this occurrence's date is only a proposal of the automatic planner (see occurrenceTentative on StandardLineItem). */
export function isOccurrenceTentative(item: Pick<StandardLineItem, "plannedDates" | "occurrenceTentative">, index: number): boolean {
  return occurrenceDate(item, index) !== null && !!item.occurrenceTentative?.[index];
}

/** Makes one occurrence's date firm: a date someone set or confirmed is no longer a proposal. */
function withoutTentative(item: StandardLineItem, index: number): StandardLineItem {
  if (!item.occurrenceTentative?.[index]) return item;
  return { ...item, occurrenceTentative: item.occurrenceTentative.map((v, i) => (i === index ? null : v)) };
}

/** Confirms a proposed date as it is, without moving it. */
export function confirmOccurrence(ws: StandardWorkstream, lineId: string, index: number): StandardWorkstream {
  return { ...ws, items: ws.items.map((item) => (item.id === lineId ? withoutTentative(item, index) : item)) };
}

/** This occurrence's own end date, if one has been set - otherwise null (a single-day occurrence). */
export function occurrenceEndDate(item: Pick<StandardLineItem, "occurrenceEndDates">, index: number): string | null {
  return item.occurrenceEndDates?.[index] ?? null;
}

/**
 * The occurrence's actual span, normalized so `start` is never after `end` -
 * a plain date (no end date set, or an end date equal to the start) comes
 * back as a single-day span. Whichever of `date`/`endDate` is earlier is
 * `start`, so a reversed end-date pick never breaks a calendar or Gantt
 * render into counting backwards.
 */
/** Longest range expanded to single days (a mis-typed end date must not explode). */
const MAX_SPAN_DAYS = 90;

/** Every day an occurrence covers (a single day, or its start-end range). */
export function occurrenceDays(date: string, endDate: string | null): string[] {
  const span = occurrenceSpan(date, endDate);
  const days: string[] = [];
  for (let d = span.start, i = 0; i < MAX_SPAN_DAYS && d <= span.end; i++, d = addDaysISO(d, 1)) days.push(d);
  return days;
}

/**
 * The days an occurrence's hours are spread over: the weekdays (Mon-Fri) of its
 * range, or every day of it when the range has none (a Saturday session). A
 * one-day session is just its own day. Used by the Staffing tab and the
 * double-booking check, so both put the same hours on the same day.
 */
export function workDays(date: string, endDate: string | null): string[] {
  const days = occurrenceDays(date, endDate);
  // Weekends and Dutch public holidays carry no hours; a range with no working day at all keeps every day.
  const weekdays = days.filter(isWorkingDay);
  return weekdays.length > 0 ? weekdays : days;
}

/** A person with more than this many hours on one day is overbooked, and a longer block is split into parts of at most this many hours. A heuristic, not a roster: Team has no capacity field. */
export const HOURS_PER_DAY = 8;

/** The next Monday-Friday after `date` that is not a Dutch public holiday. */
export function nextWorkday(date: string): string {
  let d = addDaysISO(date, 1);
  for (let i = 0; i < 10 && !isWorkingDay(d); i++) d = addDaysISO(d, 1);
  return d;
}

/** One calendar block of an occurrence: up to HOURS_PER_DAY hours (per person) on one day. */
export interface OccurrencePart {
  date: string;
  hours: number;
  /** 0-based; part 0 sits on the occurrence's own date. */
  partIndex: number;
  partCount: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Hours one person spends on one occurrence of this line: (standard effort + complexity) x months on a retainer - the same slot as the Staffing tab. */
export function occurrenceSlotHours(item: StandardLineItem, ws: StandardWorkstream): number {
  return (item.standardEffort + lineItemComplexityHours(item, ws)) * workstreamMonths(ws);
}

/**
 * The calendar blocks of a dated occurrence without an end date: one block of
 * its hours (per person) on its day, or - when that is more than HOURS_PER_DAY
 * - parts of at most HOURS_PER_DAY hours, the first on the occurrence's own
 * date and each next one on the next working day unless it was moved to
 * another day (`occurrencePartDates`). Retainer lines are never split (their
 * hours are a monthly figure, not one block), and an occurrence with an end
 * date is a range instead (see chipDays). Undated = no blocks.
 */
export function occurrenceParts(item: StandardLineItem, ws: StandardWorkstream, index: number): OccurrencePart[] {
  const date = occurrenceDate(item, index);
  if (!date) return [];
  const hours = Math.max(0, occurrenceSlotHours(item, ws));
  const endDate = occurrenceEndDate(item, index);
  // A start-end range is a WINDOW (2026-12-22): its hours are spread evenly over the working days in it - never a
  // Saturday, Sunday or public holiday - as one part per day, each of which can be moved on its own like the parts of a split block.
  if (endDate && endDate !== date) {
    const days = workDays(date, endDate);
    const n = days.length;
    const each = round1(hours / n);
    const overrides = item.occurrencePartDates?.[index] ?? [];
    return days.map((day, k) => ({
      date: k === 0 ? day : (overrides[k - 1] ?? day),
      hours: k < n - 1 ? each : round1(Math.max(0, hours - each * (n - 1))),
      partIndex: k,
      partCount: n,
    }));
  }
  const splittable = workstreamMonths(ws) === 1;
  const count = splittable ? Math.max(1, Math.ceil(hours / HOURS_PER_DAY - 1e-9)) : 1;
  if (count === 1) return [{ date, hours: round1(hours), partIndex: 0, partCount: 1 }];
  const overrides = item.occurrencePartDates?.[index] ?? [];
  const parts: OccurrencePart[] = [];
  let previous = date;
  for (let k = 0; k < count; k++) {
    const d = k === 0 ? date : (overrides[k - 1] ?? nextWorkday(previous));
    parts.push({ date: d, hours: round1(k < count - 1 ? HOURS_PER_DAY : hours - HOURS_PER_DAY * (count - 1)), partIndex: k, partCount: count });
    previous = d;
  }
  return parts;
}

/** Hours (per person) on each day an occurrence occupies: its parts (a range's hours are one part per working day, see occurrenceParts). Basis of the overbooking checks. */
export function occurrenceDayHours(item: StandardLineItem, ws: StandardWorkstream, index: number): { day: string; hours: number }[] {
  const date = occurrenceDate(item, index);
  if (!date) return [];
  const parts = occurrenceParts(item, ws, index);
  // A retainer's monthly hours are not a day's work - they sit on the start day, like before.
  return parts.map((p) => ({ day: p.date, hours: p.hours }));
}

/** One chip on one calendar day. */
export interface ChipDay {
  day: string;
  hours: number;
  partIndex: number;
  partCount: number;
}

/** The days an occurrence is drawn on, for either calendar: one chip per part (a range is one part per working day - never a weekend). */
export function chipDays(o: { date: string | null; parts: OccurrencePart[] }): ChipDay[] {
  if (!o.date) return [];
  return o.parts.map((p) => ({ day: p.date, hours: p.hours, partIndex: p.partIndex, partCount: p.partCount }));
}

/**
 * Moves one CONTINUATION part (not the first) of a split occurrence to another
 * day; later parts that were not moved themselves follow it. Does nothing for
 * an occurrence that is not split. The first part is moved with
 * shiftOccurrence, which takes the whole block along.
 */
export function setOccurrencePartDate(ws: StandardWorkstream, lineId: string, index: number, partIndex: number, date: string): StandardWorkstream {
  if (isWeekend(date)) return ws;
  const item = ws.items.find((it) => it.id === lineId);
  if (!item || partIndex < 1) return ws;
  const parts = occurrenceParts(item, ws, index);
  if (partIndex >= parts.length) return ws;
  const isRange = !!occurrenceEndDate(item, index) && occurrenceEndDate(item, index) !== occurrenceDate(item, index);
  // Freeze the current dates of parts 2..n, change the one that moved, and let the unmoved ones after it keep following it.
  const dates: string[] = [];
  let previous = parts[0].date;
  for (let k = 1; k < parts.length; k++) {
    const explicit = item.occurrencePartDates?.[index]?.[k - 1];
    if (k === partIndex) dates.push(date);
    else if (!isRange && k > partIndex && !explicit) dates.push(nextWorkday(dates[k - 2] ?? previous));
    else dates.push(parts[k].date);
    previous = dates[k - 1];
  }
  return {
    ...ws,
    items: ws.items.map((it) => {
      if (it.id !== lineId) return it;
      const all = [...(it.occurrencePartDates ?? [])];
      while (all.length <= index) all.push(null);
      all[index] = dates;
      return { ...withoutTentative(it, index), occurrencePartDates: all };
    }),
  };
}

export function occurrenceSpan(date: string, endDate: string | null): { start: string; end: string } {
  if (!endDate || endDate === date) return { start: date, end: date };
  return endDate > date ? { start: date, end: endDate } : { start: endDate, end: date };
}

/**
 * First to last day an occurrence occupies: its own date/end date, widened to the days of its parts when
 * it is a block of more than 8 hours per person split over days (see occurrenceParts). A part dragged
 * away leaves a gap in between, but the span still runs from the first to the last day. Null = no date.
 * Used by the Gantt chart, the client-facing Planning overview and the Claude data block, so all three
 * end a 12 h block on its second day, like the calendars.
 */
export function occurrenceFootprint(item: StandardLineItem, ws: StandardWorkstream, index: number): { start: string; end: string } | null {
  const date = occurrenceDate(item, index);
  if (!date) return null;
  const span = occurrenceSpan(date, occurrenceEndDate(item, index));
  const days = [span.start, span.end, ...occurrenceParts(item, ws, index).map((p) => p.date)].sort();
  return { start: days[0], end: days[days.length - 1] };
}

/**
 * Sets one occurrence's end date, independent of its own start date and of
 * every other occurrence's end date. `date: null` clears it back to a
 * single-day occurrence.
 */
export function setOccurrenceEndDate(ws: StandardWorkstream, lineId: string, index: number, date: string | null): StandardWorkstream {
  if (date !== null && isWeekend(date)) return ws;
  return {
    ...ws,
    items: ws.items.map((item) => {
      if (item.id !== lineId) return item;
      const dates = [...(item.occurrenceEndDates ?? [])];
      while (dates.length <= index) dates.push(null);
      dates[index] = date;
      return { ...withoutTentative(item, index), occurrenceEndDates: dates };
    }),
  };
}

/**
 * Which of the parent line's occurrences this occurrence (a Preparation/
 * Setup/Wrap-up line) is linked to - an explicit override, or else this
 * occurrence's own index (pairing by matching position, the common case -
 * see occurrenceParentLinks on StandardLineItem). Meaningless unless the
 * item itself has `linkedTo` set.
 */
export function occurrenceParentLink(item: Pick<StandardLineItem, "occurrenceParentLinks">, index: number): number {
  return item.occurrenceParentLinks?.[index] ?? index;
}

/** Sets which of the parent's occurrences one occurrence of a linked line (Preparation/Setup/Wrap-up) belongs to. */
export function setOccurrenceParentLink(ws: StandardWorkstream, lineId: string, index: number, parentIndex: number): StandardWorkstream {
  return {
    ...ws,
    items: ws.items.map((item) => {
      if (item.id !== lineId) return item;
      const links = [...(item.occurrenceParentLinks ?? [])];
      while (links.length <= index) links.push(null);
      links[index] = parentIndex;
      return { ...item, occurrenceParentLinks: links };
    }),
  };
}

/**
 * Sets (or clears, with `month: null`) the month one occurrence is planned in
 * while it has no date yet. Does not touch the date itself - the month only
 * counts while the occurrence is unscheduled (see occurrenceMonth).
 */
export function setOccurrenceMonth(ws: StandardWorkstream, lineId: string, index: number, month: string | null): StandardWorkstream {
  if (month !== null && !isMonthString(month)) return ws;
  return {
    ...ws,
    items: ws.items.map((item) => {
      if (item.id !== lineId) return item;
      const months = [...(item.plannedMonths ?? [])];
      while (months.length <= index) months.push(null);
      months[index] = month;
      return { ...item, plannedMonths: months };
    }),
  };
}

/**
 * Sets (or clears, with `date: null`) one occurrence's planned (start) date
 * on a line within a workstream. Other occurrences' dates, and everything
 * else about the line, are left untouched. Clearing the date also clears
 * its end date, if it had one - an end date with no start date left over
 * doesn't mean anything. The planned month follows the date: a new date
 * replaces it (the date's own month wins from then on), and clearing the
 * date leaves the occurrence planned in the month the date was in, so
 * "unscheduling" a Tuesday in January puts it back at the bottom of January
 * rather than dropping all the way to "no idea when".
 */
export function setOccurrenceDate(
  ws: StandardWorkstream,
  lineId: string,
  index: number,
  date: string | null
): StandardWorkstream {
  if (date !== null && isWeekend(date)) return ws;
  return {
    ...ws,
    items: ws.items.map((original) => {
      if (original.id !== lineId) return original;
      const item = withoutTentative(original, index);
      const dates = [...(item.plannedDates ?? [])];
      while (dates.length <= index) dates.push(null);
      const previous = dates[index];
      dates[index] = date;
      const months = [...(item.plannedMonths ?? [])];
      while (months.length <= index) months.push(null);
      months[index] = date !== null ? null : previous ? previous.slice(0, 7) : months[index];
      // A new start date (or none) lets the continuation parts of a split block follow it again.
      const partDates = item.occurrencePartDates ? item.occurrencePartDates.map((p, i) => (i === index ? null : p)) : item.occurrencePartDates;
      if (date !== null) return { ...item, plannedDates: dates, plannedMonths: months, occurrencePartDates: partDates };
      const endDates = [...(item.occurrenceEndDates ?? [])];
      if (endDates.length > index) endDates[index] = null;
      return { ...item, plannedDates: dates, plannedMonths: months, occurrenceEndDates: endDates.length ? endDates : item.occurrenceEndDates, occurrencePartDates: partDates };
    }),
  };
}

/**
 * Puts a month-planned (still undated) occurrence on a specific day - what
 * dropping its chip on a calendar day does. Sets the start date (which also
 * replaces the planned month, see setOccurrenceDate) and clears any end date
 * left over from before: a stale end date from an earlier schedule would
 * otherwise turn the new day into a range nobody asked for.
 */
export function scheduleOccurrenceOn(ws: StandardWorkstream, lineId: string, index: number, date: string): StandardWorkstream {
  if (isWeekend(date)) return ws;
  return setOccurrenceEndDate(setOccurrenceDate(ws, lineId, index, date), lineId, index, null);
}

/**
 * Shifts one occurrence's start date (and its end date, if it has one) by
 * `deltaDays`, keeping the range's length. Used for dragging a scheduled
 * occurrence to a new day on the calendar - the delta is computed from
 * whichever day of the range was actually dragged (see the calendar's own
 * drag handling), not just the range's start, so dropping the 3rd day of a
 * 5-day block onto a new date moves the whole block so that day lands
 * exactly there, rather than always treating the drop target as the new
 * start. Editing the date directly in the sessions list is unaffected -
 * there, only the start itself changes (see setOccurrenceDate).
 */
export function shiftOccurrence(ws: StandardWorkstream, lineId: string, index: number, deltaDays: number): StandardWorkstream {
  if (deltaDays === 0) return ws;
  const item = ws.items.find((it) => it.id === lineId);
  if (!item) return ws;
  const oldStart = occurrenceDate(item, index);
  if (!oldStart) return ws;
  // Refuse a move that would put the start, the end or any placed part on a weekend (the data stays as it was).
  const moved = [oldStart, occurrenceEndDate(item, index), ...(item.occurrencePartDates?.[index] ?? [])].filter((d): d is string => !!d).map((d) => addDaysISO(d, deltaDays));
  if (moved.some(isWeekend)) return ws;
  let next = setOccurrenceDate(ws, lineId, index, addDaysISO(oldStart, deltaDays));
  const oldEnd = occurrenceEndDate(item, index);
  if (oldEnd) next = setOccurrenceEndDate(next, lineId, index, addDaysISO(oldEnd, deltaDays));
  // Moving a block moves its parts with it - including the ones that were placed on a day of their own.
  const parts = item.occurrencePartDates?.[index];
  if (parts && parts.length > 0) {
    next = {
      ...next,
      items: next.items.map((it) => {
        if (it.id !== lineId) return it;
        const all = [...(it.occurrencePartDates ?? [])];
        while (all.length <= index) all.push(null);
        all[index] = parts.map((d) => addDaysISO(d, deltaDays));
        return { ...it, occurrencePartDates: all };
      }),
    };
  }
  return next;
}

/** Identifies one occurrence slot, without the display fields - enough to look it up and change its date. */
export type OccurrenceRef = Pick<PlannedOccurrence, "wsKey" | "itemId" | "occurrenceIndex">;

/**
 * Adds one more occurrence to a line, as an unscheduled slot (no date yet) -
 * uses setLineOccurrences so a Session's own linked prep/setup/wrap-up
 * follow the new count too, same as changing the number directly on the
 * Workstream tab.
 */
export function addOccurrence(ws: StandardWorkstream, itemId: string): StandardWorkstream {
  const item = ws.items.find((it) => it.id === itemId);
  if (!item) return ws;
  return setLineOccurrences(ws, itemId, lineItemOccurrences(item) + 1);
}

/**
 * Removes one occurrence from a line - its own planned date, if it had one,
 * goes with it, and later occurrences shift down to fill the gap. Never
 * goes below 1 occurrence (removing the last one is a job for the line
 * itself, not this). Also uses setLineOccurrences, for the same reason as
 * addOccurrence.
 */
export function removeOccurrence(ws: StandardWorkstream, itemId: string, occurrenceIndex: number): StandardWorkstream {
  const item = ws.items.find((it) => it.id === itemId);
  if (!item) return ws;
  const count = lineItemOccurrences(item);
  if (count <= 1) return ws;
  const dates = [...(item.plannedDates ?? [])];
  dates.splice(occurrenceIndex, 1);
  const topics = [...(item.occurrenceTopics ?? [])];
  topics.splice(occurrenceIndex, 1);
  const endDates = [...(item.occurrenceEndDates ?? [])];
  endDates.splice(occurrenceIndex, 1);
  const months = [...(item.plannedMonths ?? [])];
  months.splice(occurrenceIndex, 1);
  const parentLinks = [...(item.occurrenceParentLinks ?? [])];
  parentLinks.splice(occurrenceIndex, 1);
  const assignees = [...(item.occurrenceAssignees ?? [])];
  assignees.splice(occurrenceIndex, 1);
  const partDates = [...(item.occurrencePartDates ?? [])];
  partDates.splice(occurrenceIndex, 1);
  const tentative = [...(item.occurrenceTentative ?? [])];
  tentative.splice(occurrenceIndex, 1);
  const withSlotRemoved: StandardWorkstream = {
    ...ws,
    items: ws.items.map((it) =>
      it.id === itemId
        ? {
            ...it,
            plannedDates: dates,
            plannedMonths: months,
            occurrenceTopics: topics,
            occurrenceEndDates: endDates,
            occurrenceParentLinks: parentLinks,
            occurrenceAssignees: assignees,
            occurrencePartDates: partDates,
            occurrenceTentative: tentative,
          }
        : it
    ),
  };
  return setLineOccurrences(withSlotRemoved, itemId, count - 1);
}

/** Everything removeOccurrence takes out of a slot, kept around client-side so the "Recently removed" list in the UI can put it back - see restoreOccurrence. Never persisted on its own; losing it (e.g. a page reload) just means that slot can no longer be restored. */
export interface RemovedOccurrenceData {
  date: string | null;
  endDate: string | null;
  /** The month the occurrence was planned in without a date, if any. */
  month: string | null;
  /** The occurrence's own topic override, if it had one (not the resolved topic - see occurrenceTopic) - null restores it back to following the line's own topic, same as before it was removed. */
  topicOverride: LocalizedString | null;
  /** The occurrence's own parent-link override, if it had one (not the resolved link - see occurrenceParentLink) - null restores it back to pairing by matching position, same as before it was removed. */
  parentLinkOverride: number | null;
  /** The occurrence's own role/person override, if it had one - null restores it back to following the line's default. */
  assigneesOverride: Assignee[] | null;
  /** The dates it had moved its continuation parts to, if any - null/missing restores them back to following on the next working days. */
  partDatesOverride?: string[] | null;
  /** Its "tentative" mark, if its date was still a proposal. */
  tentativeOverride?: { month: string | null } | null;
}

/**
 * The inverse of removeOccurrence: re-inserts a previously removed
 * occurrence at `atIndex` among this line's current occurrences, with its
 * own date/end date/topic override back the way they were, and bumps the
 * occurrence count back up (so a linked Session's prep/setup/wrap-up follow,
 * same as addOccurrence). `atIndex` is the slot it used to sit at - if other
 * occurrences of the same line were added or removed in the meantime, it
 * lands at that same position among whatever's there now, not necessarily
 * its exact former neighbor.
 */
export function restoreOccurrence(ws: StandardWorkstream, itemId: string, atIndex: number, removed: RemovedOccurrenceData): StandardWorkstream {
  const item = ws.items.find((it) => it.id === itemId);
  if (!item) return ws;
  const count = lineItemOccurrences(item);
  const insertAt = Math.min(atIndex, count);

  const dates = [...(item.plannedDates ?? [])];
  while (dates.length < count) dates.push(null);
  dates.splice(insertAt, 0, removed.date);

  const endDates = [...(item.occurrenceEndDates ?? [])];
  while (endDates.length < count) endDates.push(null);
  endDates.splice(insertAt, 0, removed.endDate);

  const months = [...(item.plannedMonths ?? [])];
  while (months.length < count) months.push(null);
  months.splice(insertAt, 0, removed.month);

  const topics = [...(item.occurrenceTopics ?? [])];
  while (topics.length < count) topics.push(null);
  topics.splice(insertAt, 0, removed.topicOverride);

  const parentLinks = [...(item.occurrenceParentLinks ?? [])];
  while (parentLinks.length < count) parentLinks.push(null);
  parentLinks.splice(insertAt, 0, removed.parentLinkOverride);

  const assignees = [...(item.occurrenceAssignees ?? [])];
  while (assignees.length < count) assignees.push(null);
  assignees.splice(insertAt, 0, removed.assigneesOverride);

  const partDates = [...(item.occurrencePartDates ?? [])];
  while (partDates.length < count) partDates.push(null);
  partDates.splice(insertAt, 0, removed.partDatesOverride ?? null);

  const tentative = [...(item.occurrenceTentative ?? [])];
  while (tentative.length < count) tentative.push(null);
  tentative.splice(insertAt, 0, removed.tentativeOverride ?? null);

  const withSlotRestored: StandardWorkstream = {
    ...ws,
    items: ws.items.map((it) =>
      it.id === itemId
        ? {
            ...it,
            plannedDates: dates,
            plannedMonths: months,
            occurrenceTopics: topics,
            occurrenceEndDates: endDates,
            occurrenceParentLinks: parentLinks,
            occurrenceAssignees: assignees,
            occurrencePartDates: partDates,
            occurrenceTentative: tentative,
          }
        : it
    ),
  };
  return setLineOccurrences(withSlotRestored, itemId, count + 1);
}

export interface PlannedOccurrence {
  wsKey: string;
  wsLabel: LocalizedString;
  itemId: string;
  topic: LocalizedString;
  activity: LineActivityType;
  /** 0-indexed. */
  occurrenceIndex: number;
  /** This line's total occurrence count (see lineItemOccurrences) - occurrenceIndex is always < this. */
  occurrenceCount: number;
  date: string | null;
  /** The effective month ("YYYY-MM"): the date's own month, else the month it's planned in without a date, else null (nothing known yet). */
  month: string | null;
  /** This occurrence's own end date, if set - use occurrenceSpan to turn this + `date` into a normalized start/end. */
  endDate: string | null;
  /** The date is a proposal of the automatic planner that nobody confirmed yet (see isOccurrenceTentative). */
  tentative: boolean;
  /** This line's own linkedTo (the parent Session/Interview's id), or null if this line isn't linked to one. */
  linkedTo: string | null;
  /** Which of the parent's occurrences this one is linked to (see occurrenceParentLink) - null unless linkedTo is set. */
  parentOccurrenceIndex: number | null;
  /** Who does this occurrence (resolved: its own list, else the line's default) - TeamRole/TeamMember ids; empty while nobody's picked. */
  assignees: Assignee[];
  /** How many Elixir people this line calls for (lineItemPeopleCount) - the assignee list can be shorter while it's still being filled in. */
  peopleCount: number;
  /** Hours one person spends on this occurrence (see occurrenceSlotHours). */
  slotHours: number;
  /** Its calendar blocks (empty while undated or with an end date - see occurrenceParts). */
  parts: OccurrencePart[];
  /** Hours per person on each day it occupies - what the overbooking checks add up. */
  dayHours: { day: string; hours: number }[];
}

/**
 * Every occurrence slot of every enabled line in every enabled standard
 * workstream - scheduled and unscheduled alike. A line with 3 occurrences
 * contributes 3 entries here, one per calendar slot (see the module
 * comment) - not one entry for the line as a whole.
 */
export function allOccurrences(data: EstimationState): PlannedOccurrence[] {
  const result: PlannedOccurrence[] = [];
  for (const ws of data.standardWorkstreams) {
    if (!ws.enabled) continue;
    for (const item of ws.items) {
      if (!item.enabled) continue;
      const count = lineItemOccurrences(item);
      for (let i = 0; i < count; i++) {
        result.push({
          wsKey: ws.key,
          wsLabel: ws.label,
          itemId: item.id,
          topic: occurrenceTopic(item, i),
          activity: item.activity,
          occurrenceIndex: i,
          occurrenceCount: count,
          date: occurrenceDate(item, i),
          month: occurrenceMonth(item, i),
          endDate: occurrenceEndDate(item, i),
          tentative: isOccurrenceTentative(item, i),
          linkedTo: item.linkedTo ?? null,
          parentOccurrenceIndex: item.linkedTo ? occurrenceParentLink(item, i) : null,
          assignees: occurrenceAssignees(item, i),
          peopleCount: lineItemPeopleCount(item),
          slotHours: round1(occurrenceSlotHours(item, ws)),
          parts: occurrenceParts(item, ws, i),
          dayHours: occurrenceDayHours(item, ws, i),
        });
      }
    }
  }
  return result;
}

/** One line's own scheduled block within a Gantt row - see LineGanttRow.blocks. */
export interface GanttBlock {
  itemId: string;
  /** -1 for a line shown on its own (no family) - there's no single occurrence the whole bar belongs to. */
  occurrenceIndex: number;
  activity: LineActivityType;
  start: string;
  end: string;
}

/**
 * One row in a workstream's expanded Gantt view - either a single activity
 * on its own, or one occurrence of a session-like line together with
 * whichever occurrences of its linked lines (Preparation, Setup or
 * Wrap-up - see `linkedTo` and occurrenceParentLink on StandardLineItem)
 * belong to that same occurrence, shown as separate blocks one after
 * another on the same row. A session repeated 3 times - each with its own
 * prep/wrap-up - gets 3 rows this way, not 1 row mixing all 3 together.
 * `topic` is that occurrence's own resolved topic (see occurrenceTopic), so
 * 3 differently-renamed occurrences still read as 3 different rows.
 */
export interface LineGanttRow {
  kind: "line";
  itemId: string;
  topic: LocalizedString;
  start: string;
  end: string;
  blocks: GanttBlock[];
}

/**
 * A root line repeated more than once (e.g. 3 Sales Interviews) - groups its
 * own occurrence rows (see LineGanttRow) under one collapsible header, so
 * 3 interviews (each with its own prep/wrap-up) read as 3 rows under one
 * "Sales Interview" group instead of mixed in flat among every other
 * line's occurrences. `topic` is the line's own (template) topic, not any
 * one occurrence's - the group as a whole doesn't belong to a single
 * occurrence's renamed topic. Only created when there's more than one
 * occurrence row to group; a line that happens just once is a plain
 * LineGanttRow instead, with nothing to expand into.
 */
export interface LineGroupGanttRow {
  kind: "group";
  itemId: string;
  topic: LocalizedString;
  start: string;
  end: string;
  occurrences: LineGanttRow[];
}

/** One child row under a workstream's Gantt bar - either a line's own occurrence row, or (when it recurs) a group of them. */
export type WorkstreamChildRow = LineGanttRow | LineGroupGanttRow;

/**
 * Where a block belongs within its row, regardless of its actual dates -
 * Preparation always reads first (the prep work), Wrap-up always reads
 * last, and everything else (the session/interview itself, a Setup line
 * used as a write-up, Risk Buffer, Consulting, etc.) sits in between, in
 * whichever order its own dates put it - those have no fixed position
 * relative to each other.
 */
function blockOrderPriority(activity: LineActivityType): -1 | 0 | 1 {
  if (activity === "Preparation") return -1;
  if (activity === "Wrap-up") return 1;
  return 0;
}

function itemSpan(item: StandardLineItem, ws: StandardWorkstream): { start: string; end: string } | null {
  const spans: { start: string; end: string }[] = [];
  const count = lineItemOccurrences(item);
  for (let i = 0; i < count; i++) {
    const span = occurrenceFootprint(item, ws, i);
    if (span) spans.push(span);
  }
  if (spans.length === 0) return null;
  const starts = spans.map((s) => s.start).sort();
  const ends = spans.map((s) => s.end).sort();
  return { start: starts[0], end: ends[ends.length - 1] };
}

/**
 * One child row per enabled "root" line (a line nothing else is linked to
 * it through) in a workstream that has at least one scheduled occurrence -
 * a root with a single occurrence is a plain LineGanttRow (its own block
 * plus the block of whichever occurrence of its linked lines is paired to
 * it - see occurrenceParentLink); a root repeated more than once instead
 * becomes a LineGroupGanttRow collapsing all of its occurrence rows under
 * one header. Feeds WorkstreamGanttRow.lines, so a workstream's bar can be
 * expanded into the activities (and, where they recur, activity groups)
 * underneath it.
 */
export function lineGanttRows(ws: StandardWorkstream): WorkstreamChildRow[] {
  const childrenByParent = new Map<string, StandardLineItem[]>();
  for (const item of ws.items) {
    if (!item.linkedTo) continue;
    const list = childrenByParent.get(item.linkedTo) ?? [];
    list.push(item);
    childrenByParent.set(item.linkedTo, list);
  }

  const result: WorkstreamChildRow[] = [];
  // Tracks every (itemId, occurrenceIndex) slot already placed on a row, so
  // the orphan pass only picks up what the root pass genuinely couldn't
  // place - a linked occurrence whose parent occurrence has no date of its
  // own still gets its chance there (it's just the only block on that
  // occurrence's row).
  const consumed = new Set<string>();
  const slotKey = (itemId: string, index: number) => `${itemId}:${index}`;

  /** Pushes one root's occurrence rows as a plain row (1 occurrence) or a group (more than 1) - skipped entirely if it has no scheduled occurrence at all. */
  function pushRootRows(rootId: string, rootTopic: LocalizedString, occRows: LineGanttRow[]) {
    if (occRows.length === 0) return;
    if (occRows.length === 1) {
      result.push(occRows[0]);
      return;
    }
    const starts = occRows.map((r) => r.start).sort();
    const ends = occRows.map((r) => r.end).sort();
    result.push({ kind: "group", itemId: rootId, topic: rootTopic, start: starts[0], end: ends[ends.length - 1], occurrences: occRows });
  }

  for (const root of ws.items) {
    if (!root.enabled || root.linkedTo) continue;
    const children = (childrenByParent.get(root.id) ?? []).filter((c) => c.enabled);
    const rootCount = lineItemOccurrences(root);
    const occRows: LineGanttRow[] = [];

    for (let ri = 0; ri < rootCount; ri++) {
      const blocks: GanttBlock[] = [];
      const rootSpan = occurrenceFootprint(root, ws, ri);
      if (rootSpan) {
        blocks.push({ itemId: root.id, occurrenceIndex: ri, activity: root.activity, ...rootSpan });
      }
      consumed.add(slotKey(root.id, ri));

      for (const child of children) {
        const childCount = lineItemOccurrences(child);
        for (let ci = 0; ci < childCount; ci++) {
          if (occurrenceParentLink(child, ci) !== ri) continue;
          consumed.add(slotKey(child.id, ci));
          const childSpan = occurrenceFootprint(child, ws, ci);
          if (!childSpan) continue;
          blocks.push({ itemId: child.id, occurrenceIndex: ci, activity: child.activity, ...childSpan });
        }
      }

      if (blocks.length === 0) continue;
      blocks.sort((a, b) => {
        const priorityDiff = blockOrderPriority(a.activity) - blockOrderPriority(b.activity);
        if (priorityDiff !== 0) return priorityDiff;
        return a.start < b.start ? -1 : a.start > b.start ? 1 : 0;
      });
      const starts = blocks.map((b) => b.start).sort();
      const ends = blocks.map((b) => b.end).sort();
      occRows.push({ kind: "line", itemId: slotKey(root.id, ri), topic: occurrenceTopic(root, ri), start: starts[0], end: ends[ends.length - 1], blocks });
    }

    pushRootRows(root.id, root.topic, occRows);
  }

  // Any occurrence never placed above - an orphaned child (its parent line is
  // missing/disabled, or its link points past the parent's own occurrence
  // count) - grouped under its own line the same way a root is, rather than
  // silently dropped.
  for (const item of ws.items) {
    if (!item.enabled) continue;
    const count = lineItemOccurrences(item);
    const occRows: LineGanttRow[] = [];
    for (let i = 0; i < count; i++) {
      if (consumed.has(slotKey(item.id, i))) continue;
      const span = occurrenceFootprint(item, ws, i);
      if (!span) continue;
      occRows.push({
        kind: "line",
        itemId: slotKey(item.id, i),
        topic: occurrenceTopic(item, i),
        start: span.start,
        end: span.end,
        blocks: [{ itemId: item.id, occurrenceIndex: i, activity: item.activity, ...span }],
      });
    }
    pushRootRows(item.id, item.topic, occRows);
  }

  return result.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

export interface WorkstreamGanttRow {
  key: string;
  label: LocalizedString;
  start: string;
  end: string;
  /** This workstream's own activities (and, where one recurs, activity groups) - see lineGanttRows. Expandable/collapsible in the UI. */
  lines: WorkstreamChildRow[];
}

/**
 * One row per enabled workstream that has at least one scheduled occurrence
 * (an unscheduled workstream gets no row - there's nothing to draw a bar
 * from). The bar spans that workstream's earliest to latest planned date;
 * moving a session's date moves the bar with it on the next render, since
 * this is recomputed from the same plannedDates, never stored on its own.
 */
export function workstreamGanttRows(data: EstimationState): WorkstreamGanttRow[] {
  const rows: WorkstreamGanttRow[] = [];
  for (const ws of data.standardWorkstreams) {
    if (!ws.enabled) continue;
    const lines = lineGanttRows(ws);
    if (lines.length === 0) continue;
    const starts = lines.map((l) => l.start).sort();
    const ends = lines.map((l) => l.end).sort();
    rows.push({ key: ws.key, label: ws.label, start: starts[0], end: ends[ends.length - 1], lines });
  }
  return rows.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

export interface PhaseGanttRange {
  phase: ProjectPhase;
  start: string;
  end: string;
}

/**
 * Each delivery phase's earliest-to-latest scheduled date, across every
 * enabled line assigned to it (the line's own phase override, or else its
 * workstream's - same resolution the Overview-by-phase page uses), for
 * drawing phase boundaries on the Gantt chart. A phase with nothing
 * scheduled yet is left out; lines with no phase ("n.v.t.") don't count
 * toward any phase.
 */
export function phaseGanttRanges(data: EstimationState): PhaseGanttRange[] {
  const byPhase = new Map<ProjectPhase, { start: string; end: string }>();
  for (const ws of data.standardWorkstreams) {
    if (!ws.enabled) continue;
    const wsPhase = resolvePhase(ws.phase);
    for (const item of ws.items) {
      if (!item.enabled) continue;
      const phase = resolveLinePhase(item.phase, wsPhase);
      if (phase == null) continue;
      const span = itemSpan(item, ws);
      if (!span) continue;
      const existing = byPhase.get(phase);
      if (!existing) byPhase.set(phase, { ...span });
      else {
        if (span.start < existing.start) existing.start = span.start;
        if (span.end > existing.end) existing.end = span.end;
      }
    }
  }
  return [...byPhase.entries()].map(([phase, range]) => ({ phase, ...range })).sort((a, b) => a.phase - b.phase);
}
