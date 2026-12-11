"use client";

import { useState, type DragEvent } from "react";
import type { Locale } from "@/lib/types";
import { t, UI_STRINGS } from "@/lib/i18n";
import { ACTIVITY_STYLES, classifyActivity } from "@/lib/style";
import { toISODate, todayISODate, type OccurrenceRef, type PlannedOccurrence } from "@/lib/planning";
import { ChevronLeft, ChevronRight, X, iconProps } from "@/components/ui/icons";

interface DayCell {
  date: string;
  inMonth: boolean;
  isToday: boolean;
}

/** A Monday-start 6x7 grid covering `month` (0-indexed) plus the lead/trail days needed to fill whole weeks. */
function buildMonthGrid(year: number, month: number): DayCell[] {
  const firstOfMonth = new Date(Date.UTC(year, month, 1));
  const firstWeekday = (firstOfMonth.getUTCDay() + 6) % 7; // Mon=0..Sun=6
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
  locale,
}: {
  year: number;
  month: number;
  occurrences: PlannedOccurrence[];
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onUnschedule: (occurrence: OccurrenceRef) => void;
  onReschedule: (occurrence: OccurrenceRef, date: string) => void;
  locale: Locale;
}) {
  const s = UI_STRINGS.planningPage;
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const cells = buildMonthGrid(year, month);
  const weekdays = t(s.weekdaysShort, locale).split(",");

  const byDate = new Map<string, PlannedOccurrence[]>();
  for (const occ of occurrences) {
    if (!occ.date) continue;
    const list = byDate.get(occ.date) ?? [];
    list.push(occ);
    byDate.set(occ.date, list);
  }

  const monthLabel = new Date(Date.UTC(year, month, 1)).toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const monthPrefix = `${year}-${String(month + 1).padStart(2, "0")}`;
  const hasAnyThisMonth = occurrences.some((o) => o.date?.startsWith(monthPrefix));

  function handleDrop(e: DragEvent<HTMLDivElement>, date: string) {
    e.preventDefault();
    setDragOverDate(null);
    const raw = e.dataTransfer.getData(DRAG_MIME);
    if (!raw) return;
    const ref = JSON.parse(raw) as OccurrenceRef;
    onReschedule(ref, date);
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
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 text-xs">
        {weekdays.map((wd) => (
          <div key={wd} className="bg-slate-50 px-1.5 py-1 text-center font-medium text-slate-500">
            {wd}
          </div>
        ))}
        {cells.map((cell) => {
          const dayOccs = byDate.get(cell.date) ?? [];
          return (
            <div
              key={cell.date}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverDate(cell.date);
              }}
              onDragLeave={() => setDragOverDate((d) => (d === cell.date ? null : d))}
              onDrop={(e) => handleDrop(e, cell.date)}
              className={`min-h-[76px] p-1 transition-colors ${
                dragOverDate === cell.date ? "bg-brand-indigo/10" : cell.inMonth ? "bg-white" : "bg-slate-50/60"
              }`}
            >
              <div
                className={`text-right text-[11px] ${
                  cell.isToday ? "font-bold text-brand-crimson" : cell.inMonth ? "text-slate-500" : "text-slate-300"
                }`}
              >
                {Number(cell.date.slice(8, 10))}
              </div>
              <div className="mt-0.5 space-y-0.5">
                {dayOccs.map((occ) => {
                  const style = ACTIVITY_STYLES[classifyActivity(occ.activity)];
                  const ref: OccurrenceRef = { wsKey: occ.wsKey, itemId: occ.itemId, occurrenceIndex: occ.occurrenceIndex };
                  return (
                    <div
                      key={`${occ.itemId}-${occ.occurrenceIndex}`}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(DRAG_MIME, JSON.stringify(ref));
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      className={`group flex cursor-move items-start justify-between gap-1 rounded px-1 py-0.5 text-[10px] leading-snug ${style.badge}`}
                      title={`${t(occ.wsLabel, locale)} · ${occ.topic[locale]}`}
                    >
                      <span className="whitespace-normal break-words">{occ.topic[locale]}</span>
                      <button
                        onClick={() => onUnschedule(ref)}
                        title={t(s.clearDateTitle, locale)}
                        className="flex-shrink-0 opacity-0 group-hover:opacity-100"
                      >
                        <X size={10} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {!hasAnyThisMonth && <p className="mt-2 text-xs text-slate-400">{t(s.noSessionsThisMonth, locale)}</p>}
    </div>
  );
}
