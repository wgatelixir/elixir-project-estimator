"use client";

import { useRef, useState } from "react";
import type { Locale } from "@/lib/types";
import { t, UI_STRINGS } from "@/lib/i18n";
import { ACTIVITY_STYLES, classifyActivity } from "@/lib/style";
import {
  formatPlannedDate,
  isoWeekNumber,
  parseISODate,
  toISODate,
  todayISODate,
  type GanttBlock,
  type PhaseGanttRange,
  type WorkstreamGanttRow,
} from "@/lib/planning";
import { Calendar, ChevronDown, ChevronRight, iconProps } from "@/components/ui/icons";

// Cycled by row index - distinct from the complexity/activity palettes
// elsewhere, since a workstream row's color here only distinguishes rows
// from each other, not any particular meaning. A line's own (expanded) bar
// uses its activity's own color instead (see ACTIVITY_STYLES), since that
// color already carries meaning everywhere else in the app.
export const BAR_COLORS = [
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
// 6px gap + 146px label, all from the row's own flex/gap classes below) -
// the left (non-scrolling) label column uses this same width, so its rows
// line up with the scrolling timeline's rows pixel-for-pixel.
const LABEL_PREFIX_PX = 166;

type ZoomLevel = "day" | "week" | "month";
const ZOOM_PX_PER_DAY: Record<ZoomLevel, number> = { day: 36, week: 10, month: 3 };
const ZOOM_LEVELS: ZoomLevel[] = ["day", "week", "month"];

function barPosition(start: string, end: string, rangeStart: number, pxPerDay: number) {
  const left = ((parseISODate(start).getTime() - rangeStart) / DAY_MS) * pxPerDay;
  const right = ((parseISODate(end).getTime() + DAY_MS - rangeStart) / DAY_MS) * pxPerDay;
  return { left, width: Math.max(3, right - left) };
}

/** Inclusive day count, e.g. 11–13 Jan = 3 - the small "Nd" badge shown after a bar wide enough to fit one. */
function durationDays(start: string, end: string): number {
  return Math.round((parseISODate(end).getTime() - parseISODate(start).getTime()) / DAY_MS) + 1;
}

/** Only worth drawing once a bar has enough room for its own badge without the two overlapping. */
const MIN_BAR_WIDTH_FOR_DURATION = 26;

/**
 * One row of the flattened render list - a workstream's own summary row
 * (depth 0), one of its activities or activity-groups once expanded (depth
 * 1), or - once an activity-group is itself expanded - one of its own
 * occurrences (depth 2). Rendered in lockstep across the fixed label column
 * and the scrolling timeline column, so the same list drives both.
 */
interface RenderRow {
  key: string;
  kind: "workstream" | "group" | "line";
  depth: 0 | 1 | 2;
  label: string;
  title: string;
  isOpen?: boolean;
  onToggle?: () => void;
  color?: string;
  /** Direct child count - only set for a workstream row, shown as a small badge next to its label. */
  count?: number;
  start: string;
  end: string;
  blocks?: GanttBlock[];
}

/**
 * One horizontal bar per workstream (see workstreamGanttRows), spanning its
 * earliest to latest scheduled session, against a shared timeline (month,
 * week and - zoomed in - day ticks, plus a dashed line per delivery phase
 * boundary). Expanding a row (the chevron) breaks its bar down into one row
 * per activity underneath it (see WorkstreamGanttRow.lines) - a
 * session-like line together with its own linked Preparation/Setup/Wrap-up
 * shows as several blocks on that one row, each colored by its own activity
 * type, rather than each getting a separate row. When that line itself
 * recurs (e.g. 3 Sales Interviews), its occurrence rows are further
 * collapsed under one expandable group header instead of sitting flat
 * among every other activity's own rows. The day/week/month zoom buttons
 * change how many pixels represent one day; the timeline scrolls
 * horizontally once it's wider than the card, while the label column stays
 * put.
 */
export function PlanningGantt({
  rows,
  phaseRanges,
  locale,
  expandedKeys,
  onToggleExpanded,
}: {
  rows: WorkstreamGanttRow[];
  phaseRanges: PhaseGanttRange[];
  locale: Locale;
  /** Which group/line rows are currently expanded - saved with the estimation (see EstimationState.ganttExpandedKeys) so this chart reopens the way it was left. */
  expandedKeys: string[];
  onToggleExpanded: (key: string) => void;
}) {
  const s = UI_STRINGS.planningPage;
  const expanded = new Set(expandedKeys);
  const [zoom, setZoom] = useState<ZoomLevel>("month");
  const scrollRef = useRef<HTMLDivElement>(null);

  if (rows.length === 0) {
    return <p className="text-sm text-slate-400">{t(s.ganttEmpty, locale)}</p>;
  }

  function toggle(key: string) {
    onToggleExpanded(key);
  }

  const zoomLabels = { day: s.zoomDay, week: s.zoomWeek, month: s.zoomMonth } as const;
  const pxPerDay = ZOOM_PX_PER_DAY[zoom];
  const todayTime = parseISODate(todayISODate()).getTime();
  // The range always includes today, even when every session falls before or
  // after it, so the "today" marker is never drawn outside the visible chart.
  const rangeStart = Math.min(todayTime, ...rows.map((r) => parseISODate(r.start).getTime()));
  const rangeEnd = Math.max(todayTime, ...rows.map((r) => parseISODate(r.end).getTime())) + DAY_MS;
  const totalDays = Math.max(1, Math.round((rangeEnd - rangeStart) / DAY_MS));
  const timelineWidth = totalDays * pxPerDay;
  const todayPx = ((todayTime - rangeStart) / DAY_MS) * pxPerDay;
  const pxFor = (iso: string) => ((parseISODate(iso).getTime() - rangeStart) / DAY_MS) * pxPerDay;

  function jumpToToday() {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ left: Math.max(0, todayPx - el.clientWidth / 2), behavior: "smooth" });
  }

  // Shaded weekend columns (Sat+Sun merged into one band each) - only
  // meaningful once zoomed in enough that a day is more than a sliver.
  const weekendBands: { left: number; width: number }[] = [];
  if (zoom !== "month") {
    const cursor = new Date(rangeStart);
    let bandStart: number | null = null;
    while (cursor.getTime() < rangeEnd) {
      const isWeekend = cursor.getUTCDay() === 0 || cursor.getUTCDay() === 6;
      if (isWeekend && bandStart === null) bandStart = cursor.getTime();
      if (!isWeekend && bandStart !== null) {
        weekendBands.push({ left: ((bandStart - rangeStart) / DAY_MS) * pxPerDay, width: ((cursor.getTime() - bandStart) / DAY_MS) * pxPerDay });
        bandStart = null;
      }
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    if (bandStart !== null) {
      weekendBands.push({ left: ((bandStart - rangeStart) / DAY_MS) * pxPerDay, width: ((rangeEnd - bandStart) / DAY_MS) * pxPerDay });
    }
  }

  const monthTicks: { label: string; px: number }[] = [];
  const monthCursor = new Date(rangeStart);
  monthCursor.setUTCDate(1);
  while (monthCursor.getTime() <= rangeEnd) {
    monthTicks.push({
      label: monthCursor.toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }),
      px: ((monthCursor.getTime() - rangeStart) / DAY_MS) * pxPerDay,
    });
    monthCursor.setUTCMonth(monthCursor.getUTCMonth() + 1);
  }

  const weekTicks: { label: string; px: number }[] = [];
  const weekCursor = new Date(rangeStart);
  weekCursor.setUTCDate(weekCursor.getUTCDate() - ((weekCursor.getUTCDay() + 6) % 7)); // snap back to Monday
  while (weekCursor.getTime() <= rangeEnd) {
    weekTicks.push({ label: `W${isoWeekNumber(toISODate(weekCursor))}`, px: ((weekCursor.getTime() - rangeStart) / DAY_MS) * pxPerDay });
    weekCursor.setUTCDate(weekCursor.getUTCDate() + 7);
  }

  // Only legible once zoomed all the way in - at week/month zoom, a day
  // number has nowhere near enough room per day to be readable.
  const dayTicks: { label: string; px: number }[] = [];
  if (zoom === "day") {
    const dayCursor = new Date(rangeStart);
    while (dayCursor.getTime() <= rangeEnd) {
      dayTicks.push({ label: String(dayCursor.getUTCDate()), px: ((dayCursor.getTime() - rangeStart) / DAY_MS) * pxPerDay });
      dayCursor.setUTCDate(dayCursor.getUTCDate() + 1);
    }
  }

  const flatRows: RenderRow[] = [];
  rows.forEach((row, i) => {
    const isOpen = expanded.has(row.key);
    flatRows.push({
      key: row.key,
      kind: "workstream",
      depth: 0,
      label: t(row.label, locale),
      title: `${formatPlannedDate(row.start, locale)} – ${formatPlannedDate(row.end, locale)}`,
      isOpen,
      onToggle: () => toggle(row.key),
      color: BAR_COLORS[i % BAR_COLORS.length],
      count: row.lines.length,
      start: row.start,
      end: row.end,
    });
    if (!isOpen) return;
    for (const child of row.lines) {
      if (child.kind === "line") {
        flatRows.push({
          key: child.itemId,
          kind: "line",
          depth: 1,
          label: child.topic[locale],
          title: child.topic[locale],
          start: child.start,
          end: child.end,
          blocks: child.blocks,
        });
        continue;
      }
      const groupOpen = expanded.has(child.itemId);
      flatRows.push({
        key: child.itemId,
        kind: "group",
        depth: 1,
        label: child.topic[locale],
        title: `${child.topic[locale]} · ${formatPlannedDate(child.start, locale)} – ${formatPlannedDate(child.end, locale)}`,
        isOpen: groupOpen,
        onToggle: () => toggle(child.itemId),
        start: child.start,
        end: child.end,
      });
      if (groupOpen) {
        for (const occ of child.occurrences) {
          flatRows.push({
            key: occ.itemId,
            kind: "line",
            depth: 2,
            label: occ.topic[locale],
            title: occ.topic[locale],
            start: occ.start,
            end: occ.end,
            blocks: occ.blocks,
          });
        }
      }
    }
  });

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-1">
        <button
          type="button"
          onClick={jumpToToday}
          className="flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-500 transition-colors hover:border-brand-indigo hover:text-brand-indigo"
        >
          <Calendar size={12} strokeWidth={1.75} />
          {t(s.today, locale)}
        </button>
        <div className="flex items-center gap-1">
          <span className="mr-1 text-[11px] font-medium text-slate-500">{t(s.zoomLabel, locale)}</span>
          {ZOOM_LEVELS.map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => setZoom(level)}
              aria-pressed={zoom === level}
              className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                zoom === level
                  ? "border-brand-indigo bg-brand-indigo text-white"
                  : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:bg-slate-100"
              }`}
            >
              {t(zoomLabels[level], locale)}
            </button>
          ))}
        </div>
      </div>
      <div className="flex">
        {/* Fixed label column - never scrolls, so a row's name stays put while its bar scrolls underneath. */}
        <div className="flex-shrink-0" style={{ width: LABEL_PREFIX_PX }}>
          {phaseRanges.length > 0 && <div className="h-4" />}
          <div className="h-5 border-b border-slate-200" />
          <div className="h-4 border-b border-slate-100" />
          {zoom === "day" && <div className="h-4 border-b border-slate-100" />}
          <div className="space-y-1 pt-1">
            {flatRows.map((r) => {
              if (r.kind === "workstream") {
                return (
                  <button
                    key={r.key}
                    onClick={r.onToggle}
                    className="flex h-5 w-full items-center gap-1.5 rounded text-left hover:bg-slate-50"
                    title={r.isOpen ? t(s.collapseRow, locale) : t(s.expandRow, locale)}
                  >
                    <span className="flex-shrink-0 text-slate-400">
                      {r.isOpen ? <ChevronDown {...iconProps} size={14} /> : <ChevronRight {...iconProps} size={14} />}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-700" title={r.label}>
                      {r.label}
                    </span>
                    {r.count !== undefined && r.count > 0 && (
                      <span className="flex-shrink-0 rounded-full bg-slate-100 px-1.5 text-[10px] font-semibold text-slate-500">
                        {r.count}
                      </span>
                    )}
                  </button>
                );
              }
              if (r.kind === "group") {
                return (
                  <button
                    key={r.key}
                    onClick={r.onToggle}
                    className="flex h-3.5 w-full items-center gap-1 pl-[14px] text-left hover:bg-slate-50"
                    title={r.isOpen ? t(s.collapseRow, locale) : t(s.expandRow, locale)}
                  >
                    <span className="flex-shrink-0 text-slate-400">
                      {r.isOpen ? <ChevronDown size={11} strokeWidth={1.75} /> : <ChevronRight size={11} strokeWidth={1.75} />}
                    </span>
                    <span className="truncate text-xs font-semibold text-slate-600" title={r.label}>
                      {r.label}
                    </span>
                  </button>
                );
              }
              return (
                <div key={r.key} className="flex h-3.5 items-center gap-1.5" style={{ paddingLeft: r.depth === 2 ? 34 : 20 }}>
                  <span className="truncate text-xs text-slate-600" title={r.title}>
                    {r.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Scrolling timeline - ticks, gridlines and every row's own bar(s), all driven by the same pxPerDay scale. */}
        <div ref={scrollRef} className="min-w-0 flex-1 overflow-x-auto">
          <div className="relative" style={{ width: Math.max(timelineWidth, 1), minWidth: "100%" }}>
            <div className="pointer-events-none absolute inset-y-0 left-0 right-0">
              {/* Weekend + today shading sits behind the gridlines and bars, never on top of them. */}
              {weekendBands.map((band, i) => (
                <div key={`w-${i}`} className="absolute inset-y-0 bg-slate-100/70" style={{ left: band.left, width: band.width }} />
              ))}
              <div className="absolute inset-y-0 bg-brand-crimson/[0.06]" style={{ left: todayPx, width: pxPerDay }} />
              {monthTicks.map((tick, i) => (
                <div key={`m-${i}`} className="absolute inset-y-0 w-px bg-slate-200" style={{ left: tick.px }} />
              ))}
              {phaseRanges.map((p) => (
                <div
                  key={`p-${p.phase}`}
                  className="absolute inset-y-0 border-l border-dashed border-slate-400"
                  style={{ left: pxFor(p.start) }}
                />
              ))}
              <div className="absolute inset-y-0 w-px bg-brand-crimson" style={{ left: todayPx }} title={t(s.today, locale)} />
            </div>

            {phaseRanges.length > 0 && (
              <div className="relative h-4 text-[10px] font-semibold text-slate-600">
                {phaseRanges.map((p) => (
                  <span
                    key={p.phase}
                    className="absolute whitespace-nowrap pl-1"
                    style={{ left: pxFor(p.start) }}
                    title={`${formatPlannedDate(p.start, locale)} – ${formatPlannedDate(p.end, locale)}`}
                  >
                    {t(UI_STRINGS.proposalSummary.phase, locale)} {p.phase}
                  </span>
                ))}
              </div>
            )}
            <div className="relative h-5 border-b border-slate-200 text-[11px] font-semibold text-slate-700">
              {monthTicks.map((tick, i) => (
                <span key={i} className="absolute whitespace-nowrap pl-1" style={{ left: tick.px }}>
                  {tick.label}
                </span>
              ))}
            </div>
            <div className="relative h-4 border-b border-slate-100 text-[9px] font-medium text-slate-500">
              {weekTicks.map((tick, i) => (
                <span key={i} className="absolute whitespace-nowrap pl-0.5" style={{ left: tick.px }}>
                  {tick.label}
                </span>
              ))}
            </div>
            {zoom === "day" && (
              <div className="relative h-4 border-b border-slate-100 text-[9px] font-medium text-slate-500">
                {dayTicks.map((tick, i) => (
                  <span key={i} className="absolute whitespace-nowrap" style={{ left: tick.px, width: pxPerDay, textAlign: "center" }}>
                    {tick.label}
                  </span>
                ))}
              </div>
            )}

            <div className="space-y-1 pt-1">
              {flatRows.map((r) => {
                if (r.kind === "workstream") {
                  const bar = barPosition(r.start, r.end, rangeStart, pxPerDay);
                  const days = durationDays(r.start, r.end);
                  return (
                    <div key={r.key} className="relative h-5 rounded-full bg-slate-100">
                      <div
                        className={`absolute top-0 h-5 rounded-full ${r.color}`}
                        style={{ left: bar.left, width: bar.width }}
                        title={r.title}
                      />
                      <span
                        className="absolute top-0 flex h-5 items-center whitespace-nowrap pl-1.5 text-[10px] font-semibold text-slate-600"
                        style={{ left: bar.left + bar.width }}
                      >
                        {days}d
                      </span>
                    </div>
                  );
                }
                if (r.kind === "group") {
                  // Collapsed state's own summary bar - a neutral color, since it spans several occurrences (and activity types) rather than one specific activity.
                  const bar = barPosition(r.start, r.end, rangeStart, pxPerDay);
                  const days = durationDays(r.start, r.end);
                  return (
                    <div key={r.key} className="relative h-3.5 rounded-full bg-slate-100">
                      <div className="absolute top-0 h-3.5 rounded-full bg-slate-500" style={{ left: bar.left, width: bar.width }} title={r.title} />
                      <span
                        className="absolute top-0 flex h-3.5 items-center whitespace-nowrap pl-1.5 text-[9px] font-semibold text-slate-600"
                        style={{ left: bar.left + bar.width }}
                      >
                        {days}d
                      </span>
                    </div>
                  );
                }
                return (
                  <div key={r.key} className="relative h-3.5 rounded-full bg-slate-100">
                    {r.blocks!.map((block) => {
                      const blockBar = barPosition(block.start, block.end, rangeStart, pxPerDay);
                      const style = ACTIVITY_STYLES[classifyActivity(block.activity)];
                      const days = durationDays(block.start, block.end);
                      const showDuration = pxPerDay >= 10 && blockBar.width >= MIN_BAR_WIDTH_FOR_DURATION;
                      return (
                        <div
                          key={`${block.itemId}-${block.occurrenceIndex}`}
                          className={`absolute top-0 flex h-3.5 items-center justify-end rounded-full text-white ring-1 ring-inset ring-white/40 ${style.dot}`}
                          style={{ left: blockBar.left, width: blockBar.width }}
                          title={`${t(style.label, locale)} · ${formatPlannedDate(block.start, locale)} – ${formatPlannedDate(block.end, locale)}`}
                        >
                          {showDuration && <span className="truncate pr-1.5 text-[8px] font-semibold leading-none">{days}d</span>}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
