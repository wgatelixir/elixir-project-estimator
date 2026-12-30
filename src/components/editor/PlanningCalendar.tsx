"use client";

import { useState, type DragEvent } from "react";
import type { Locale, TeamState } from "@/lib/types";
import { personName, roleName } from "@/lib/teamUtils";
import { t, UI_STRINGS } from "@/lib/i18n";
import { ACTIVITY_STYLES, CUSTOM_ACTIVITY_LEGEND, classifyActivity, type ActivityBand } from "@/lib/style";
import {
  WEEKEND_CELL_CLASS,
  chipDays,
  formatPlannedDate,
  isWeekendDate,
  occurrenceSpan,
  parseISODate,
  toISODate,
  todayISODate,
  type OccurrenceRef,
  type PlannedOccurrence,
} from "@/lib/planning";
import type { DayOverload, OtherOccurrence, PlanningConflict } from "@/lib/otherPlanning";
import { DAY_OFF_TEXT, companyDayOn, peopleOffOn } from "@/lib/availability";
import { publicHolidayOn } from "@/lib/holidays";
import { OFF_CELL_CLASS, OffPills, vacationCellClass, type VacationPlanner } from "@/components/VacationPlanner";
import { SchoolHolidayTag, type SchoolHolidayView } from "@/components/SchoolHolidays";
import { OPPORTUNITY_PHASE_STYLES } from "@/lib/style";
import { TriangleAlert, ChevronLeft, ChevronRight, X, iconProps } from "@/components/ui/icons";

interface DayCell {
  date: string;
  inMonth: boolean;
  isToday: boolean;
}

/** A Sunday-start 6x7 grid covering `month` (0-indexed) plus the lead/trail days needed to fill whole weeks. */
export function buildMonthGrid(year: number, month: number): DayCell[] {
  const firstOfMonth = new Date(Date.UTC(year, month, 1));
  const firstWeekday = firstOfMonth.getUTCDay(); // getUTCDay() is already Sun=0..Sat=6
  const gridStart = new Date(firstOfMonth);
  gridStart.setUTCDate(gridStart.getUTCDate() - firstWeekday);
  const today = todayISODate();

  const cells: DayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setUTCDate(gridStart.getUTCDate() + i);
    const iso = toISODate(d);
    cells.push({ date: iso, inMonth: d.getUTCMonth() === month, isToday: iso === today });
  }
  return cells;
}

const DRAG_MIME = "application/x-planning-occurrence";

/** The hours number on a block's bottom right: "6" per person, or "2×6" when the line needs two people. */
export function hoursNumber(hours: number, people: number): string {
  const h = String(Math.round(hours * 10) / 10);
  return people > 1 ? `${people}×${h}` : h;
}

/**
 * What the number on a block means, for its tooltip: "2×8" = 2 people × 8 h each = 16 h in total, and - for a
 * block over 8 h - which part of the activity's hours it is. Planning aid only: hours and price are the estimation's.
 */
export function hoursExplanation(hours: number, people: number, slotHours: number, partIndex: number, partCount: number, locale: Locale): string {
  const r = (n: number) => Math.round(n * 10) / 10;
  const nl = locale === "nl";
  const lines: string[] = [];
  if (people > 1) {
    lines.push(
      nl
        ? `${people}×${r(hours)} = ${people} personen × ${r(hours)} uur per persoon = ${r(people * hours)} uur in totaal voor dit blok.`
        : `${people}×${r(hours)} = ${people} people × ${r(hours)} h each = ${r(people * hours)} h in total for this block.`
    );
  } else {
    lines.push(nl ? `${r(hours)} uur voor één persoon.` : `${r(hours)} h for one person.`);
  }
  if (partCount > 1) {
    lines.push(
      nl
        ? `Deze activiteit is ${r(slotHours)} uur per persoon, verdeeld over ${partCount} dagen (nooit in het weekend): dit is dag ${partIndex + 1} van ${partCount}. Elke dag kun je los verslepen.`
        : `This activity is ${r(slotHours)} h per person, spread over ${partCount} days (never on a weekend): this is day ${partIndex + 1} of ${partCount}. Each day can be dragged on its own.`
    );
  }
  lines.push(nl ? "Uren per persoon = standaardinspanning + complexiteit." : "Hours per person = standard effort + complexity.");
  return lines.join(" ");
}

/** "6h" per person, or "2×6h" when the line needs two people. */
export function hoursLabel(hours: number, people: number): string {
  const h = `${Math.round(hours * 10) / 10}h`;
  return people > 1 ? `${people}×${h}` : h;
}

/** One occurrence's chip on one day of the month grid - carries its own normalized range (so a multi-day Setup block renders identically on every day it covers) and which specific day this instance sits on, for dragging. */
interface CalendarChip extends PlannedOccurrence {
  rangeStart: string;
  rangeEnd: string;
  /** Hours (per person) shown on this chip, and which part of a block that is longer than a day it is (0-based; partCount 1 = not split). */
  chipHours: number;
  partIndex: number;
  partCount: number;
  /** The day this chip instance is rendered on - the anchor for a drag, since it can differ from the occurrence's own start date (`date`) for a multi-day range. */
  cellDate: string;
}

/** A drag-and-drop payload: which occurrence, and which day of it was actually grabbed (not necessarily the occurrence's own start - see CalendarChip.cellDate) - so the drop handler can shift the whole range by the same offset instead of always treating the drop target as the new start. */
interface DragPayload {
  ref: OccurrenceRef;
  /** Which part of a split block was grabbed; 0 (or missing) = the first part / the block itself, which moves the whole block. */
  partIndex?: number;
  /** null when the dragged chip comes from the "planned in this month, no date yet" strip - dropping it on a day then schedules it there instead of shifting it. */
  fromDate: string | null;
}

/**
 * A month-grid calendar showing every scheduled occurrence as a small chip
 * on its day, color-coded by activity type. Drag a chip onto another day to
 * reschedule it there; a chip's "x" unschedules it back to the Unscheduled
 * sessions list instead.
 */
export function PlanningCalendar({
  year,
  month,
  occurrences,
  onPrevMonth,
  onNextMonth,
  onUnschedule,
  onReschedule,
  onSchedule,
  onMovePart,
  others = [],
  conflicts = [],
  overloads = [],
  vacation,
  schoolHolidays,
  team,
  locale,
}: {
  year: number;
  month: number;
  occurrences: PlannedOccurrence[];
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onUnschedule: (occurrence: OccurrenceRef) => void;
  onReschedule: (occurrence: OccurrenceRef, deltaDays: number) => void;
  /** An occurrence that so far only had a month is dropped on a specific day. */
  onSchedule: (occurrence: OccurrenceRef, date: string) => void;
  /** A continuation part (2nd, 3rd... day of a block over 8 hours) is dropped on another day: only that part moves. */
  onMovePart?: (occurrence: OccurrenceRef, partIndex: number, date: string) => void;
  /** Occurrences of the other estimations, drawn read-only under this one's own (empty = overlay off). */
  others?: OtherOccurrence[];
  /** Same person named here and in another estimation on the same day (see findConflicts). */
  conflicts?: PlanningConflict[];
  /** Days a person is planned for more than 8 hours (see findOverloads) - marked on the day itself. */
  overloads?: DayOverload[];
  /** Vacation planning on this calendar (see useVacationPlanner): while on, a click on a day marks the first/last vacation day. */
  vacation?: VacationPlanner;
  /** Dutch school holidays of the chosen region, shown as a label in the day cell (information only). */
  schoolHolidays?: SchoolHolidayView;
  team: TeamState;
  locale: Locale;
}) {
  const s = UI_STRINGS.planningPage;
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  // Empty set = no filter applied (show everything) - each pill toggles its own
  // band independently, so any combination of types can be shown together.
  const [activityFilter, setActivityFilter] = useState<Set<ActivityBand>>(new Set());
  const cells = buildMonthGrid(year, month);
  const weekdays = t(s.weekdaysShort, locale).split(",");

  function matchesFilter(activity: PlannedOccurrence["activity"]) {
    return activityFilter.size === 0 || activityFilter.has(classifyActivity(activity));
  }

  function toggleBand(band: ActivityBand) {
    setActivityFilter((prev) => {
      const next = new Set(prev);
      if (next.has(band)) next.delete(band);
      else next.add(band);
      return next;
    });
  }

  // Only offer bands that actually occur somewhere in this workstream's scheduled
  // sessions, in the legend's own order, so the filter bar never shows a type with
  // nothing to filter.
  const presentBands = new Set(occurrences.filter((o) => o.date).map((o) => classifyActivity(o.activity)));
  const availableBands = CUSTOM_ACTIVITY_LEGEND.filter((band) => presentBands.has(band));

  // A Setup/Preparation occurrence with an end date set shows up on every day of its range (a
  // "Monday through Friday" block reads as a block, not a chip on the Monday); one without an end date
  // that needs more than 8 hours per person is split in parts of at most 8 hours, one chip per day
  // (see chipDays / occurrenceParts).
  const byDate = new Map<string, CalendarChip[]>();
  for (const occ of occurrences) {
    if (!occ.date) continue;
    if (!matchesFilter(occ.activity)) continue;
    const range = occurrenceSpan(occ.date, occ.endDate);
    for (const c of chipDays(occ)) {
      const list = byDate.get(c.day) ?? [];
      list.push({ ...occ, rangeStart: range.start, rangeEnd: range.end, cellDate: c.day, chipHours: c.hours, partIndex: c.partIndex, partCount: c.partCount });
      byDate.set(c.day, list);
    }
  }

  // Other estimations: the same day-by-day expansion, read-only.
  const otherByDate = new Map<string, { o: OtherOccurrence; c: ReturnType<typeof chipDays>[number] }[]>();
  const otherMonthOnly: OtherOccurrence[] = [];
  for (const occ of others) {
    if (!matchesFilter(occ.activity)) continue;
    if (!occ.date) {
      if (occ.month === `${year}-${String(month + 1).padStart(2, "0")}`) otherMonthOnly.push(occ);
      continue;
    }
    for (const c of chipDays(occ)) {
      const list = otherByDate.get(c.day) ?? [];
      list.push({ o: occ, c });
      otherByDate.set(c.day, list);
    }
  }
  const overloadsByDay = new Map<string, DayOverload[]>();
  for (const o of overloads) overloadsByDay.set(o.day, [...(overloadsByDay.get(o.day) ?? []), o]);
  const overloadTitle = (o: DayOverload) =>
    `${personName(team, o.personId) ?? "?"}: ${o.totalHours} ${locale === "nl" ? "u" : "h"} (${o.parts
      .map((p) => `${p.client ?? t(s.overloadThisProposal, locale)} ${p.hours}`)
      .join(" + ")})`;
  const conflictedOwn = new Set(conflicts.map((c) => `${c.own.itemId}|${c.own.occurrenceIndex}|${c.day}`));
  const conflictedOthers = new Set(conflicts.map((c) => c.other));
  const MAX_OTHERS_PER_DAY = 3;
  const peopleNames = (o: OtherOccurrence) =>
    o.assignees.map((a) => personName(team, a.personId) ?? roleName(team, a.roleId)).filter((n): n is string => !!n);
  const otherTitle = (o: OtherOccurrence) =>
    [
      o.clientName + (o.projectName ? ` - ${o.projectName}` : ""),
      t(OPPORTUNITY_PHASE_STYLES[o.opportunityPhase].label, locale),
      t(o.wsLabel, locale),
      o.topic[locale],
      o.date ? (o.endDate && o.endDate !== o.date ? `${formatPlannedDate(o.date, locale)} – ${formatPlannedDate(o.endDate, locale)}` : formatPlannedDate(o.date, locale)) : o.month,
      o.tentative ? t(UI_STRINGS.autoPlan.tentativeTag, locale) : null,
      peopleNames(o).join(", "),
    ]
      .filter(Boolean)
      .join(" · ");
  function otherChip(o: OtherOccurrence, key: string, c?: ReturnType<typeof chipDays>[number]) {
    const style = ACTIVITY_STYLES[classifyActivity(o.activity)];
    const clash = conflictedOthers.has(o);
    const who = peopleNames(o);
    return (
      <a
        key={key}
        href={`/estimations/${o.estimationId}`}
        target="_blank"
        rel="noreferrer"
        title={`${otherTitle(o)} - ${t(s.openProposalTitle, locale)}\n${hoursExplanation(c?.hours ?? o.slotHours, o.peopleCount, o.slotHours, c?.partIndex ?? 0, c?.partCount ?? 1, locale)}`}
        className={`flex items-start gap-1 rounded border border-dashed px-1 py-0.5 text-[10px] leading-snug hover:bg-slate-100 ${
          clash ? "border-amber-500 bg-amber-50 text-amber-900" : "border-slate-300 bg-slate-50 text-slate-600"
        }`}
      >
        <span className={`mt-[3px] h-1.5 w-1.5 flex-shrink-0 rounded-full ${OPPORTUNITY_PHASE_STYLES[o.opportunityPhase].dot}`} />
        <span className="min-w-0 flex-1 whitespace-normal break-words">
          <span className="font-semibold">{o.clientName}</span>
          <span className="block">
            {t(style.label, locale)}
            {c && c.partCount > 1 ? ` · ${c.partIndex + 1}/${c.partCount}` : ""} · {o.topic[locale]}
          </span>
          {who.length > 0 && <span className="block opacity-70">{who.join(", ")}</span>}
          <span
            className="block text-right text-[11px] font-bold tabular-nums leading-none"
            title={hoursExplanation(c?.hours ?? o.slotHours, o.peopleCount, o.slotHours, c?.partIndex ?? 0, c?.partCount ?? 1, locale)}
            data-testid="chip-hours"
          >
            {hoursNumber(c?.hours ?? o.slotHours, o.peopleCount)}
          </span>
        </span>
      </a>
    );
  }

  const monthLabel = new Date(Date.UTC(year, month, 1)).toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;
  // Occurrences planned in this month without a date yet: shown as a strip under the grid, and dragged onto a day to give them one.
  const monthOnly = occurrences.filter((occ) => !occ.date && occ.month === monthPrefix && matchesFilter(occ.activity));
  const hasAnyThisMonth =
    monthOnly.length > 0 ||
    otherMonthOnly.length > 0 ||
    [...byDate.keys(), ...otherByDate.keys()].some((date) => date.startsWith(monthPrefix));

  function handleDrop(e: DragEvent<HTMLDivElement>, date: string) {
    e.preventDefault();
    setDragOverDate(null);
    const raw = e.dataTransfer.getData(DRAG_MIME);
    if (!raw) return;
    const { ref, fromDate, partIndex } = JSON.parse(raw) as DragPayload;
    if (fromDate === null) {
      onSchedule(ref, date);
      return;
    }
    if (partIndex && partIndex > 0 && onMovePart) {
      onMovePart(ref, partIndex, date);
      return;
    }
    const deltaDays = Math.round((parseISODate(date).getTime() - parseISODate(fromDate).getTime()) / (24 * 60 * 60 * 1000));
    onReschedule(ref, deltaDays);
  }

  return (
    <div>
      <div className="flex items-center justify-between px-1 pb-2">
        <button onClick={onPrevMonth} aria-label={t(s.previousMonth, locale)} className="rounded p-1 text-slate-500 hover:bg-slate-100">
          <ChevronLeft {...iconProps} />
        </button>
        <div className="text-sm font-semibold capitalize text-brand-ink">{monthLabel}</div>
        <button onClick={onNextMonth} aria-label={t(s.nextMonth, locale)} className="rounded p-1 text-slate-500 hover:bg-slate-100">
          <ChevronRight {...iconProps} />
        </button>
      </div>
      {availableBands.length > 1 && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5 px-1">
          <span className="mr-1 text-[11px] font-medium text-slate-500">{t(s.filterActivityLabel, locale)}</span>
          <button
            type="button"
            onClick={() => setActivityFilter(new Set())}
            className={`rounded border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
              activityFilter.size === 0
                ? "border-brand-indigo bg-brand-indigo text-white"
                : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:bg-slate-100"
            }`}
          >
            {t(s.filterAll, locale)}
          </button>
          {availableBands.map((band) => {
            const style = ACTIVITY_STYLES[band];
            const isActive = activityFilter.has(band);
            return (
              <button
                key={band}
                type="button"
                onClick={() => toggleBand(band)}
                aria-pressed={isActive}
                className={`rounded border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${style.badge} ${
                  isActive ? "border-brand-indigo" : "border-transparent opacity-70 hover:opacity-100"
                }`}
              >
                {t(style.label, locale)}
              </button>
            );
          })}
        </div>
      )}
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 text-xs">
        {weekdays.map((wd) => (
          <div key={wd} className="bg-slate-50 px-1.5 py-1 text-center font-medium text-slate-500">
            {wd}
          </div>
        ))}
        {cells.map((cell) => {
          const dayOccs = byDate.get(cell.date) ?? [];
          const dayOverloads = overloadsByDay.get(cell.date) ?? [];
          const holiday = publicHolidayOn(cell.date);
          const off = peopleOffOn(cell.date, team);
          const company = companyDayOn(cell.date, team);
          return (
            <div
              key={cell.date}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverDate(cell.date);
              }}
              onDragLeave={() => setDragOverDate((d) => (d === cell.date ? null : d))}
              onDrop={(e) => handleDrop(e, cell.date)}
              onClick={(e) => {
                if (vacation?.active && !(e.target as HTMLElement).closest("a,button")) vacation.clickDay(cell.date);
              }}
              data-date={cell.date}
              data-vacation-marked={vacation?.active && vacation.isMarked(cell.date) ? "1" : undefined}
              className={`min-h-[76px] p-1 transition-colors ${isWeekendDate(cell.date) ? WEEKEND_CELL_CLASS : ""} ${vacation ? vacationCellClass(vacation, cell.date) : ""} ${
                dragOverDate === cell.date
                  ? "bg-brand-indigo/10"
                  : dayOverloads.length > 0
                    ? "bg-amber-50 ring-1 ring-inset ring-amber-400"
                    : cell.isToday
                    ? "bg-brand-crimson/5 ring-1 ring-inset ring-brand-crimson/40"
                    : cell.inMonth
                      ? holiday
                        ? "bg-slate-100"
                        : company
                          ? "bg-indigo-50"
                          : off.length > 0
                          ? OFF_CELL_CLASS
                          : "bg-white"
                      : "bg-slate-50/60"
              }`}
            >
              <div className="flex items-start justify-between gap-1">
                <div className="min-w-0 space-y-px">
                  {holiday && (
                    <div className="truncate text-[10px] font-medium text-slate-500" title={holiday.name[locale]} data-testid="day-holiday">
                      {holiday.name[locale]}
                    </div>
                  )}
                  {company && (
                    <div className="truncate rounded bg-indigo-200 px-1 py-px text-[10px] font-semibold leading-tight text-indigo-900" title={`${company.label} (${t(DAY_OFF_TEXT.company, locale)})`} data-testid="day-company">
                      {company.label}
                    </div>
                  )}
                  <SchoolHolidayTag holiday={schoolHolidays?.on(cell.date) ?? null} locale={locale} />
                  <OffPills names={off} locale={locale} />
                  {dayOverloads.map((o) => (
                    <div
                      key={o.personId}
                      className="flex items-center gap-0.5 text-[10px] font-semibold leading-tight text-amber-700"
                      title={overloadTitle(o)}
                      data-testid="day-overload"
                    >
                      <TriangleAlert size={10} className="flex-shrink-0" />
                      <span className="truncate">
                        {personName(team, o.personId) ?? "?"} {o.totalHours}
                        {locale === "nl" ? "u" : "h"}
                        {o.reason && ` · ${t(DAY_OFF_TEXT[o.reason], locale)}`}
                      </span>
                    </div>
                  ))}
                </div>
                <div
                  className={`text-[11px] ${cell.isToday ? "font-bold text-brand-crimson" : cell.inMonth ? "text-slate-500" : "text-slate-300"}`}
                >
                  {Number(cell.date.slice(8, 10))}
                </div>
              </div>
              <div className="mt-0.5 space-y-0.5">
                {dayOccs.map((occ) => {
                  const style = ACTIVITY_STYLES[classifyActivity(occ.activity)];
                  const ref: OccurrenceRef = { wsKey: occ.wsKey, itemId: occ.itemId, occurrenceIndex: occ.occurrenceIndex };
                  const isRange = occ.rangeStart !== occ.rangeEnd;
                  const rangeTitle = isRange ? ` · ${formatPlannedDate(occ.rangeStart, locale)} – ${formatPlannedDate(occ.rangeEnd, locale)}` : "";
                  const names = occ.assignees.map((a) => personName(team, a.personId) ?? roleName(team, a.roleId)).filter((n): n is string => !!n);
                  const who = names.length > 0 ? names.join(", ") : null;
                  const assignee = occ.assignees
                    .map((a) => [personName(team, a.personId), roleName(team, a.roleId)].filter(Boolean).join(" - "))
                    .filter(Boolean)
                    .join(", ");
                  const clash = conflictedOwn.has(`${occ.itemId}|${occ.occurrenceIndex}|${occ.cellDate}`);
                  const partTitle = occ.partCount > 1 ? ` · ${t(s.partTitle, locale).replace("{k}", String(occ.partIndex + 1)).replace("{n}", String(occ.partCount))}` : "";
                  const title = `${clash ? "⚠ " : ""}${t(style.label, locale)} ${hoursLabel(occ.chipHours, occ.peopleCount)}${partTitle}${rangeTitle} · ${t(occ.wsLabel, locale)} · ${occ.topic[locale]}${assignee ? ` · ${assignee}` : ""}\n${hoursExplanation(occ.chipHours, occ.peopleCount, occ.slotHours, occ.partIndex, occ.partCount, locale)}`;
                  return (
                    <div
                      key={`${occ.itemId}-${occ.occurrenceIndex}-${occ.rangeStart}-${occ.partIndex}`}
                      draggable
                      onDragStart={(e) => {
                        const payload: DragPayload = { ref, fromDate: occ.cellDate, partIndex: occ.partIndex };
                        e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      className={`group flex cursor-move items-start justify-between gap-1 rounded px-1 py-0.5 text-[10px] leading-snug ${style.badge} ${
                        occ.tentative ? "opacity-80 outline-dashed outline-1 -outline-offset-1 outline-slate-500" : ""
                      } ${
                        clash ? "ring-2 ring-amber-500" : ""
                      }`}
                      title={title}
                    >
                      <span className="min-w-0 flex-1 whitespace-normal break-words">
                        <span className="font-semibold">
                          {clash && <TriangleAlert size={10} className="mr-0.5 inline text-amber-600" />}
                          {t(style.label, locale)}
                          {occ.partCount > 1 && <span className="ml-1 font-normal opacity-80">{`· ${occ.partIndex + 1}/${occ.partCount}`}</span>}
                        </span>
                        <span className="block">{occ.topic[locale]}</span>
                        {occ.tentative && <span className="block italic">{t(UI_STRINGS.autoPlan.tentativeTag, locale)}</span>}
                        {who && <span className="block opacity-70">{who}</span>}
                        <span
                          className="block text-right text-[11px] font-bold tabular-nums leading-none"
                          title={hoursExplanation(occ.chipHours, occ.peopleCount, occ.slotHours, occ.partIndex, occ.partCount, locale)}
                          data-testid="chip-hours"
                        >
                          {hoursNumber(occ.chipHours, occ.peopleCount)}
                        </span>
                      </span>
                      {occ.partIndex === 0 && (
                        <button
                          onClick={() => onUnschedule(ref)}
                          title={t(s.clearDateTitle, locale)}
                          className="flex-shrink-0 opacity-0 group-hover:opacity-100"
                        >
                          <X size={10} />
                        </button>
                      )}
                    </div>
                  );
                })}
                {(otherByDate.get(cell.date) ?? []).slice(0, MAX_OTHERS_PER_DAY).map(({ o, c }, i) => otherChip(o, `o-${o.estimationId}-${i}-${o.topic.en}`, c))}
                {(otherByDate.get(cell.date)?.length ?? 0) > MAX_OTHERS_PER_DAY && (
                  <div
                    className="px-1 text-[10px] text-slate-500"
                    title={(otherByDate.get(cell.date) ?? []).map(({ o }) => otherTitle(o)).join("\n")}
                  >
                    {t(s.othersMore, locale).replace("{n}", String((otherByDate.get(cell.date)?.length ?? 0) - MAX_OTHERS_PER_DAY))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {otherMonthOnly.length > 0 && (
        <div className="mt-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/60 p-2">
          <div className="mb-1.5 text-[11px] font-semibold text-slate-600">{t(s.othersMonthOnlyTitle, locale)}</div>
          <div className="flex flex-wrap gap-1.5">
            {otherMonthOnly.map((o, i) => (
              <div key={`om-${o.estimationId}-${i}`} className="max-w-[260px]">
                {otherChip(o, `omc-${o.estimationId}-${i}`)}
              </div>
            ))}
          </div>
        </div>
      )}
      {monthOnly.length > 0 && (
        <div className="mt-2 rounded-lg border border-dashed border-amber-300 bg-amber-50/50 p-2" data-testid="month-only-strip">
          <div className="mb-1.5 text-[11px] font-semibold text-amber-800">{t(s.monthOnlyStripTitle, locale)}</div>
          <div className="flex flex-wrap gap-1.5">
            {monthOnly.map((occ) => {
              const style = ACTIVITY_STYLES[classifyActivity(occ.activity)];
              const ref: OccurrenceRef = { wsKey: occ.wsKey, itemId: occ.itemId, occurrenceIndex: occ.occurrenceIndex };
              const names = occ.assignees.map((a) => personName(team, a.personId) ?? roleName(team, a.roleId)).filter((n): n is string => !!n);
              return (
                <div
                  key={`${occ.itemId}-${occ.occurrenceIndex}`}
                  draggable
                  onDragStart={(e) => {
                    const payload: DragPayload = { ref, fromDate: null };
                    e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  className={`flex max-w-[260px] cursor-move items-start gap-1 rounded px-1.5 py-0.5 text-[10px] leading-snug ${style.badge}`}
                  title={`${t(style.label, locale)} · ${t(occ.wsLabel, locale)} · ${occ.topic[locale]}${names.length ? ` · ${names.join(", ")}` : ""}`}
                >
                  <span className="min-w-0 whitespace-normal break-words">
                    <span className="font-semibold">{t(style.label, locale)}</span> {occ.topic[locale]}
                    {names.length > 0 && <span className="block opacity-70">{names.join(", ")}</span>}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {!hasAnyThisMonth && <p className="mt-2 text-xs text-slate-400">{t(s.noSessionsThisMonth, locale)}</p>}
    </div>
  );
}
