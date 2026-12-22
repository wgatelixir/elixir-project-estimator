// Occupancy (bezettingsgraad) per named person: the hours planned on them per day, week or month
// as a share of what a person can work - 8 hours per weekday (40 per week; a month = its weekdays x 8).
// Team has no availability field (part-timers, leave, public holidays), so 100% is a plain full week.
// Planning aid only: nothing here changes hours or price.

import { HOURS_PER_DAY, mondayOnOrBeforeISO, addDaysISO, parseISODate, toISODate } from "./planning";
import type { Assignee } from "./types";

export type OccupancyPeriod = "day" | "week" | "month";

/** One thing that occupies people on days: an occurrence of this or another estimation. */
export interface OccupancyItem {
  /** Shown in the tooltip, e.g. the client or "This proposal". */
  label: string;
  assignees: Pick<Assignee, "personId">[];
  /** Hours per person on each day it occupies. */
  dayHours: { day: string; hours: number }[];
}

export interface OccupancyColumn {
  key: string;
  /** Capacity in hours of one person in this period. */
  capacity: number;
  /** First day of the period (for labels). */
  start: string;
}

export interface OccupancyCell {
  hours: number;
  /** Where the hours come from, largest first. */
  sources: { label: string; hours: number }[];
}

const isWeekday = (iso: string) => {
  const wd = parseISODate(iso).getUTCDay();
  return wd !== 0 && wd !== 6;
};

export function periodKey(day: string, period: OccupancyPeriod): string {
  return period === "day" ? day : period === "week" ? mondayOnOrBeforeISO(day) : day.slice(0, 7);
}

const monthDays = (year: number, month: number) => {
  const days: string[] = [];
  for (let d = new Date(Date.UTC(year, month, 1)); d.getUTCMonth() === month; d.setUTCDate(d.getUTCDate() + 1)) days.push(toISODate(d));
  return days;
};

/**
 * The columns to show: day = every day of the month; week = the weeks (Monday start) that touch the month;
 * month = six months from this one.
 */
export function occupancyColumns(period: OccupancyPeriod, year: number, month: number): OccupancyColumn[] {
  if (period === "day") return monthDays(year, month).map((d) => ({ key: d, start: d, capacity: isWeekday(d) ? HOURS_PER_DAY : 0 }));
  if (period === "week") {
    const days = monthDays(year, month);
    const columns: OccupancyColumn[] = [];
    for (let w = mondayOnOrBeforeISO(days[0]); w <= days[days.length - 1]; w = addDaysISO(w, 7)) {
      columns.push({ key: w, start: w, capacity: HOURS_PER_DAY * 5 });
    }
    return columns;
  }
  const columns: OccupancyColumn[] = [];
  for (let i = 0; i < 6; i++) {
    const d = new Date(Date.UTC(year, month + i, 1));
    const days = monthDays(d.getUTCFullYear(), d.getUTCMonth());
    columns.push({ key: toISODate(d).slice(0, 7), start: toISODate(d), capacity: days.filter(isWeekday).length * HOURS_PER_DAY });
  }
  return columns;
}

/** Hours per person and column. Only named people are counted - a role alone cannot be attributed to a person. */
export function computeOccupancy(items: OccupancyItem[], period: OccupancyPeriod, columns: OccupancyColumn[]): Map<string, Map<string, OccupancyCell>> {
  const wanted = new Set(columns.map((c) => c.key));
  const result = new Map<string, Map<string, OccupancyCell>>();
  for (const item of items) {
    const people = [...new Set(item.assignees.map((a) => a.personId).filter((p): p is string => !!p))];
    if (people.length === 0) continue;
    for (const { day, hours } of item.dayHours) {
      const key = periodKey(day, period);
      if (!wanted.has(key) || hours <= 0) continue;
      for (const personId of people) {
        const row = result.get(personId) ?? new Map<string, OccupancyCell>();
        const cell = row.get(key) ?? { hours: 0, sources: [] };
        cell.hours += hours;
        const source = cell.sources.find((s) => s.label === item.label);
        if (source) source.hours += hours;
        else cell.sources.push({ label: item.label, hours });
        row.set(key, cell);
        result.set(personId, row);
      }
    }
  }
  for (const row of result.values()) for (const cell of row.values()) cell.sources.sort((a, b) => b.hours - a.hours);
  return result;
}

/** Share of capacity, 0..n; null when the period has no capacity (a weekend day). */
export function occupancyPct(hours: number, capacity: number): number | null {
  return capacity > 0 ? hours / capacity : null;
}
