// Planning: scheduling individual session occurrences on calendar dates, and
// deriving a per-workstream Gantt range from whatever's been scheduled.
// Entirely a planning aid - nothing here touches hours, price or any total.
// A planned date is always a plain "YYYY-MM-DD" calendar date, never a
// timestamp, so it can't shift a day depending on the viewer's time zone.

import { lineItemOccurrences } from "./calculations";
import { setLineOccurrences } from "./lineLinks";
import type { EstimationState, LineActivityType, Locale, LocalizedString, StandardLineItem, StandardWorkstream } from "./types";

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

/** Steps a calendar date by whole months, clamping the day if the target month is shorter (e.g. Jan 31 + 1 month = Feb 28/29, not Mar 3). */
export function addMonthsISO(iso: string, months: number): string {
  const date = parseISODate(iso);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDayOfTargetMonth = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDayOfTargetMonth));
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

/** This line's planned date for one occurrence slot (0-indexed), or null if that occurrence isn't scheduled yet. */
export function occurrenceDate(item: Pick<StandardLineItem, "plannedDates">, index: number): string | null {
  return item.plannedDates?.[index] ?? null;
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

/** Only Setup/Interview Setup lines get an end date (a date range) in the UI - see occurrenceEndDates on StandardLineItem. */
export function isSetupActivity(activity: LineActivityType): boolean {
  return activity === "Setup" || activity === "Interview Setup";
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
export function occurrenceSpan(date: string, endDate: string | null): { start: string; end: string } {
  if (!endDate || endDate === date) return { start: date, end: date };
  return endDate > date ? { start: date, end: endDate } : { start: endDate, end: date };
}

/**
 * Sets one occurrence's end date, independent of its own start date and of
 * every other occurrence's end date. `date: null` clears it back to a
 * single-day occurrence.
 */
export function setOccurrenceEndDate(ws: StandardWorkstream, lineId: string, index: number, date: string | null): StandardWorkstream {
  return {
    ...ws,
    items: ws.items.map((item) => {
      if (item.id !== lineId) return item;
      const dates = [...(item.occurrenceEndDates ?? [])];
      while (dates.length <= index) dates.push(null);
      dates[index] = date;
      return { ...item, occurrenceEndDates: dates };
    }),
  };
}

/**
 * Sets (or clears, with `date: null`) one occurrence's planned (start) date
 * on a line within a workstream. Other occurrences' dates, and everything
 * else about the line, are left untouched. Clearing the date also clears
 * its end date, if it had one - an end date with no start date left over
 * doesn't mean anything.
 */
export function setOccurrenceDate(
  ws: StandardWorkstream,
  lineId: string,
  index: number,
  date: string | null
): StandardWorkstream {
  return {
    ...ws,
    items: ws.items.map((item) => {
      if (item.id !== lineId) return item;
      const dates = [...(item.plannedDates ?? [])];
      while (dates.length <= index) dates.push(null);
      dates[index] = date;
      if (date !== null) return { ...item, plannedDates: dates };
      const endDates = [...(item.occurrenceEndDates ?? [])];
      if (endDates.length > index) endDates[index] = null;
      return { ...item, plannedDates: dates, occurrenceEndDates: endDates.length ? endDates : item.occurrenceEndDates };
    }),
  };
}

/**
 * Moves one occurrence's start date to `newStart`, shifting its end date (if
 * it had one) by the same number of days so the range's length is
 * preserved - used for dragging a scheduled occurrence to a new day on the
 * calendar, as opposed to directly editing its date in the sessions list,
 * where only the start date itself should change.
 */
export function rescheduleOccurrence(ws: StandardWorkstream, lineId: string, index: number, newStart: string): StandardWorkstream {
  const item = ws.items.find((it) => it.id === lineId);
  if (!item) return ws;
  const oldStart = occurrenceDate(item, index);
  const oldEnd = occurrenceEndDate(item, index);
  let next = setOccurrenceDate(ws, lineId, index, newStart);
  if (oldStart && oldEnd && oldEnd !== oldStart) {
    const days = Math.round((parseISODate(oldEnd).getTime() - parseISODate(oldStart).getTime()) / (24 * 60 * 60 * 1000));
    if (days !== 0) next = setOccurrenceEndDate(next, lineId, index, addDaysISO(newStart, days));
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
  const withSlotRemoved: StandardWorkstream = {
    ...ws,
    items: ws.items.map((it) =>
      it.id === itemId ? { ...it, plannedDates: dates, occurrenceTopics: topics, occurrenceEndDates: endDates } : it
    ),
  };
  return setLineOccurrences(withSlotRemoved, itemId, count - 1);
}

/** Everything removeOccurrence takes out of a slot, kept around client-side so the "Recently removed" list in the UI can put it back - see restoreOccurrence. Never persisted on its own; losing it (e.g. a page reload) just means that slot can no longer be restored. */
export interface RemovedOccurrenceData {
  date: string | null;
  endDate: string | null;
  /** The occurrence's own topic override, if it had one (not the resolved topic - see occurrenceTopic) - null restores it back to following the line's own topic, same as before it was removed. */
  topicOverride: LocalizedString | null;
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

  const topics = [...(item.occurrenceTopics ?? [])];
  while (topics.length < count) topics.push(null);
  topics.splice(insertAt, 0, removed.topicOverride);

  const withSlotRestored: StandardWorkstream = {
    ...ws,
    items: ws.items.map((it) =>
      it.id === itemId ? { ...it, plannedDates: dates, occurrenceTopics: topics, occurrenceEndDates: endDates } : it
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
  /** Only ever set for Setup/Interview Setup activities - see isSetupActivity. Use occurrenceSpan to turn this + `date` into a normalized start/end. */
  endDate: string | null;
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
          endDate: occurrenceEndDate(item, i),
        });
      }
    }
  }
  return result;
}

/** One activity's own bar within a workstream's Gantt row - see WorkstreamGanttRow.lines. */
export interface LineGanttRow {
  itemId: string;
  topic: LocalizedString;
  activity: LineActivityType;
  start: string;
  end: string;
}

/**
 * One row per enabled line in a workstream that has at least one scheduled
 * occurrence, spanning that line's own earliest to latest planned date (its
 * other occurrences, if any, can each be on their own day, and a Setup/
 * Interview Setup occurrence can itself span several days - see
 * occurrenceSpan - this is the line as a whole). Feeds
 * WorkstreamGanttRow.lines, so a workstream's bar can be expanded into the
 * activities underneath it.
 */
export function lineGanttRows(ws: StandardWorkstream): LineGanttRow[] {
  const rows: LineGanttRow[] = [];
  for (const item of ws.items) {
    if (!item.enabled) continue;
    const spans: { start: string; end: string }[] = [];
    const count = lineItemOccurrences(item);
    for (let i = 0; i < count; i++) {
      const date = occurrenceDate(item, i);
      if (!date) continue;
      spans.push(occurrenceSpan(date, occurrenceEndDate(item, i)));
    }
    if (spans.length === 0) continue;
    const starts = spans.map((s) => s.start).sort();
    const ends = spans.map((s) => s.end).sort();
    rows.push({ itemId: item.id, topic: item.topic, activity: item.activity, start: starts[0], end: ends[ends.length - 1] });
  }
  return rows.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

export interface WorkstreamGanttRow {
  key: string;
  label: LocalizedString;
  start: string;
  end: string;
  /** This workstream's own activities, each with its own bar - see lineGanttRows. Expandable/collapsible in the UI. */
  lines: LineGanttRow[];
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
