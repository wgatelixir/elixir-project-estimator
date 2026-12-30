"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { EstimationSummary, TeamState } from "@/lib/types";
import { UI_STRINGS, t } from "@/lib/i18n";
import { personName, roleName } from "@/lib/teamUtils";
import { ACTIVITY_STYLES, OPPORTUNITY_PHASE_STYLES, classifyActivity } from "@/lib/style";
import { WEEKEND_CELL_CLASS, WEEKEND_PLANNING_TEXT, addDaysISO, chipDays, formatPlannedDate, isWeekendDate, type ChipDay } from "@/lib/planning";
import { DAY_OFF_TEXT, companyDayOn, peopleOffOn } from "@/lib/availability";
import { publicHolidayOn } from "@/lib/holidays";
import { findOverloads, findPortfolioConflicts, matchesPeopleFilter, type OtherOccurrence } from "@/lib/otherPlanning";
import type { PlanningOccurrenceRequest } from "@/lib/planningOps";
import { applyOptimistic, daysBetween } from "@/lib/optimisticPlanning";
import { buildMonthGrid, hoursExplanation, hoursLabel, hoursNumber } from "@/components/editor/PlanningCalendar";
import { OccupancyPanel } from "@/components/OccupancyPanel";
import { OFF_CELL_CLASS, OffPills, useVacationPlanner, vacationCellClass } from "@/components/VacationPlanner";
import { SchoolHolidayTag, useSchoolHolidays } from "@/components/SchoolHolidays";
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
const DRAG_MIME = "application/x-portfolio-occurrence";

/** What is carried while a chip is dragged: which occurrence, which part of a split block, and from which day (null = from the strip/tray, not on a day yet). */
interface DragPayload {
  estimationId: string;
  wsKey: string;
  itemId: string;
  occurrenceIndex: number;
  partIndex: number;
  fromDate: string | null;
}

/**
 * Dashboard calendar: the planning of every estimation (Planning switched on, not Closed lost) in one month
 * grid, one colour per proposal, so overlap is visible at a glance - plus the same double-booking and
 * more-than-8-hours-a-day warnings as on an estimation's own Planning tab, now across the whole portfolio.
 * Chips can be dragged to another day to plan them from here: a block of more than 8 hours is split over
 * days and each continuation part moves on its own; "Plan from" lists the occurrences of one proposal that
 * have no date yet, to drop on a day. Only dates change. Follows the dashboard search (`estimations` is the
 * already-filtered list).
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
  const [clientFilter, setClientFilter] = useState("");
  const [planFrom, setPlanFrom] = useState("");
  const [dragOver, setDragOver] = useState<string | null>(null);
  const vacation = useVacationPlanner(team, setTeam, "en");
  const schoolHolidays = useSchoolHolidays("en");
  const [pendingCount, setPendingCount] = useState(0);
  const [opError, setOpError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  // Changes are sent one after the other (each reads and rewrites the same estimation), but the chip
  // moves on screen the moment it is dropped; the server's answer only replaces our guess when the queue is empty.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/planning/others?unscheduled=1").then((r) => (r.ok ? (r.json() as Promise<OtherOccurrence[]>) : Promise.reject(new Error(String(r.status))))),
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
  }, [reload]);

  /** Shows a planning change at once, then saves it; the server applies the same functions as the Planning tab. */
  function send(req: PlanningOccurrenceRequest) {
    setOpError(null);
    setAll((list) => applyOptimistic(list, req));
    pending.current += 1;
    setPendingCount(pending.current);
    queue.current = queue.current.then(async () => {
      try {
        const r = await fetch("/api/planning/occurrence", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(req) });
        if (!r.ok) {
          const body = (await r.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error === "weekend" ? "weekend" : String(r.status));
        }
        const { occurrences } = (await r.json()) as { occurrences: OtherOccurrence[] };
        pending.current -= 1;
        // Only the last answer in a burst is applied, so an earlier one never pulls a later drop back.
        if (pending.current === 0) setAll((list) => [...list.filter((o) => o.estimationId !== req.estimationId), ...occurrences]);
      } catch (err) {
        pending.current -= 1;
        setOpError(err instanceof Error && err.message === "weekend" ? WEEKEND_PLANNING_TEXT.en : "Could not save the change.");
        setReload((n) => n + 1); // back to what the server has
      } finally {
        setPendingCount(pending.current);
      }
    });
  }

  function handleDrop(e: React.DragEvent, date: string) {
    e.preventDefault();
    setDragOver(null);
    const raw = e.dataTransfer.getData(DRAG_MIME);
    if (!raw) return;
    const p = JSON.parse(raw) as DragPayload;
    if (isWeekendDate(date)) {
      setOpError(WEEKEND_PLANNING_TEXT.en);
      return;
    }
    const base = { estimationId: p.estimationId, wsKey: p.wsKey, itemId: p.itemId, occurrenceIndex: p.occurrenceIndex };
    if (p.fromDate === null) send({ ...base, op: "schedule", date });
    else if (p.partIndex > 0) send({ ...base, op: "movePart", partIndex: p.partIndex, date });
    else {
      const deltaDays = daysBetween(p.fromDate, date);
      if (deltaDays !== 0) {
        // A range moved so that its start or end lands on a weekend is refused too (the server checks the same).
        const occ = all.find((o) => o.estimationId === p.estimationId && o.itemId === p.itemId && o.occurrenceIndex === p.occurrenceIndex);
        const ends = occ ? [occ.date, occ.endDate].filter((d): d is string => !!d).map((d) => addDaysISO(d, deltaDays)) : [];
        if (ends.some(isWeekendDate)) {
          setOpError(WEEKEND_PLANNING_TEXT.en);
          return;
        }
        send({ ...base, op: "shift", deltaDays });
      }
    }
  }

  // Follows the dashboard search: only the proposals in the (already filtered) list.
  const inList = useMemo(() => new Set(estimations.map((e) => e.id)), [estimations]);
  const occurrences = useMemo(() => all.filter((o) => inList.has(o.estimationId)), [all, inList]);
  // Clients: every proposal of one company together (a client can have several projects/SOWs), matched on the name without case or spaces at the ends.
  const clientKey = (name: string) => name.trim().toLowerCase();
  const clients = useMemo(() => {
    const byKey = new Map<string, { key: string; name: string; proposals: Set<string> }>();
    for (const o of occurrences) {
      const key = clientKey(o.clientName);
      const entry = byKey.get(key) ?? { key, name: o.clientName.trim(), proposals: new Set<string>() };
      entry.proposals.add(o.estimationId);
      byKey.set(key, entry);
    }
    return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [occurrences]);
  const visible = useMemo(
    () => occurrences.filter((o) => matchesPeopleFilter(o, filter, team) && (!clientFilter || clientKey(o.clientName) === clientFilter)),
    [occurrences, filter, team, clientFilter]
  );

  // Warnings always use everything in the list, not just the filtered blocks.
  const conflicts = useMemo(() => findPortfolioConflicts(occurrences), [occurrences]);
  const overloads = useMemo(() => findOverloads([], occurrences, team), [occurrences, team]);

  const occupancies = useMemo(() => occurrences.map((o) => ({ label: o.clientName, assignees: o.assignees, dayHours: o.dayHours })), [occurrences]);
  const monthKey = `${year}-${String(month + 1).padStart(2, "0")}`;
  const cells = buildMonthGrid(year, month);
  const byDate = new Map<string, { o: OtherOccurrence; c: ChipDay }[]>();
  const monthOnly: OtherOccurrence[] = [];
  for (const o of visible) {
    if (!o.date) {
      if (o.month === monthKey) monthOnly.push(o);
      continue;
    }
    for (const c of chipDays(o)) byDate.set(c.day, [...(byDate.get(c.day) ?? []), { o, c }]);
  }
  // Nothing planned at all yet, for the proposal chosen under "Plan from".
  const tray = planFrom ? occurrences.filter((o) => o.estimationId === planFrom && !o.date && !o.month) : [];
  const conflictedOccs = new Set(conflicts.flatMap((c) => c.items));
  const overloadsByDay = new Map<string, typeof overloads>();
  for (const o of overloads) overloadsByDay.set(o.day, [...(overloadsByDay.get(o.day) ?? []), o]);
  const monthConflicts = conflicts.filter((c) => c.day.startsWith(monthKey));
  const monthOverloads = overloads.filter((o) => o.day.startsWith(monthKey));

  // Legend: the proposals that have something in this month.
  const proposalsThisMonth = [
    ...new Map(
      visible.filter((o) => o.month === monthKey || chipDays(o).some((c) => c.day.startsWith(monthKey))).map((o) => [o.estimationId, o])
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
      o.tentative ? t(UI_STRINGS.autoPlan.tentativeTag, locale) : null,
      who(o).join(", "),
    ]
      .filter(Boolean)
      .join(" · ");
  function chip(o: OtherOccurrence, key: string, c?: ChipDay) {
    const style = ACTIVITY_STYLES[classifyActivity(o.activity)];
    const clash = conflictedOccs.has(o);
    const names = who(o);
    const hours = c?.hours ?? o.slotHours;
    return (
      <a
        key={key}
        href={`/estimations/${o.estimationId}`}
        draggable
        onDragStart={(e) => {
          const payload: DragPayload = {
            estimationId: o.estimationId,
            wsKey: o.wsKey,
            itemId: o.itemId,
            occurrenceIndex: o.occurrenceIndex,
            partIndex: c?.partIndex ?? 0,
            fromDate: c ? c.day : null,
          };
          e.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload));
          e.dataTransfer.effectAllowed = "move";
        }}
        title={`${title(o)} · ${hoursLabel(hours, o.peopleCount)}${c && c.partCount > 1 ? ` · part ${c.partIndex + 1}/${c.partCount} (a block over 8 h is split over days; drag a part to move only it)` : ""}\n${hoursExplanation(hours, o.peopleCount, o.slotHours, c?.partIndex ?? 0, c?.partCount ?? 1, "en")}`}
        className={`flex items-start gap-1 rounded border px-1 py-0.5 text-[10px] leading-snug hover:brightness-95 ${proposalColor(o.estimationId)} ${o.tentative ? "border-dashed border-slate-500 opacity-80" : ""} ${
          clash ? "ring-2 ring-amber-500" : ""
        }`}
      >
        <span className={`mt-[3px] h-1.5 w-1.5 flex-shrink-0 rounded-full ${OPPORTUNITY_PHASE_STYLES[o.opportunityPhase].dot}`} />
        <span className="min-w-0 flex-1 whitespace-normal break-words">
          <span className="font-semibold">
            {clash && <TriangleAlert size={10} className="mr-0.5 inline text-amber-600" />}
            {clientFilter && o.projectName ? o.projectName : o.clientName}
          </span>
          <span className="block">
            {t(style.label, locale)}
            {c && c.partCount > 1 ? ` · ${c.partIndex + 1}/${c.partCount}` : ""} · {o.topic[locale]}
          </span>
          {o.tentative && <span className="block italic">{t(UI_STRINGS.autoPlan.tentativeTag, locale)}</span>}
          {names.length > 0 && <span className="block opacity-70">{names.join(", ")}</span>}
          <span
            className="block text-right text-[11px] font-bold tabular-nums leading-none"
            title={hoursExplanation(hours, o.peopleCount, o.slotHours, c?.partIndex ?? 0, c?.partCount ?? 1, "en")}
            data-testid="chip-hours"
          >
            {hoursNumber(hours, o.peopleCount)}
          </span>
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
    <div className="space-y-4">
    <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600">
        <label className="flex items-center gap-1.5">
          <span className="text-slate-500">Client</span>
          <select value={clientFilter} onChange={(e) => setClientFilter(e.target.value)} className="rounded border border-slate-300 bg-white px-1 py-0.5 text-xs" data-testid="portfolio-client">
            <option value="">All clients</option>
            {clients.map((c) => (
              <option key={c.key} value={c.key}>
                {c.name}
                {c.proposals.size > 1 ? ` (${c.proposals.size} proposals)` : ""}
              </option>
            ))}
          </select>
        </label>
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
        {vacation.toolbar}
        {schoolHolidays.control}
        {status === "loading" && <span className="text-slate-400">Loading planning…</span>}
        {status === "error" && <span className="text-red-600">Could not load the planning.</span>}
        <span className="text-slate-400">
          Planning of every estimation with Planning switched on (not Closed lost). Same colour = same proposal; the dot is its opportunity phase. Tentative: early-phase proposals may never happen. The number at the bottom right of a block is its hours per person.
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
                {personName(team, o.personId) ?? "?"} has {o.totalHours} h planned on {formatPlannedDate(o.day, locale)}{o.reason ? `, a day off (${DAY_OFF_TEXT[o.reason].en})` : ""}: {o.parts.map((p) => `${p.client ?? "?"} ${p.hours} h`).join(" + ")}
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
          const holiday = publicHolidayOn(cell.date);
          const off = peopleOffOn(cell.date, team);
          const company = companyDayOn(cell.date, team);
          return (
            <div
              key={cell.date}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(cell.date);
              }}
              onDragLeave={() => setDragOver((d) => (d === cell.date ? null : d))}
              onDrop={(e) => handleDrop(e, cell.date)}
              onClick={(e) => {
                if (vacation.active && !(e.target as HTMLElement).closest("a,button")) vacation.clickDay(cell.date);
              }}
              data-date={cell.date}
              data-vacation-marked={vacation.active && vacation.isMarked(cell.date) ? "1" : undefined}
              className={`min-h-[84px] p-1 ${isWeekendDate(cell.date) ? WEEKEND_CELL_CLASS : ""} ${vacationCellClass(vacation, cell.date)} ${
                dragOver === cell.date ? "bg-brand-indigo/10" : over.length > 0 ? "bg-amber-50 ring-1 ring-inset ring-amber-400" : cell.isToday ? "bg-brand-crimson/5 ring-1 ring-inset ring-brand-crimson/40" : cell.inMonth ? (holiday ? "bg-slate-100" : company ? "bg-indigo-50" : off.length > 0 ? OFF_CELL_CLASS : "bg-white") : "bg-slate-50/60"
              }`}
            >
              <div className="flex items-start justify-between gap-1">
                <div className="min-w-0 space-y-px">
                  {holiday && (
                    <div className="truncate text-[10px] font-medium text-slate-500" title={holiday.name.en} data-testid="day-holiday">
                      {holiday.name.en}
                    </div>
                  )}
                  {company && (
                    <div className="truncate rounded bg-indigo-200 px-1 py-px text-[10px] font-semibold leading-tight text-indigo-900" title={`${company.label} (company day)`} data-testid="day-company">
                      {company.label}
                    </div>
                  )}
                  <SchoolHolidayTag holiday={schoolHolidays.on(cell.date)} locale="en" />
                  <OffPills names={off} locale="en" />
                  {over.map((o) => (
                    <div key={o.personId} className="flex items-center gap-0.5 text-[10px] font-semibold leading-tight text-amber-700" title={o.parts.map((p) => `${p.client ?? "?"} ${p.hours} h`).join(" + ")} data-testid="portfolio-overload">
                      <TriangleAlert size={10} className="flex-shrink-0" />
                      <span className="truncate">
                        {personName(team, o.personId) ?? "?"} {o.totalHours}h{o.reason && ` · ${DAY_OFF_TEXT[o.reason].en}`}
                      </span>
                    </div>
                  ))}
                </div>
                <div className={`text-[11px] ${cell.isToday ? "font-bold text-brand-crimson" : cell.inMonth ? "text-slate-500" : "text-slate-300"}`}>{Number(cell.date.slice(8, 10))}</div>
              </div>
              <div className="mt-0.5 space-y-0.5">
                {day.slice(0, MAX_PER_DAY).map(({ o, c }, i) => chip(o, `${o.estimationId}-${i}-${o.topic.en}-${c.day}-${c.partIndex}`, c))}
                {day.length > MAX_PER_DAY && (
                  <div className="px-1 text-[10px] text-slate-500" title={day.map(({ o }) => title(o)).join("\n")}>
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
          <div className="mb-1.5 text-[11px] font-semibold text-slate-600">Planned in this month, no exact date yet - drag onto a day</div>
          <div className="flex flex-wrap gap-1.5">
            {monthOnly.map((o, i) => (
              <div key={`m-${o.estimationId}-${i}`} className="max-w-[260px]">
                {chip(o, `mc-${o.estimationId}-${i}`)}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 rounded-lg border border-dashed border-amber-300 bg-amber-50/50 p-2" data-testid="portfolio-tray">
        <label className="flex flex-wrap items-center gap-2 text-[11px] text-amber-900">
          <span className="font-semibold">Plan from:</span>
          <select value={planFrom} onChange={(e) => setPlanFrom(e.target.value)} className="rounded border border-amber-300 bg-white px-1 py-0.5 text-xs" data-testid="portfolio-plan-from">
            <option value="">- choose a proposal -</option>
            {estimations.map((e) => (
              <option key={e.id} value={e.id}>
                {e.clientName}
                {e.projectName ? ` - ${e.projectName}` : ""}
              </option>
            ))}
          </select>
          <span className="text-amber-800/70">
            Lists the activities of that proposal that have no date or month yet (Planning must be switched on in it); drag one onto a day. Dates only - hours and price never change.
          </span>
        </label>
        {planFrom && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {tray.length === 0 ? <span className="text-[11px] text-slate-500">Nothing left to plan for this proposal.</span> : null}
            {tray.map((o, i) => (
              <div key={`t-${o.itemId}-${o.occurrenceIndex}-${i}`} className="max-w-[260px]">
                {chip(o, `tc-${o.itemId}-${o.occurrenceIndex}`)}
              </div>
            ))}
          </div>
        )}
      </div>
      {(pendingCount > 0 || opError) && <p className={`mt-2 text-xs ${opError ? "text-red-600" : "text-slate-400"}`}>{opError ?? "Saving…"}</p>}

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
    <OccupancyPanel
      items={occupancies}
      team={team}
      locale="en"
      year={year}
      month={month}
      onMonthChange={(y, m) => {
        setYear(y);
        setMonth(m);
      }}
    />
    </div>
  );
}
