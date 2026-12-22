"use client";

import { useState } from "react";
import type { Locale, TeamState } from "@/lib/types";
import { formatPlannedDate } from "@/lib/planning";
import { computeOccupancy, occupancyColumns, occupancyPct, type OccupancyItem, type OccupancyPeriod } from "@/lib/occupancy";
import { ChevronLeft, ChevronRight, iconProps } from "@/components/ui/icons";

const TEXT = {
  title: { en: "Occupancy per person", nl: "Bezettingsgraad per persoon" },
  intro: {
    en: "Planned hours as a share of a full working week: 8 hours per weekday, 40 per week (a month = its weekdays x 8). Team has no availability, so leave, part-time work and public holidays are not taken off. Only named people count.",
    nl: "Geplande uren als percentage van een volle werkweek: 8 uur per werkdag, 40 per week (een maand = de werkdagen x 8). Team kent geen beschikbaarheid, dus verlof, parttime en feestdagen worden er niet af gehaald. Alleen genoemde personen tellen mee.",
  },
  day: { en: "Day", nl: "Dag" },
  week: { en: "Week", nl: "Week" },
  month: { en: "Month", nl: "Maand" },
  show: { en: "Show", nl: "Toon" },
  both: { en: "% + hours", nl: "% + uren" },
  hours: { en: "Hours", nl: "Uren" },
  pct: { en: "%", nl: "%" },
  person: { en: "Person", nl: "Persoon" },
  empty: { en: "No planned hours for named people in this period.", nl: "Geen geplande uren voor genoemde personen in deze periode." },
  total: { en: "Total", nl: "Totaal" },
  weekdays: { en: "weekday", nl: "werkdag" },
};
const tx = (k: keyof typeof TEXT, locale: Locale) => TEXT[k][locale];

/** Background by how full the period is: grey = free, green = well used, amber = full, red = over. */
function tone(pct: number | null, hours: number) {
  if (pct === null) return hours > 0 ? "bg-red-100 text-red-800" : "bg-slate-50 text-slate-300";
  if (hours === 0) return "bg-white text-slate-300";
  if (pct > 1.0001) return "bg-red-100 text-red-800 font-semibold";
  if (pct >= 0.9) return "bg-amber-100 text-amber-900";
  if (pct >= 0.5) return "bg-emerald-100 text-emerald-900";
  return "bg-sky-50 text-sky-900";
}

const fmt = (n: number) => String(Math.round(n * 10) / 10);

/**
 * Occupancy (bezettingsgraad) per person per day, week or month: hours planned on them, from every item
 * given, over their capacity. Used on the dashboard calendar (all proposals) and on an estimation's
 * Staffing tab (this proposal plus the others).
 */
export function OccupancyPanel({ items, team, locale }: { items: OccupancyItem[]; team: TeamState; locale: Locale }) {
  const now = new Date();
  const [period, setPeriod] = useState<OccupancyPeriod>("week");
  const [view, setView] = useState<"both" | "pct" | "hours">("both");
  const [year, setYear] = useState(now.getUTCFullYear());
  const [month, setMonth] = useState(now.getUTCMonth());
  const columns = occupancyColumns(period, year, month);
  const occupancy = computeOccupancy(items, period, columns);
  const rows = [...occupancy.entries()]
    .map(([personId, cells]) => ({ personId, cells, name: team.members.find((m) => m.id === personId)?.name ?? "?" }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const step = (delta: number) => {
    const d = new Date(Date.UTC(year, month + (period === "month" ? 6 * delta : delta), 1));
    setYear(d.getUTCFullYear());
    setMonth(d.getUTCMonth());
  };
  const monthLabel = new Date(Date.UTC(year, month, 1)).toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const colLabel = (c: { key: string; start: string }) =>
    period === "day" ? Number(c.key.slice(8, 10)) : period === "week" ? formatPlannedDate(c.start, locale).slice(0, 6) : new Date(c.start).toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", { month: "short", timeZone: "UTC" });

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm" data-testid="occupancy-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-brand-indigo">{tx("title", locale)}</h3>
        <div className="flex items-center gap-3">
          <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 text-xs">
            {(["day", "week", "month"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                data-testid={`occupancy-${p}`}
                className={`rounded px-2 py-0.5 ${period === p ? "bg-brand-indigo text-white" : "text-slate-600 hover:bg-slate-100"}`}
              >
                {tx(p, locale)}
              </button>
            ))}
          </div>
          <div className="inline-flex items-center rounded-md border border-slate-200 bg-white p-0.5 text-xs" title={tx("show", locale)}>
            {(["both", "pct", "hours"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                data-testid={`occupancy-view-${v}`}
                className={`rounded px-2 py-0.5 ${view === v ? "bg-brand-indigo text-white" : "text-slate-600 hover:bg-slate-100"}`}
              >
                {tx(v, locale)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 text-xs text-slate-600">
            <button type="button" onClick={() => step(-1)} aria-label="Previous" className="rounded p-1 hover:bg-slate-100">
              <ChevronLeft {...iconProps} size={14} />
            </button>
            <span className="min-w-[110px] text-center font-medium capitalize">{monthLabel}</span>
            <button type="button" onClick={() => step(1)} aria-label="Next" className="rounded p-1 hover:bg-slate-100">
              <ChevronRight {...iconProps} size={14} />
            </button>
          </div>
        </div>
      </div>
      <p className="mt-1 text-[11px] text-slate-400">{tx("intro", locale)}</p>
      {rows.length === 0 ? (
        <p className="mt-3 text-xs text-slate-500">{tx("empty", locale)}</p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-separate border-spacing-px text-[11px]">
            <thead>
              <tr>
                <th className="sticky left-0 bg-white px-1 py-0.5 text-left font-medium text-slate-500">{tx("person", locale)}</th>
                {columns.map((c) => (
                  <th key={c.key} className={`px-1 py-0.5 text-center font-medium ${c.capacity === 0 ? "text-slate-300" : "text-slate-500"}`}>
                    {colLabel(c)}
                  </th>
                ))}
                <th className="px-1 py-0.5 text-center font-medium text-slate-500">{tx("total", locale)}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const total = [...r.cells.values()].reduce((sum, c) => sum + c.hours, 0);
                const cap = columns.reduce((sum, c) => sum + c.capacity, 0);
                const totalPct = occupancyPct(total, cap);
                return (
                  <tr key={r.personId} data-testid="occupancy-row">
                    <td className="sticky left-0 whitespace-nowrap bg-white px-1 py-0.5 font-medium text-slate-700">{r.name}</td>
                    {columns.map((c) => {
                      const cell = r.cells.get(c.key);
                      const hours = cell?.hours ?? 0;
                      const pct = occupancyPct(hours, c.capacity);
                      return (
                        <td
                          key={c.key}
                          data-testid="occupancy-cell"
                          title={cell ? `${fmt(hours)} h${pct !== null ? ` / ${fmt(c.capacity)} h = ${Math.round(pct * 100)}%` : ""} - ${cell.sources.map((s) => `${s.label} ${fmt(s.hours)} h`).join(" + ")}` : undefined}
                          className={`min-w-[34px] rounded px-1 py-0.5 text-center ${tone(pct, hours)}`}
                        >
                          {hours > 0 && (
                            <>
                              {pct !== null && view !== "hours" && <div>{Math.round(pct * 100)}%</div>}
                              {(pct === null || view !== "pct") && <div className={view === "hours" ? "" : "text-[10px] opacity-70"}>{fmt(hours)}h</div>}
                            </>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-1 py-0.5 text-center text-slate-600" title={`${fmt(total)} h / ${fmt(cap)} h${totalPct !== null ? ` = ${Math.round(totalPct * 100)}%` : ""}`}>
                      {fmt(total)}h
                      {view !== "hours" && totalPct !== null && total > 0 && <div className="text-[10px] opacity-70">{Math.round(totalPct * 100)}%</div>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
