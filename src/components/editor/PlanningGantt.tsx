"use client";

import { useState } from "react";
import type { Locale } from "@/lib/types";
import { t, UI_STRINGS } from "@/lib/i18n";
import { ACTIVITY_STYLES, classifyActivity } from "@/lib/style";
import {
  formatPlannedDate,
  isoWeekNumber,
  parseISODate,
  toISODate,
  todayISODate,
  type PhaseGanttRange,
  type WorkstreamGanttRow,
} from "@/lib/planning";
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

// The exact pixel width of a row's chevron + label prefix (14px chevron +
// 6px gap + 146px label + 6px gap, all from the row's own flex/gap classes
// below) - the header/gridlines need to start at this same offset so a
// gridline actually lines up with the bars, not just approximately.
const LABEL_PREFIX_PX = 172;

function barPosition(start: string, end: string, rangeStart: number, totalSpan: number) {
  const startPct = ((parseISODate(start).getTime() - rangeStart) / totalSpan) * 100;
  const endPct = ((parseISODate(end).getTime() + DAY_MS - rangeStart) / totalSpan) * 100;
  return { left: startPct, width: Math.max(1.5, endPct - startPct) };
}

/**
 * One horizontal bar per workstream (see workstreamGanttRows), spanning its
 * earliest to latest scheduled session, against a shared timeline (month
 * and week-number ticks, plus a dashed line per delivery phase boundary)
 * wide enough to cover every row. Expanding a row (the chevron) breaks its
 * bar down into one row per line-family underneath it (see
 * WorkstreamGanttRow.lines) - a session-like line together with its own
 * linked Session Prep/Setup/Recap shows as several blocks on that one row,
 * each colored by its own activity type, rather than each getting a
 * separate row.
 */
export function PlanningGantt({
  rows,
  phaseRanges,
  locale,
}: {
  rows: WorkstreamGanttRow[];
  phaseRanges: PhaseGanttRange[];
  locale: Locale;
}) {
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
  const pctFor = (iso: string) => Math.max(0, Math.min(100, ((parseISODate(iso).getTime() - rangeStart) / totalSpan) * 100));

  const monthTicks: { label: string; pct: number }[] = [];
  const monthCursor = new Date(rangeStart);
  monthCursor.setUTCDate(1);
  while (monthCursor.getTime() <= rangeEnd) {
    monthTicks.push({
      label: monthCursor.toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }),
      pct: Math.max(0, Math.min(100, ((monthCursor.getTime() - rangeStart) / totalSpan) * 100)),
    });
    monthCursor.setUTCMonth(monthCursor.getUTCMonth() + 1);
  }

  const weekTicks: { label: string; pct: number }[] = [];
  const weekCursor = new Date(rangeStart);
  weekCursor.setUTCDate(weekCursor.getUTCDate() - ((weekCursor.getUTCDay() + 6) % 7)); // snap back to Monday
  while (weekCursor.getTime() <= rangeEnd) {
    weekTicks.push({
      label: `W${isoWeekNumber(toISODate(weekCursor))}`,
      pct: Math.max(0, Math.min(100, ((weekCursor.getTime() - rangeStart) / totalSpan) * 100)),
    });
    weekCursor.setUTCDate(weekCursor.getUTCDate() + 7);
  }

  return (
    <div className="relative space-y-1">
      {/* Gridlines spanning the full chart height (header through every row) - a solid line per month, a dashed one per phase boundary. */}
      <div className="pointer-events-none absolute inset-y-0 right-0" style={{ left: LABEL_PREFIX_PX }}>
        {monthTicks.map((tick, i) => (
          <div key={`m-${i}`} className="absolute inset-y-0 w-px bg-slate-200" style={{ left: `${tick.pct}%` }} />
        ))}
        {phaseRanges.map((p) => (
          <div
            key={`p-${p.phase}`}
            className="absolute inset-y-0 border-l border-dashed border-slate-400"
            style={{ left: `${pctFor(p.start)}%` }}
          />
        ))}
      </div>

      <div className="relative" style={{ marginLeft: LABEL_PREFIX_PX }}>
        {phaseRanges.length > 0 && (
          <div className="relative h-4 overflow-hidden text-[10px] font-medium text-slate-500">
            {phaseRanges.map((p) => {
              const pct = pctFor(p.start);
              // Close to the chart's right edge, anchor the label to the left of the line instead of the right, so it doesn't spill out of the card.
              const nearRightEdge = pct > 80;
              return (
                <span
                  key={p.phase}
                  className={`absolute whitespace-nowrap ${nearRightEdge ? "-translate-x-full pr-1 text-right" : "pl-1"}`}
                  style={{ left: `${pct}%` }}
                  title={`${formatPlannedDate(p.start, locale)} – ${formatPlannedDate(p.end, locale)}`}
                >
                  {t(UI_STRINGS.proposalSummary.phase, locale)} {p.phase}
                </span>
              );
            })}
          </div>
        )}
        <div className="h-5 border-b border-slate-200 text-[11px] font-medium text-slate-600">
          {monthTicks.map((tick, i) => (
            <span key={i} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${tick.pct}%` }}>
              {tick.label}
            </span>
          ))}
        </div>
        <div className="relative h-4 border-b border-slate-100 text-[9px] text-slate-400">
          {weekTicks.map((tick, i) => (
            <span key={i} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${tick.pct}%` }}>
              {tick.label}
            </span>
          ))}
        </div>
      </div>

      <div className="space-y-1 pt-1">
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
                row.lines.map((line) => (
                  <div key={line.itemId} className="flex items-center gap-1.5 py-0.5">
                    <span className="w-[14px] flex-shrink-0" />
                    <div className="w-[146px] flex-shrink-0 truncate pl-3 text-xs text-slate-500" title={line.topic[locale]}>
                      {line.topic[locale]}
                    </div>
                    <div className="relative h-3.5 flex-1 rounded bg-slate-50">
                      {line.blocks.map((block) => {
                        const blockBar = barPosition(block.start, block.end, rangeStart, totalSpan);
                        const style = ACTIVITY_STYLES[classifyActivity(block.activity)];
                        return (
                          <div
                            key={`${block.itemId}-${block.occurrenceIndex}`}
                            className={`absolute top-0 h-3.5 rounded ${style.dot}`}
                            style={{ left: `${blockBar.left}%`, width: `${blockBar.width}%` }}
                            title={`${t(style.label, locale)} · ${formatPlannedDate(block.start, locale)} – ${formatPlannedDate(block.end, locale)}`}
                          />
                        );
                      })}
                      <div className="absolute top-0 h-3.5 w-px bg-brand-crimson" style={{ left: `${todayPct}%` }} />
                    </div>
                  </div>
                ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
