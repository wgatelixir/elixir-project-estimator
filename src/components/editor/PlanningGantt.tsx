"use client";

import type { Locale } from "@/lib/types";
import { t, UI_STRINGS } from "@/lib/i18n";
import { formatPlannedDate, parseISODate, type WorkstreamGanttRow } from "@/lib/planning";

// Cycled by row index - distinct from the complexity/activity palettes
// elsewhere, since a Gantt row's color here only distinguishes rows from
// each other, not any particular meaning.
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

/**
 * One horizontal bar per workstream (see workstreamGanttRows), spanning its
 * earliest to latest scheduled session, against a shared month timeline
 * wide enough to cover every row.
 */
export function PlanningGantt({ rows, locale }: { rows: WorkstreamGanttRow[]; locale: Locale }) {
  const s = UI_STRINGS.planningPage;
  if (rows.length === 0) {
    return <p className="text-sm text-slate-400">{t(s.ganttEmpty, locale)}</p>;
  }

  const rangeStart = Math.min(...rows.map((r) => parseISODate(r.start).getTime()));
  const rangeEnd = Math.max(...rows.map((r) => parseISODate(r.end).getTime())) + DAY_MS;
  const totalSpan = Math.max(DAY_MS, rangeEnd - rangeStart);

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
      <div className="relative ml-40 h-5 border-b border-slate-200 text-[10px] text-slate-400">
        {ticks.map((tick, i) => (
          <span key={i} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${tick.pct}%` }}>
            {tick.label}
          </span>
        ))}
      </div>
      <div className="space-y-2">
        {rows.map((row, i) => {
          const startPct = ((parseISODate(row.start).getTime() - rangeStart) / totalSpan) * 100;
          const endPct = ((parseISODate(row.end).getTime() + DAY_MS - rangeStart) / totalSpan) * 100;
          const widthPct = Math.max(1.5, endPct - startPct);
          return (
            <div key={row.key} className="flex items-center gap-3">
              <div className="w-40 flex-shrink-0 truncate text-sm text-slate-700" title={t(row.label, locale)}>
                {t(row.label, locale)}
              </div>
              <div className="relative h-5 flex-1 rounded bg-slate-100">
                <div
                  className={`absolute top-0 h-5 rounded ${BAR_COLORS[i % BAR_COLORS.length]}`}
                  style={{ left: `${startPct}%`, width: `${widthPct}%` }}
                  title={`${formatPlannedDate(row.start, locale)} – ${formatPlannedDate(row.end, locale)}`}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
