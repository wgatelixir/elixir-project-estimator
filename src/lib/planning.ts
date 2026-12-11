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

export interface TimeRange {
  start: string;
  end: string;
}

/** Only Setup/Interview Setup lines get a time-of-day range in the UI - see occurrenceTimeRanges on StandardLineItem. */
export function isSetupActivity(activity: LineActivityType): boolean {
  return activity === "Setup" || activity === "Interview Setup";
}

/** This occurrence's own time-of-day range, if one has been set - otherwise null. */
export function occurrenceTimeRange(item: Pick<StandardLineItem, "occurrenceTimeRanges">, index: number): TimeRange | null {
  return item.occurrenceTimeRanges?.[index] ?? null;
}

/**
 * Sets one occurrence's time range, independent of its own date and of every
 * other occurrence's range. Passing both `start` and `end` empty clears it
 * back to null (no time range set).
 */
export function setOccurrenceTimeRange(ws: StandardWorkstream, lineId: string, index: number, start: string, end: string): StandardWorkstream {
  const range: TimeRange | null = start || end ? { start, end } : null;
  return {
    ...ws,
    items: ws.items.map((item) => {
      if (item.id !== lineId) return item;
      const ranges = [...(item.occurrenceTimeRanges ?? [])];
      while (ranges.length <= index) ranges.push(null);
      ranges[index] = range;
      return { ...item, occurrenceTimeRanges: ranges };
    }),
  };
}

/**
 * Sets (or clears, with `date: null`) one occurrence's planned date on a
 * line within a workstream. Other occurrences' dates, and everything else
 * about the line, are left untouched.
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
      return { ...item, plannedDates: dates };
    }),
  };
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
  const timeRanges = [...(item.occurrenceTimeRanges ?? [])];
  timeRanges.splice(occurrenceIndex, 1);
  const withSlotRemoved: StandardWorkstream = {
    ...ws,
    items: ws.items.map((it) =>
      it.id === itemId ? { ...it, plannedDates: dates, occurrenceTopics: topics, occurrenceTimeRanges: timeRanges } : it
    ),
  };
  return setLineOccurrences(withSlotRemoved, itemId, count - 1);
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
  /** Only ever set for Setup/Interview Setup activities - see isSetupActivity. */
  timeRange: TimeRange | null;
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
          timeRange: occurrenceTimeRange(item, i),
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
  /** Each scheduled occurrence's own time range, dated - only ever non-empty for Setup/Interview Setup lines. */
  timeRanges: (TimeRange & { date: string })[];
}

/**
 * One row per enabled line in a workstream that has at least one scheduled
 * occurrence, spanning that line's own earliest to latest planned date (its
 * other occurrences, if any, can each be on their own day - this is the
 * line as a whole). Feeds WorkstreamGanttRow.lines, so a workstream's bar
 * can be expanded into the activities underneath it.
 */
export function lineGanttRows(ws: StandardWorkstream): LineGanttRow[] {
  const rows: LineGanttRow[] = [];
  for (const item of ws.items) {
    if (!item.enabled) continue;
    const scheduled: (TimeRange & { date: string })[] = [];
    const count = lineItemOccurrences(item);
    for (let i = 0; i < count; i++) {
      const date = occurrenceDate(item, i);
      if (!date) continue;
      const range = occurrenceTimeRange(item, i);
      scheduled.push({ date, start: range?.start ?? "", end: range?.end ?? "" });
    }
    if (scheduled.length === 0) continue;
    const sorted = [...scheduled].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    rows.push({
      itemId: item.id,
      topic: item.topic,
      activity: item.activity,
      start: sorted[0].date,
      end: sorted[sorted.length - 1].date,
      timeRanges: sorted.filter((s) => s.start && s.end),
    });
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
