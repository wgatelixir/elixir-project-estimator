"use client";

import { useState } from "react";
import type { Locale } from "@/lib/types";
import { t, UI_STRINGS } from "@/lib/i18n";
import { ACTIVITY_STYLES, classifyActivity } from "@/lib/style";
import { formatPlannedDate, parseISODate, todayISODate, type WorkstreamGanttRow } from "@/lib/planning";
import { ChevronDown, ChevronRight, iconProps } from "@/components/ui/icons";

// Cycled by row index - distinct from the complexity/activity palettes
// elsewhere, since a workstream row's color here only distinguishes rows
// from each other, not any particular meaning. A line's own (expanded) bar
// uses its activity's own color instead (see ACTIVITY_STYLES), since that
// color already carries meaning everywhere else in the app.
const BAR_COLORS = [
  "bg-brand-indigo",
  "bg-cyan-500",
  "bg-purple-500",
  "bg-rose-500",
  "bg-teal-500",
  "bg-amber-500",
  "bg-lime-500",
  "bg-fuchsia-500",
];

const DAY_MS = 24 * 60 * 60 * 1000;

function barPosition(start: string, end: string, rangeStart: number, totalSpan: number) {
  const startPct = ((parseISODate(start).getTime() - rangeStart) / totalSpan) * 100;
  const endPct = ((parseISODate(end).getTime() + DAY_MS - rangeStart) / totalSpan) * 100;
  return { left: startPct, width: Math.max(1.5, endPct - startPct) };
}

/**
 * One horizontal bar per workstream (see workstreamGanttRows), spanning its
 * earliest to latest scheduled session, against a shared month timeline
 * wide enough to cover every row. Expanding a row (the chevron) breaks its
 * bar down into one bar per activity underneath it (see
 * WorkstreamGanttRow.lines), each colored by its own activity type.
 */
export function PlanningGantt({ rows, locale }: { rows: WorkstreamGanttRow[]; locale: Locale }) {
  const s = UI_STRINGS.planningPage;
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  if (rows.length === 0) {
    return <p className="text-sm text-slate-400">{t(s.ganttEmpty, locale)}</p>;
  }

  function toggle(key: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const todayTime = parseISODate(todayISODate()).getTime();
  // The range always includes today, even when every session falls before or
  // after it, so the "today" marker is never drawn outside the visible chart.
  const rangeStart = Math.min(todayTime, ...rows.map((r) => parseISODate(r.start).getTime()));
  const rangeEnd = Math.max(todayTime, ...rows.map((r) => parseISODate(r.end).getTime())) + DAY_MS;
  const totalSpan = Math.max(DAY_MS, rangeEnd - rangeStart);
  const todayPct = ((todayTime - rangeStart) / totalSpan) * 100;

  const ticks: { label: string; pct: number }[] = [];
  const cursor = new Date(rangeStart);
  cursor.setUTCDate(1);
  while (cursor.getTime() <= rangeEnd) {
    ticks.push({
      label: cursor.toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }),
      pct: Math.max(0, Math.min(100, ((cursor.getTime() - rangeStart) / totalSpan) * 100)),
    });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }

  return (
    <div className="space-y-3">
      <div className="relative ml-40 h-5 border-b border-slate-200 text-[11px] font-medium text-slate-600">
        {ticks.map((tick, i) => (
          <span key={i} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${tick.pct}%` }}>
            {tick.label}
          </span>
        ))}
      </div>
      <div className="space-y-1">
        {rows.map((row, i) => {
          const isOpen = expanded.has(row.key);
          const bar = barPosition(row.start, row.end, rangeStart, totalSpan);
          return (
            <div key={row.key}>
              <button
                onClick={() => toggle(row.key)}
                className="flex w-full items-center gap-1.5 rounded py-0.5 text-left hover:bg-slate-50"
                title={isOpen ? t(s.collapseRow, locale) : t(s.expandRow, locale)}
              >
                <span className="flex-shrink-0 text-slate-400">
                  {isOpen ? <ChevronDown {...iconProps} size={14} /> : <ChevronRight {...iconProps} size={14} />}
                </span>
                <div className="w-[146px] flex-shrink-0 truncate text-sm font-medium text-slate-700" title={t(row.label, locale)}>
                  {t(row.label, locale)}
                </div>
                <div className="relative h-5 flex-1 rounded bg-slate-100">
                  <div
                    className={`absolute top-0 h-5 rounded ${BAR_COLORS[i % BAR_COLORS.length]}`}
                    style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
                    title={`${formatPlannedDate(row.start, locale)} – ${formatPlannedDate(row.end, locale)}`}
                  />
                  <div className="absolute top-0 h-5 w-px bg-brand-crimson" style={{ left: `${todayPct}%` }} title={t(s.today, locale)} />
                </div>
              </button>
              {isOpen &&
                row.lines.map((line) => {
                  const lineBar = barPosition(line.start, line.end, rangeStart, totalSpan);
                  const style = ACTIVITY_STYLES[classifyActivity(line.activity)];
                  const timeLabel = line.timeRanges.length === 1 ? `${line.timeRanges[0].start}–${line.timeRanges[0].end}` : null;
                  const timeTooltip = line.timeRanges.length
                    ? " · " + line.timeRanges.map((r) => `${formatPlannedDate(r.date, locale)} ${r.start}–${r.end}`).join(", ")
                    : "";
                  return (
                    <div key={line.itemId} className="flex items-center gap-1.5 py-0.5">
                      <span className="w-[14px] flex-shrink-0" />
                      <div
                        className="w-[146px] flex-shrink-0 pl-3"
                        title={`${t(style.label, locale)} · ${line.topic[locale]}${timeTooltip}`}
                      >
                        <div className="truncate text-xs text-slate-500">{line.topic[locale]}</div>
                        {timeLabel && <div className="truncate text-[10px] text-slate-400">{timeLabel}</div>}
                      </div>
                      <div className="relative h-3.5 flex-1 rounded bg-slate-50">
                        <div
                          className={`absolute top-0 h-3.5 rounded ${style.dot}`}
                          style={{ left: `${lineBar.left}%`, width: `${lineBar.width}%` }}
                          title={`${t(style.label, locale)} · ${formatPlannedDate(line.start, locale)} – ${formatPlannedDate(line.end, locale)}${timeTooltip}`}
                        />
                        <div className="absolute top-0 h-3.5 w-px bg-brand-crimson" style={{ left: `${todayPct}%` }} />
                      </div>
                    </div>
                  );
                })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
