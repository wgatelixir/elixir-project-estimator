"use client";

import { useEffect, useMemo, useState } from "react";
import type { EstimationSummary, TeamState } from "@/lib/types";
import { UI_STRINGS, t } from "@/lib/i18n";
import { personName, roleName } from "@/lib/teamUtils";
import { ACTIVITY_STYLES, OPPORTUNITY_PHASE_STYLES, classifyActivity } from "@/lib/style";
import { formatPlannedDate } from "@/lib/planning";
import {
  findOverloads,
  findPortfolioConflicts,
  matchesPeopleFilter,
  occurrenceDays,
  type OtherOccurrence,
} from "@/lib/otherPlanning";
import { buildMonthGrid } from "@/components/editor/PlanningCalendar";
import { ChevronLeft, ChevronRight, TriangleAlert, iconProps } from "@/components/ui/icons";

/** One colour per proposal, picked from its id so it stays the same between visits. Static class names (Tailwind needs them spelled out). */
const PROPOSAL_COLORS = [
  "border-sky-300 bg-sky-50 text-sky-900",
  "border-emerald-300 bg-emerald-50 text-emerald-900",
  "border-violet-300 bg-violet-50 text-violet-900",
  "border-rose-300 bg-rose-50 text-rose-900",
  "border-teal-300 bg-teal-50 text-teal-900",
  "border-indigo-300 bg-indigo-50 text-indigo-900",
  "border-orange-300 bg-orange-50 text-orange-900",
  "border-lime-300 bg-lime-50 text-lime-900",
];
function proposalColor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PROPOSAL_COLORS[h % PROPOSAL_COLORS.length];
}

const MAX_PER_DAY = 4;

/**
 * Dashboard calendar: the planning of every estimation (Planning switched on, not Closed lost) in one month
 * grid, one colour per proposal, so overlap is visible at a glance - plus the same double-booking and
 * more-than-8-hours-a-day warnings as on an estimation's own Planning tab, now across the whole portfolio.
 * Read-only; follows the dashboard search (`estimations` is the already-filtered list).
 */
export function PortfolioCalendar({ estimations }: { estimations: EstimationSummary[] }) {
  const s = UI_STRINGS.planningPage;
  const locale = "en" as const;
  const now = new Date();
  const [year, setYear] = useState(now.getUTCFullYear());
  const [month, setMonth] = useState(now.getUTCMonth());
  const [all, setAll] = useState<OtherOccurrence[]>([]);
  const [team, setTeam] = useState<TeamState>({ roles: [], members: [] });
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [filter, setFilter] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/planning/others").then((r) => (r.ok ? (r.json() as Promise<OtherOccurrence[]>) : Promise.reject(new Error(String(r.status))))),
      fetch("/api/team").then((r) => (r.ok ? (r.json() as Promise<TeamState>) : Promise.reject(new Error(String(r.status))))),
    ])
      .then(([occ, tm]) => {
        if (cancelled) return;
        setAll(occ);
        setTeam(tm);
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Follows the dashboard search: only the proposals in the (already filtered) list.
  const inList = useMemo(() => new Set(estimations.map((e) => e.id)), [estimations]);
  const occurrences = useMemo(() => all.filter((o) => inList.has(o.estimationId)), [all, inList]);
  const visible = useMemo(() => occurrences.filter((o) => matchesPeopleFilter(o, filter, team)), [occurrences, filter, team]);

  // Warnings always use everything in the list, not just the filtered blocks.
  const conflicts = useMemo(() => findPortfolioConflicts(occurrences), [occurrences]);
  const overloads = useMemo(() => findOverloads([], new Map(), occurrences), [occurrences]);

  const monthKey = `${year}-${String(month + 1).padStart(2, "0")}`;
  const cells = buildMonthGrid(year, month);
  const byDate = new Map<string, OtherOccurrence[]>();
  const monthOnly: OtherOccurrence[] = [];
  for (const o of visible) {
    if (!o.date) {
      if (o.month === monthKey) monthOnly.push(o);
      continue;
    }
    for (const d of occurrenceDays(o.date, o.endDate)) byDate.set(d, [...(byDate.get(d) ?? []), o]);
  }
  const conflictedOccs = new Set(conflicts.flatMap((c) => c.items));
  const overloadsByDay = new Map<string, typeof overloads>();
  for (const o of overloads) overloadsByDay.set(o.day, [...(overloadsByDay.get(o.day) ?? []), o]);
  const monthConflicts = conflicts.filter((c) => c.day.startsWith(monthKey));
  const monthOverloads = overloads.filter((o) => o.day.startsWith(monthKey));

  // Legend: the proposals that have something in this month.
  const proposalsThisMonth = [
    ...new Map(
      visible.filter((o) => o.month === monthKey || (o.date && occurrenceDays(o.date, o.endDate).some((d) => d.startsWith(monthKey)))).map((o) => [o.estimationId, o])
    ).values(),
  ];

  const who = (o: OtherOccurrence) => o.assignees.map((a) => personName(team, a.personId) ?? roleName(team, a.roleId)).filter((n): n is string => !!n);
  const title = (o: OtherOccurrence) =>
    [
      o.clientName + (o.projectName ? ` - ${o.projectName}` : ""),
      t(OPPORTUNITY_PHASE_STYLES[o.opportunityPhase].label, locale),
      t(o.wsLabel, locale),
      o.topic[locale],
      o.date ? (o.endDate && o.endDate !== o.date ? `${formatPlannedDate(o.date, locale)} – ${formatPlannedDate(o.endDate, locale)}` : formatPlannedDate(o.date, locale)) : o.month,
      who(o).join(", "),
    ]
      .filter(Boolean)
      .join(" · ");
  function chip(o: OtherOccurrence, key: string) {
    const style = ACTIVITY_STYLES[classifyActivity(o.activity)];
    const clash = conflictedOccs.has(o);
    const names = who(o);
    return (
      <a
        key={key}
        href={`/estimations/${o.estimationId}`}
        title={title(o)}
        className={`flex items-start gap-1 rounded border px-1 py-0.5 text-[10px] leading-snug hover:brightness-95 ${proposalColor(o.estimationId)} ${
          clash ? "ring-2 ring-amber-500" : ""
        }`}
      >
        <span className={`mt-[3px] h-1.5 w-1.5 flex-shrink-0 rounded-full ${OPPORTUNITY_PHASE_STYLES[o.opportunityPhase].dot}`} />
        <span className="min-w-0 whitespace-normal break-words">
          <span className="font-semibold">
            {clash && <TriangleAlert size={10} className="mr-0.5 inline text-amber-600" />}
            {o.clientName}
          </span>
          <span className="block">
            {t(style.label, locale)} · {o.topic[locale]}
          </span>
          {names.length > 0 && <span className="block opacity-70">{names.join(", ")}</span>}
        </span>
      </a>
    );
  }

  const monthLabel = new Date(Date.UTC(year, month, 1)).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const weekdays = t(s.weekdaysShort, locale).split(",");
  function step(delta: number) {
    const d = new Date(Date.UTC(year, month + delta, 1));
    setYear(d.getUTCFullYear());
    setMonth(d.getUTCMonth());
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600">
        <label className="flex items-center gap-1.5">
          <span className="text-slate-500">{t(s.othersFilterLabel, locale)}</span>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="rounded border border-slate-300 bg-white px-1 py-0.5 text-xs" data-testid="portfolio-filter">
            <option value="">{t(s.othersFilterEveryone, locale)}</option>
            <optgroup label={t(s.othersFilterRoles, locale)}>
              {team.roles.filter((r) => !r.archived).map((r) => (
                <option key={r.id} value={`role:${r.id}`}>
                  {r.name}
                </option>
              ))}
            </optgroup>
            <optgroup label={t(s.othersFilterPeople, locale)}>
              {team.members.filter((m) => !m.archived).map((m) => (
                <option key={m.id} value={`person:${m.id}`}>
                  {m.name}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        {status === "loading" && <span className="text-slate-400">Loading planning…</span>}
        {status === "error" && <span className="text-red-600">Could not load the planning.</span>}
        <span className="text-slate-400">
          Planning of every estimation with Planning switched on (not Closed lost). Same colour = same proposal; the dot is its opportunity phase. Tentative: early-phase proposals may never happen.
        </span>
      </div>

      {(monthConflicts.length > 0 || monthOverloads.length > 0) && (
        <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" data-testid="portfolio-warnings">
          <div className="mb-1 flex items-center gap-1 font-semibold">
            <TriangleAlert size={12} /> Overlap this month
          </div>
          <ul className="space-y-0.5">
            {monthConflicts.slice(0, 8).map((c) => (
              <li key={`c-${c.day}-${c.personId}`}>
                {personName(team, c.personId) ?? "?"} is planned in {new Set(c.items.map((i) => i.estimationId)).size} proposals on {formatPlannedDate(c.day, locale)}:{" "}
                {c.items.map((i) => `${i.clientName} (${i.topic.en})`).join(" + ")}
              </li>
            ))}
            {monthOverloads.slice(0, 8).map((o) => (
              <li key={`o-${o.day}-${o.personId}`}>
                {personName(team, o.personId) ?? "?"} has {o.totalHours} h planned on {formatPlannedDate(o.day, locale)}: {o.parts.map((p) => `${p.client ?? "?"} ${p.hours} h`).join(" + ")}
              </li>
            ))}
          </ul>
          {monthConflicts.length > 8 || monthOverloads.length > 8 ? <div className="mt-0.5 opacity-70">…and more</div> : null}
        </div>
      )}

      <div className="flex items-center justify-between px-1 pb-2">
        <button onClick={() => step(-1)} aria-label="Previous month" className="rounded p-1 text-slate-500 hover:bg-slate-100">
          <ChevronLeft {...iconProps} />
        </button>
        <div className="text-sm font-semibold text-brand-ink">{monthLabel}</div>
        <button onClick={() => step(1)} aria-label="Next month" className="rounded p-1 text-slate-500 hover:bg-slate-100">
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
          const day = byDate.get(cell.date) ?? [];
          const over = overloadsByDay.get(cell.date) ?? [];
          return (
            <div
              key={cell.date}
              className={`min-h-[84px] p-1 ${
                over.length > 0 ? "bg-amber-50 ring-1 ring-inset ring-amber-400" : cell.isToday ? "bg-brand-crimson/5 ring-1 ring-inset ring-brand-crimson/40" : cell.inMonth ? "bg-white" : "bg-slate-50/60"
              }`}
            >
              <div className="flex items-start justify-between gap-1">
                <div className="min-w-0 space-y-px">
                  {over.map((o) => (
                    <div key={o.personId} className="flex items-center gap-0.5 text-[10px] font-semibold leading-tight text-amber-700" title={o.parts.map((p) => `${p.client ?? "?"} ${p.hours} h`).join(" + ")} data-testid="portfolio-overload">
                      <TriangleAlert size={10} className="flex-shrink-0" />
                      <span className="truncate">
                        {personName(team, o.personId) ?? "?"} {o.totalHours}h
                      </span>
                    </div>
                  ))}
                </div>
                <div className={`text-[11px] ${cell.isToday ? "font-bold text-brand-crimson" : cell.inMonth ? "text-slate-500" : "text-slate-300"}`}>{Number(cell.date.slice(8, 10))}</div>
              </div>
              <div className="mt-0.5 space-y-0.5">
                {day.slice(0, MAX_PER_DAY).map((o, i) => chip(o, `${o.estimationId}-${i}-${o.topic.en}-${o.date}`))}
                {day.length > MAX_PER_DAY && (
                  <div className="px-1 text-[10px] text-slate-500" title={day.map(title).join("\n")}>
                    +{day.length - MAX_PER_DAY} more
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {monthOnly.length > 0 && (
        <div className="mt-2 rounded-lg border border-dashed border-slate-300 bg-slate-50/60 p-2">
          <div className="mb-1.5 text-[11px] font-semibold text-slate-600">Planned in this month, no exact date yet</div>
          <div className="flex flex-wrap gap-1.5">
            {monthOnly.map((o, i) => (
              <div key={`m-${o.estimationId}-${i}`} className="max-w-[260px]">
                {chip(o, `mc-${o.estimationId}-${i}`)}
              </div>
            ))}
          </div>
        </div>
      )}

      {status === "ready" && proposalsThisMonth.length === 0 && <p className="mt-2 text-xs text-slate-400">Nothing planned this month.</p>}
      {proposalsThisMonth.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5" data-testid="portfolio-legend">
          {proposalsThisMonth.map((o) => (
            <a key={o.estimationId} href={`/estimations/${o.estimationId}`} className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] hover:brightness-95 ${proposalColor(o.estimationId)}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${OPPORTUNITY_PHASE_STYLES[o.opportunityPhase].dot}`} />
              {o.clientName}
              {o.projectName ? ` - ${o.projectName}` : ""}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
