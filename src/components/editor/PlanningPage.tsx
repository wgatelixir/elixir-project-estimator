"use client";

import { useEffect, useMemo, useState } from "react";
import type { Assignee, EstimationState, LineActivityType, Locale, LocalizedString, OpportunityPhase, StandardWorkstream, TeamState } from "@/lib/types";
import { t, UI_STRINGS } from "@/lib/i18n";
import { ACTIVITY_STYLES, CUSTOM_ACTIVITY_LEGEND, classifyActivity, type ActivityBand } from "@/lib/style";
import {
  addOccurrence,
  allOccurrences,
  formatMonthLabel,
  formatPlannedDate,
  occurrenceDate,
  occurrenceEndDate,
  occurrenceSpan,
  occurrenceTopic,
  phaseGanttRanges,
  removeOccurrence,
  restoreOccurrence,
  setOccurrencePartDate,
  confirmOccurrence,
  monthBounds,
  scheduleOccurrenceOn,
  isWeekendDate,
  WEEKEND_PLANNING_TEXT,
  setOccurrenceDate,
  setOccurrenceEndDate,
  setOccurrenceMonth,
  setOccurrenceParentLink,
  setOccurrenceAssignees,
  occurrenceAssignees,
  setOccurrenceTopic,
  shiftOccurrence,
  todayISODate,
  workstreamGanttRows,
  type OccurrenceRef,
  type PlannedOccurrence,
  type RemovedOccurrenceData,
} from "@/lib/planning";
import { AssigneePicker } from "./AssigneePicker";
import { AutoPlanCard } from "./AutoPlanCard";
import { GroupCard } from "./GroupCard";
import { PlanningCalendar } from "./PlanningCalendar";
import { DAY_OFF_TEXT } from "@/lib/availability";
import { useVacationPlanner } from "@/components/VacationPlanner";
import { useSchoolHolidays } from "@/components/SchoolHolidays";
import { findConflicts, findOverloads, matchesPeopleFilter, type OtherOccurrence } from "@/lib/otherPlanning";
import { personName } from "@/lib/teamUtils";
import { PlanningGantt } from "./PlanningGantt";
import { Calendar, CalendarOff, Check, TriangleAlert, ChevronDown, ChevronUp, Link2, Plus, RefreshCw, Search, Trash2, X, iconProps } from "@/components/ui/icons";

/** True when `occ`'s scheduled span (a single day, or a date range) covers `todayIso`. Unscheduled occurrences never do. */
function includesToday(occ: PlannedOccurrence, todayIso: string): boolean {
  if (!occ.date) return false;
  const span = occurrenceSpan(occ.date, occ.endDate);
  return span.start <= todayIso && todayIso <= span.end;
}

/**
 * Month + year picker for an occurrence that is known to happen "in January
 * 2027" but has no date yet - two plain selects instead of <input type="month">,
 * because Safari and Firefox on the desktop have no month input.
 */
function MonthPicker({ value, onChange, locale }: { value: string | null; onChange: (month: string | null) => void; locale: Locale }) {
  const s = UI_STRINGS.planningPage;
  // Everything is relative to today, never a fixed year: the list starts at the current year (a planned month in the past makes no sense for new planning) and an already saved year stays selectable.
  const nowYear = new Date().getUTCFullYear();
  // The year is shown (and can be changed) from the start, before a month is picked: it starts at the current year and is kept while a month is chosen.
  const [pendingYear, setPendingYear] = useState(String(nowYear));
  const [valueYear, selMonth] = value ? value.split("-") : ["", ""];
  const selYear = valueYear || pendingYear;
  const years = new Set<number>();
  for (let y = nowYear; y <= nowYear + 4; y++) years.add(y);
  years.add(Number(selYear));
  const monthName = (m: number) =>
    new Date(Date.UTC(2000, m - 1, 1)).toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", { month: "long", timeZone: "UTC" });
  const pad = (n: number) => String(n).padStart(2, "0");

  function change(nextYear: string, nextMonth: string) {
    setPendingYear(nextYear);
    if (!nextMonth) return onChange(null);
    onChange(`${nextYear}-${nextMonth}`);
  }

  return (
    <div className="flex flex-shrink-0 items-center gap-1 rounded-md border border-dashed border-amber-300 bg-amber-50/60 px-1.5 py-1">
      <select
        value={selMonth}
        onChange={(e) => change(selYear, e.target.value)}
        title={t(s.monthPickerMonthTitle, locale)}
        aria-label={t(s.monthPickerMonthTitle, locale)}
        className="rounded border border-slate-300 bg-white px-1 py-1 text-xs capitalize"
      >
        <option value="">{t(s.monthPickerNone, locale)}</option>
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
          <option key={m} value={pad(m)}>
            {monthName(m)}
          </option>
        ))}
      </select>
      <select
        value={selYear}
        onChange={(e) => change(e.target.value, selMonth)}
        title={t(s.monthPickerYearTitle, locale)}
        aria-label={t(s.monthPickerYearTitle, locale)}
        className="rounded border border-slate-300 bg-white px-1 py-1 text-xs"
      >
        {[...years].sort().map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
      </select>
    </div>
  );
}

/** One choice in the "linked session" dropdown - see parentOccurrenceOptions. */
interface ParentOccurrenceOption {
  index: number;
  label: string;
}

/**
 * One entry in the "Recently removed" list - everything restoreOccurrence
 * needs to put a removed occurrence back, plus display fields. Kept only in
 * this component's own state (not on the estimation itself), so it's a
 * best-effort undo: it doesn't survive a page reload, and if several
 * occurrences of the very same line are removed and re-added out of order,
 * a later restore can land at a slightly different position than the exact
 * original - see restoreOccurrence.
 */
interface RemovedEntry extends RemovedOccurrenceData {
  ref: OccurrenceRef;
  wsLabel: LocalizedString;
  activity: LineActivityType;
  /** Resolved, for display only - restoring uses topicOverride instead. */
  topic: LocalizedString;
}

const MAX_REMOVED_HISTORY = 10;

/**
 * One activity occurrence, shown as a self-contained card instead of a
 * spreadsheet row: badge + topic + date are the primary line everyone scans,
 * everything else (workstream, occurrence count, linked session) is
 * secondary detail underneath. The same card renders in both lists -
 * `variant` only changes which actions make sense (an unscheduled
 * occurrence has nothing to unschedule) and whether the workstream shows up
 * as its own tag (redundant once a list is already grouped by workstream).
 */
function OccurrenceCard({
  occ,
  variant,
  isToday,
  showWorkstreamTag,
  onChangeDate,
  onChangeTopic,
  onChangeEndDate,
  onChangeMonth,
  onAddOccurrence,
  onRemoveOccurrence,
  onUnschedule,
  onConfirm,
  parentOptions,
  onChangeParentLink,
  team,
  suggestions,
  onChangeAssignees,
  locked,
  locale,
}: {
  occ: PlannedOccurrence;
  variant: "unscheduled" | "scheduled";
  /** Highlights the card when today falls within its scheduled span - always false for an unscheduled occurrence. */
  isToday: boolean;
  /** Only meaningful for "scheduled" - the Unscheduled list is already grouped by workstream, so its own header already says this. */
  showWorkstreamTag: boolean;
  onChangeDate: (date: string | null) => void;
  onChangeTopic: (topic: string) => void;
  onChangeEndDate: (date: string | null) => void;
  /** Only used while the occurrence has no date: the month it should happen in. */
  onChangeMonth: (month: string | null) => void;
  onAddOccurrence: () => void;
  onRemoveOccurrence: () => void;
  /** Clears this occurrence's date, moving it back to Unscheduled - only offered on "scheduled" cards. */
  onUnschedule: () => void;
  /** Makes a proposed date firm - only offered while it is tentative. */
  onConfirm: () => void;
  /** Only non-null when this occurrence is linked to a parent with more than one occurrence - see parentOccurrenceOptions. */
  parentOptions: ParentOccurrenceOption[] | null;
  onChangeParentLink: (parentIndex: number) => void;
  team: TeamState;
  /** For a linked Preparation/Wrap-up: the people on its Session, offered as a pick-list. Empty for everything else. */
  suggestions: Assignee[];
  /** Who does this one occurrence - deliberately not blocked by `locked`: the people are usually picked after the deal is signed. */
  onChangeAssignees: (next: Assignee[]) => void;
  locked: boolean;
  locale: Locale;
}) {
  const s = UI_STRINGS.planningPage;
  const style = ACTIVITY_STYLES[classifyActivity(occ.activity)];
  // While only a month is planned, the date pickers are limited to that month so they open on it (a native date input otherwise opens on today and has to be paged to the right month). The end date is only bounded from below - a range may run into the next month.
  const bounds = !occ.date && occ.month ? monthBounds(occ.month) : null;
  const endMin = occ.date ?? bounds?.first;
  const hasMeta = occ.occurrenceCount > 1 || parentOptions !== null || (variant === "scheduled" && showWorkstreamTag) || isToday || occ.tentative;
  return (
    <div
      className={`rounded-lg border bg-white px-3 py-2.5 shadow-sm transition-colors hover:border-slate-300 ${
        isToday ? "border-brand-indigo/40 ring-1 ring-brand-indigo/15" : occ.tentative ? "border-dashed border-slate-400" : "border-slate-200"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className={`flex-shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${style.badge}`}>
          {t(style.label, locale)}
        </span>
        <input
          value={occ.topic[locale]}
          onChange={(e) => onChangeTopic(e.target.value)}
          title={t(s.editTopicTitle, locale)}
          className="min-w-[10ch] flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-sm font-medium text-brand-ink hover:border-slate-200 focus:border-brand-indigo focus:outline-none"
        />
        {!occ.date && <MonthPicker value={occ.month} onChange={onChangeMonth} locale={locale} />}
        <div className="flex flex-shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-50/60 px-1.5 py-1">
          <input
            type="date"
            value={occ.date ?? ""}
            min={bounds?.first}
            max={bounds?.last}
            onChange={(e) => onChangeDate(e.target.value || null)}
            className="rounded border border-slate-300 bg-white px-1.5 py-1 text-xs"
          />
          <span className="text-xs text-slate-300">–</span>
          <input
            type="date"
            value={occ.endDate ?? ""}
            min={endMin}
            onChange={(e) => onChangeEndDate(e.target.value || null)}
            title={t(s.endDateTitle, locale)}
            className="rounded border border-slate-300 bg-white px-1.5 py-1 text-xs"
          />
          {occ.endDate && (
            <button
              type="button"
              onClick={() => onChangeEndDate(null)}
              title={t(s.clearEndDateTitle, locale)}
              className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-brand-crimson"
            >
              <X {...iconProps} size={12} />
            </button>
          )}
        </div>
        <div className="flex flex-shrink-0 items-center gap-0.5 border-l border-slate-100 pl-2">
          {variant === "scheduled" && (
            <button
              type="button"
              onClick={onUnschedule}
              disabled={locked}
              title={locked ? t(s.lockedTitle, locale) : t(s.clearDateTitle, locale)}
              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-brand-crimson disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400"
            >
              <CalendarOff {...iconProps} size={14} />
            </button>
          )}
          <button
            type="button"
            onClick={onAddOccurrence}
            disabled={locked}
            title={locked ? t(s.lockedTitle, locale) : t(s.addOccurrenceTitle, locale)}
            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-brand-indigo disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400"
          >
            <Plus {...iconProps} size={14} />
          </button>
          <button
            type="button"
            onClick={onRemoveOccurrence}
            disabled={locked || occ.occurrenceCount <= 1}
            title={locked ? t(s.lockedTitle, locale) : t(s.removeOccurrenceTitle, locale)}
            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-brand-crimson disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400"
          >
            <Trash2 {...iconProps} size={14} />
          </button>
        </div>
      </div>
      {hasMeta && (
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
          {isToday && (
            <span className="rounded-full bg-brand-indigo/10 px-1.5 py-0.5 font-semibold text-brand-indigo">{t(s.today, locale)}</span>
          )}
          {occ.tentative && (
            <span className="flex items-center gap-1 rounded-full border border-dashed border-slate-400 px-1.5 py-px font-medium text-slate-600">
              {t(UI_STRINGS.autoPlan.tentativeTag, locale)}
              <button type="button" onClick={onConfirm} title={t(UI_STRINGS.autoPlan.confirmOne, locale)} aria-label={t(UI_STRINGS.autoPlan.confirmOne, locale)} className="rounded text-slate-400 hover:text-brand-indigo">
                <Check {...iconProps} size={12} />
              </button>
            </span>
          )}
          {variant === "scheduled" && showWorkstreamTag && <span className="font-medium">{t(occ.wsLabel, locale)}</span>}
          {occ.occurrenceCount > 1 && (
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-slate-500">
              {t(s.occurrenceOf, locale)
                .replace("{index}", String(occ.occurrenceIndex + 1))
                .replace("{count}", String(occ.occurrenceCount))}
            </span>
          )}
          {parentOptions && (
            <span className="flex items-center gap-1">
              <Link2 size={11} className="flex-shrink-0 text-slate-400" />
              <select
                value={occ.parentOccurrenceIndex ?? 0}
                onChange={(e) => onChangeParentLink(Number(e.target.value))}
                title={t(s.linkedSessionTitle, locale)}
                className="max-w-[220px] truncate rounded border-0 bg-transparent py-0 text-[11px] text-slate-500 focus:outline-none focus:ring-1 focus:ring-brand-indigo"
              >
                {parentOptions.map((opt) => (
                  <option key={opt.index} value={opt.index}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </span>
          )}
        </div>
      )}
      <div className="mt-1.5">
        <AssigneePicker team={team} value={occ.assignees} onChange={onChangeAssignees} peopleCount={occ.peopleCount} suggestions={suggestions} locale={locale} compact />
      </div>
    </div>
  );
}

type SortField = "activity" | "topic" | "date";

/**
 * The Planning tab: schedule session occurrences on a calendar date (see
 * src/lib/planning.ts) and see the workstreams laid out as a Gantt chart
 * derived from those dates. Off by default (see EstimationState.planningEnabled,
 * toggled on Cover) - this page itself also offers the same toggle, so
 * turning it off doesn't require leaving the tab first.
 */
export function PlanningPage({
  estimationId,
  data,
  onChangeWorkstream,
  onChangePlanning,
  onChangePlanningEnabled,
  onChangeGanttExpandedKeys,
  opportunityPhase,
  closedWon,
  team,
  onTeamChange,
  locale,
}: {
  /** This estimation's own id - left out of the "other proposals" overlay. */
  estimationId: string;
  data: EstimationState;
  onChangeWorkstream: (key: string, next: StandardWorkstream) => void;
  /** A planning change across all workstreams at once (the planning proposal). */
  onChangePlanning: (next: EstimationState) => void;
  onChangePlanningEnabled: (enabled: boolean) => void;
  onChangeGanttExpandedKeys: (next: string[]) => void;
  /** Adding/removing occurrences is locked once the deal is past these points - see `locked` below. */
  opportunityPhase: OpportunityPhase;
  closedWon: boolean;
  team: TeamState;
  /** Vacation planned on the calendar is saved on the Team member; this hands the updated team back to the editor. */
  onTeamChange: (team: TeamState) => void;
  locale: Locale;
}) {
  const s = UI_STRINGS.planningPage;
  const vacation = useVacationPlanner(team, onTeamChange, locale);
  const schoolHolidays = useSchoolHolidays(locale);
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getUTCFullYear());
  const [viewMonth, setViewMonth] = useState(today.getUTCMonth());
  const [weekendNotice, setWeekendNotice] = useState(false);
  const [removedHistory, setRemovedHistory] = useState<RemovedEntry[]>([]);
  const [search, setSearch] = useState("");
  // Empty set = no filter applied (show everything), same convention as the calendar's own activity filter.
  const [wsFilter, setWsFilter] = useState<Set<string>>(new Set());
  const [activityFilter, setActivityFilter] = useState<Set<ActivityBand>>(new Set());
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  // Once a deal has a signed contract in motion (or already won), the sessions
  // on it are a commitment, not a draft - adding/removing one here needs a
  // formal change, not a casual click. Dates can still move either way;
  // only the occurrence count itself is locked.
  const locked = opportunityPhase === "CONTRACT_SENT" || opportunityPhase === "CLOSED_WON" || closedWon;

  const occurrences = useMemo(() => allOccurrences(data), [data]);

  // The planning of the other estimations (read-only overlay on the calendar), fetched when this tab opens; "Refresh" fetches again.
  const [showOthers, setShowOthers] = useState(true);
  const [others, setOthers] = useState<OtherOccurrence[]>([]);
  const [othersStatus, setOthersStatus] = useState<"loading" | "ready" | "error">("loading");
  const [othersReload, setOthersReload] = useState(0);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/planning/others?exclude=${encodeURIComponent(estimationId)}`)
      .then((r) => (r.ok ? (r.json() as Promise<OtherOccurrence[]>) : Promise.reject(new Error(String(r.status)))))
      .then((list) => {
        if (cancelled) return;
        setOthers(list);
        setOthersStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setOthersStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [estimationId, othersReload]);
  const shownOthers = useMemo(() => (showOthers ? others : []), [showOthers, others]);
  const conflicts = useMemo(() => findConflicts(occurrences, shownOthers), [occurrences, shownOthers]);
  const overloads = useMemo(() => findOverloads(occurrences, shownOthers, team), [occurrences, shownOthers, team]);
  // Which people/role of the other proposals to draw ("" = everyone). Warnings above always use the full list.
  const [othersFilter, setOthersFilter] = useState("");
  const visibleOthers = useMemo(() => shownOthers.filter((o) => matchesPeopleFilter(o, othersFilter, team)), [shownOthers, othersFilter, team]);
  const monthKey = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;
  const othersThisMonth = visibleOthers.filter((o) => o.month === monthKey).length;

  // Distinct workstreams/activity types actually present among all occurrences
  // (not just the filtered ones), in a stable order, so the filter pills
  // never move around or disappear as other filters narrow the lists.
  const availableWorkstreams = [...new Map(occurrences.map((o) => [o.wsKey, o.wsLabel])).entries()];
  const presentBands = new Set(occurrences.map((o) => classifyActivity(o.activity)));
  const availableBands = CUSTOM_ACTIVITY_LEGEND.filter((band) => presentBands.has(band));

  function matchesFilters(occ: PlannedOccurrence): boolean {
    if (wsFilter.size > 0 && !wsFilter.has(occ.wsKey)) return false;
    if (activityFilter.size > 0 && !activityFilter.has(classifyActivity(occ.activity))) return false;
    if (search.trim()) {
      const needle = search.trim().toLowerCase();
      const haystack = `${t(occ.wsLabel, locale)} ${t(occ.topic, locale)}`.toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  }

  function compareOccurrences(a: PlannedOccurrence, b: PlannedOccurrence): number {
    let cmp = 0;
    switch (sortField) {
      case "activity":
        cmp = t(ACTIVITY_STYLES[classifyActivity(a.activity)].label, locale).localeCompare(
          t(ACTIVITY_STYLES[classifyActivity(b.activity)].label, locale)
        );
        break;
      case "topic":
        cmp = t(a.topic, locale).localeCompare(t(b.topic, locale));
        break;
      case "date":
        // Month-only occurrences sort after the dated ones of their month, nothing-known last.
        cmp = (a.date ?? (a.month ? `${a.month}-99` : "9999-99-99")).localeCompare(b.date ?? (b.month ? `${b.month}-99` : "9999-99-99"));
        break;
    }
    return sortDir === "asc" ? cmp : -cmp;
  }

  function toggleSort(field: SortField) {
    if (field === sortField) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  }

  function toggleWsFilter(wsKey: string) {
    setWsFilter((prev) => {
      const next = new Set(prev);
      if (next.has(wsKey)) next.delete(wsKey);
      else next.add(wsKey);
      return next;
    });
  }

  function toggleActivityFilter(band: ActivityBand) {
    setActivityFilter((prev) => {
      const next = new Set(prev);
      if (next.has(band)) next.delete(band);
      else next.add(band);
      return next;
    });
  }

  /** Splits a (already filtered + sorted) list into one group per workstream, in the same stable order as the filter pills - repeating the workstream name on every row isn't necessary once rows are grouped under it. Used for Unscheduled, where there's no date yet to group by instead. */
  function groupByWorkstream(items: PlannedOccurrence[]): { key: string; label: string; items: PlannedOccurrence[] }[] {
    const byWs = new Map<string, PlannedOccurrence[]>();
    for (const occ of items) {
      const list = byWs.get(occ.wsKey) ?? [];
      list.push(occ);
      byWs.set(occ.wsKey, list);
    }
    return availableWorkstreams
      .map(([wsKey, wsLabel]) => ({ key: wsKey, label: t(wsLabel, locale), items: byWs.get(wsKey) ?? [] }))
      .filter((group) => group.items.length > 0);
  }

  /**
   * Splits a (already filtered + sorted) list of scheduled occurrences into
   * one group per calendar month, earliest first - unlike Unscheduled,
   * what matters here is *when* things happen, not which workstream they
   * belong to (that's shown as a small tag on each card instead). Grouped
   * by the occurrence's own start date, even for a range that later crosses
   * into the next month.
   */
  function groupByMonth(items: PlannedOccurrence[]): { key: string; label: string; items: PlannedOccurrence[] }[] {
    const byMonth = new Map<string, PlannedOccurrence[]>();
    for (const occ of items) {
      // An occurrence planned only in a month counts as scheduled in that month.
      const monthKey = occ.date?.slice(0, 7) ?? occ.month;
      if (!monthKey) continue;
      const key = monthKey;
      const list = byMonth.get(key) ?? [];
      list.push(occ);
      byMonth.set(key, list);
    }
    return [...byMonth.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, items]) => ({ key, label: formatMonthLabel(`${key}-01`, locale), items }));
  }

  const todayIso = todayISODate();
  const filtered = occurrences.filter(matchesFilters);
  const unscheduledGroups = groupByWorkstream(filtered.filter((occ) => !occ.date && !occ.month).sort(compareOccurrences));
  const scheduledGroups = groupByMonth(filtered.filter((occ) => occ.date || occ.month).sort(compareOccurrences));
  const hasActiveFilters = search.trim() !== "" || wsFilter.size > 0 || activityFilter.size > 0;
  const ganttRows = useMemo(() => workstreamGanttRows(data), [data]);
  const phaseRanges = useMemo(() => phaseGanttRanges(data), [data]);

  /** Applies a date change; when it was refused (it would land on a weekend) the data stays and a notice says why. */
  function applyDates(ref: OccurrenceRef, change: (ws: StandardWorkstream) => StandardWorkstream, dates?: (string | null)[]) {
    const ws = data.standardWorkstreams.find((w) => w.key === ref.wsKey);
    if (!ws) return;
    const next = change(ws);
    if (next === ws) {
      // Unchanged data is a refusal when a weekend date was involved (a move has no single date: any refusal counts).
      if (!dates || dates.some((d) => d !== null && isWeekendDate(d))) setWeekendNotice(true);
      return;
    }
    setWeekendNotice(false);
    onChangeWorkstream(ref.wsKey, next);
  }

  function assign(ref: OccurrenceRef, date: string | null) {
    applyDates(ref, (ws) => setOccurrenceDate(ws, ref.itemId, ref.occurrenceIndex, date), [date]);
  }

  function confirmOcc(ref: OccurrenceRef) {
    const ws = data.standardWorkstreams.find((w) => w.key === ref.wsKey);
    if (ws) onChangeWorkstream(ref.wsKey, confirmOccurrence(ws, ref.itemId, ref.occurrenceIndex));
  }

  function assignMonth(ref: OccurrenceRef, month: string | null) {
    const ws = data.standardWorkstreams.find((w) => w.key === ref.wsKey);
    if (!ws) return;
    onChangeWorkstream(ref.wsKey, setOccurrenceMonth(ws, ref.itemId, ref.occurrenceIndex, month));
  }

  /** Dropping a month-only occurrence on a calendar day: gives it that date (and no stale end date). */
  function scheduleOn(ref: OccurrenceRef, date: string) {
    applyDates(ref, (ws) => scheduleOccurrenceOn(ws, ref.itemId, ref.occurrenceIndex, date), [date]);
  }

  /** Takes an occurrence off the planning completely: clears its date and also the month the date leaves behind. */
  function unscheduleFully(ref: OccurrenceRef) {
    const ws = data.standardWorkstreams.find((w) => w.key === ref.wsKey);
    if (!ws) return;
    const cleared = setOccurrenceMonth(setOccurrenceDate(ws, ref.itemId, ref.occurrenceIndex, null), ref.itemId, ref.occurrenceIndex, null);
    onChangeWorkstream(ref.wsKey, cleared);
  }

  function renameTopic(ref: OccurrenceRef, topic: string) {
    const ws = data.standardWorkstreams.find((w) => w.key === ref.wsKey);
    if (!ws) return;
    onChangeWorkstream(ref.wsKey, setOccurrenceTopic(ws, ref.itemId, ref.occurrenceIndex, locale, topic));
  }

  function assignOcc(ref: OccurrenceRef, list: Assignee[]) {
    const ws = data.standardWorkstreams.find((w) => w.key === ref.wsKey);
    if (!ws) return;
    onChangeWorkstream(ref.wsKey, setOccurrenceAssignees(ws, ref.itemId, ref.occurrenceIndex, list));
  }

  /** The people on the Session a Preparation/Wrap-up occurrence belongs to - so who prepares or writes up is chosen from them. */
  function sessionPeople(occ: PlannedOccurrence): Assignee[] {
    if (!occ.linkedTo) return [];
    const ws = data.standardWorkstreams.find((w) => w.key === occ.wsKey);
    const parent = ws?.items.find((it) => it.id === occ.linkedTo);
    return parent ? occurrenceAssignees(parent, occ.parentOccurrenceIndex ?? 0) : [];
  }

  function setEndDate(ref: OccurrenceRef, date: string | null) {
    applyDates(ref, (ws) => setOccurrenceEndDate(ws, ref.itemId, ref.occurrenceIndex, date), [date]);
  }

  /**
   * The choices for an occurrence's "linked session" dropdown (see
   * ParentOccurrenceOption) - null when this occurrence isn't linked to
   * anything, or its parent only has one occurrence (nothing to choose:
   * it's trivially linked to that one).
   */
  function parentOccurrenceOptions(occ: PlannedOccurrence): ParentOccurrenceOption[] | null {
    if (!occ.linkedTo) return null;
    const parentOccs = occurrences.filter((o) => o.itemId === occ.linkedTo).sort((a, b) => a.occurrenceIndex - b.occurrenceIndex);
    if (parentOccs.length <= 1) return null;
    return parentOccs.map((o) => ({
      index: o.occurrenceIndex,
      label: `${t(o.topic, locale)} (${o.occurrenceIndex + 1}/${o.occurrenceCount})${o.date ? " · " + formatPlannedDate(o.date, locale) : ""}`,
    }));
  }

  function setParentLink(ref: OccurrenceRef, parentIndex: number) {
    const ws = data.standardWorkstreams.find((w) => w.key === ref.wsKey);
    if (!ws) return;
    onChangeWorkstream(ref.wsKey, setOccurrenceParentLink(ws, ref.itemId, ref.occurrenceIndex, parentIndex));
  }

  /** Dragging a scheduled occurrence to a new day on the calendar - shifts its whole range by the same offset, unlike editing its date directly in the sessions list, where only the start itself changes. */
  function reschedule(ref: OccurrenceRef, deltaDays: number) {
    if (deltaDays === 0) return;
    applyDates(ref, (ws) => shiftOccurrence(ws, ref.itemId, ref.occurrenceIndex, deltaDays));
  }

  /** Dragging a continuation part (the 2nd, 3rd... day of a block of more than 8 hours) to another day moves only that part. */
  function movePart(ref: OccurrenceRef, partIndex: number, date: string) {
    applyDates(ref, (ws) => setOccurrencePartDate(ws, ref.itemId, ref.occurrenceIndex, partIndex, date), [date]);
  }

  function addOcc(ref: OccurrenceRef) {
    if (locked) return;
    const ws = data.standardWorkstreams.find((w) => w.key === ref.wsKey);
    if (!ws) return;
    onChangeWorkstream(ref.wsKey, addOccurrence(ws, ref.itemId));
  }

  function removeOcc(ref: OccurrenceRef) {
    if (locked) return;
    const ws = data.standardWorkstreams.find((w) => w.key === ref.wsKey);
    if (!ws) return;
    const item = ws.items.find((it) => it.id === ref.itemId);
    if (!item) return;
    const removed: RemovedEntry = {
      ref,
      wsLabel: ws.label,
      activity: item.activity,
      topic: occurrenceTopic(item, ref.occurrenceIndex),
      topicOverride: item.occurrenceTopics?.[ref.occurrenceIndex] ?? null,
      date: occurrenceDate(item, ref.occurrenceIndex),
      endDate: occurrenceEndDate(item, ref.occurrenceIndex),
      month: item.plannedMonths?.[ref.occurrenceIndex] ?? null,
      parentLinkOverride: item.occurrenceParentLinks?.[ref.occurrenceIndex] ?? null,
      assigneesOverride: item.occurrenceAssignees?.[ref.occurrenceIndex] ?? null,
      partDatesOverride: item.occurrencePartDates?.[ref.occurrenceIndex] ?? null,
      tentativeOverride: item.occurrenceTentative?.[ref.occurrenceIndex] ?? null,
    };
    setRemovedHistory((prev) => [removed, ...prev].slice(0, MAX_REMOVED_HISTORY));
    onChangeWorkstream(ref.wsKey, removeOccurrence(ws, ref.itemId, ref.occurrenceIndex));
  }

  function restoreRemoved(removed: RemovedEntry) {
    const ws = data.standardWorkstreams.find((w) => w.key === removed.ref.wsKey);
    if (!ws) return;
    onChangeWorkstream(removed.ref.wsKey, restoreOccurrence(ws, removed.ref.itemId, removed.ref.occurrenceIndex, removed));
    setRemovedHistory((prev) => prev.filter((r) => r !== removed));
  }

  function dismissRemoved(removed: RemovedEntry) {
    setRemovedHistory((prev) => prev.filter((r) => r !== removed));
  }

  function prevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }
  function nextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  if (!data.planningEnabled) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-8 text-center shadow-sm">
        <Calendar {...iconProps} size={32} className="mx-auto text-slate-300" />
        <h2 className="mt-3 text-base font-bold text-brand-indigo">{t(s.disabledTitle, locale)}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">{t(s.disabledBody, locale)}</p>
        <button onClick={() => onChangePlanningEnabled(true)} className="btn btn-primary mt-4">
          {t(s.enableButton, locale)}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="h-1 bg-rose-400" />
        <div className="flex items-start justify-between gap-3 p-4">
          <div>
            <h2 className="text-base font-bold text-brand-indigo">{t(s.heading, locale)}</h2>
            <p className="mt-1 text-sm text-slate-500">{t(s.intro, locale)}</p>
          </div>
          <button onClick={() => onChangePlanningEnabled(false)} className="btn btn-secondary flex-shrink-0 text-xs">
            {t(s.disableButton, locale)}
          </button>
        </div>
      </div>

      <AutoPlanCard
        data={data}
        others={others}
        othersStatus={othersStatus}
        team={team}
        onChange={onChangePlanning}
        onShowMonth={(date) => {
          setViewYear(Number(date.slice(0, 4)));
          setViewMonth(Number(date.slice(5, 7)) - 1);
        }}
        locale={locale}
      />

      {removedHistory.length > 0 && (
        <GroupCard title={t(s.removedTitle, locale)} description={t(s.removedIntro, locale)} tone="neutral">
          <div className="divide-y divide-slate-100">
            {removedHistory.map((removed, i) => {
              const style = ACTIVITY_STYLES[classifyActivity(removed.activity)];
              const span = removed.date ? occurrenceSpan(removed.date, removed.endDate) : null;
              const dateLabel = !span
                ? "—"
                : span.start === span.end
                  ? formatPlannedDate(span.start, locale)
                  : `${formatPlannedDate(span.start, locale)} – ${formatPlannedDate(span.end, locale)}`;
              return (
                <div key={`${removed.ref.itemId}-${removed.ref.occurrenceIndex}-${i}`} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="min-w-0 flex-shrink-0 truncate text-slate-600" title={t(removed.wsLabel, locale)}>
                    {t(removed.wsLabel, locale)}
                  </span>
                  <span className={`flex-shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${style.badge}`}>
                    {t(style.label, locale)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-brand-ink">{removed.topic[locale]}</span>
                  <span className="flex-shrink-0 whitespace-nowrap text-xs text-slate-400">{dateLabel}</span>
                  <div className="flex flex-shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => restoreRemoved(removed)}
                      disabled={locked}
                      title={locked ? t(s.lockedTitle, locale) : t(s.restoreRemovedTitle, locale)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-brand-indigo disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                    >
                      <RefreshCw {...iconProps} size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => dismissRemoved(removed)}
                      title={t(s.dismissRemovedTitle, locale)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    >
                      <X {...iconProps} size={14} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </GroupCard>
      )}

      {occurrences.length > 0 && (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={14} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t(s.searchPlaceholder, locale)}
                className="w-full rounded border border-slate-300 py-1.5 pl-7 pr-2 text-sm focus:border-brand-indigo focus:outline-none"
              />
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setWsFilter(new Set());
                  setActivityFilter(new Set());
                }}
                className="flex-shrink-0 whitespace-nowrap text-xs font-medium text-brand-indigo hover:underline"
              >
                {t(s.clearFiltersButton, locale)}
              </button>
            )}
          </div>
          {availableWorkstreams.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-slate-500">{t(s.filterWorkstreamLabel, locale)}</span>
              {availableWorkstreams.map(([wsKey, wsLabel]) => {
                const isActive = wsFilter.has(wsKey);
                return (
                  <button
                    key={wsKey}
                    type="button"
                    onClick={() => toggleWsFilter(wsKey)}
                    aria-pressed={isActive}
                    className={`rounded border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                      isActive
                        ? "border-brand-indigo bg-brand-indigo text-white"
                        : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    {t(wsLabel, locale)}
                  </button>
                );
              })}
            </div>
          )}
          {availableBands.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-slate-500">{t(s.filterActivityLabel, locale)}</span>
              {availableBands.map((band) => {
                const style = ACTIVITY_STYLES[band];
                const isActive = activityFilter.has(band);
                return (
                  <button
                    key={band}
                    type="button"
                    onClick={() => toggleActivityFilter(band)}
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
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-medium text-slate-500">{t(s.sortByLabel, locale)}</span>
            {(["date", "activity", "topic"] as const).map((field) => {
              const isActive = sortField === field;
              const label = field === "date" ? t(s.columnDate, locale) : field === "activity" ? t(s.columnActivity, locale) : t(s.columnTopic, locale);
              return (
                <button
                  key={field}
                  type="button"
                  onClick={() => toggleSort(field)}
                  aria-pressed={isActive}
                  className={`flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                    isActive
                      ? "border-brand-indigo bg-brand-indigo text-white"
                      : "border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:bg-slate-100"
                  }`}
                >
                  {label}
                  {isActive && (sortDir === "asc" ? <ChevronUp size={11} strokeWidth={2} /> : <ChevronDown size={11} strokeWidth={2} />)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <GroupCard
        title={t(s.unscheduledTitle, locale)}
        description={t(s.unscheduledIntro, locale)}
        right={
          unscheduledGroups.length > 0 ? (
            <span className="whitespace-nowrap text-xs font-medium text-slate-400">
              {unscheduledGroups.reduce((n, g) => n + g.items.length, 0)}
            </span>
          ) : undefined
        }
        collapsible
        id="planning.unscheduled"
        tone="amber"
      >
        {unscheduledGroups.length === 0 ? (
          <p className="p-3 text-sm text-slate-400">
            {hasActiveFilters && occurrences.some((occ) => !occ.date && !occ.month) ? t(s.noFilterMatches, locale) : t(s.unscheduledEmpty, locale)}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {unscheduledGroups.map((group) => (
              <div key={group.key}>
                <div className="bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600">
                  {group.label} <span className="font-normal text-slate-400">({group.items.length})</span>
                </div>
                <div className="space-y-2 bg-slate-50/30 p-2">
                  {group.items.map((occ) => (
                    <OccurrenceCard
                      key={`${occ.itemId}-${occ.occurrenceIndex}`}
                      occ={occ}
                      variant="unscheduled"
                      isToday={false}
                      showWorkstreamTag={false}
                      onChangeDate={(date) => assign(occ, date)}
                      onChangeTopic={(topic) => renameTopic(occ, topic)}
                      onChangeEndDate={(date) => setEndDate(occ, date)}
                      onChangeMonth={(month) => assignMonth(occ, month)}
                      parentOptions={parentOccurrenceOptions(occ)}
                      onChangeParentLink={(idx) => setParentLink(occ, idx)}
                      team={team}
                      suggestions={sessionPeople(occ)}
                      onChangeAssignees={(list) => assignOcc(occ, list)}
                      onAddOccurrence={() => addOcc(occ)}
                      onRemoveOccurrence={() => removeOcc(occ)}
                      onUnschedule={() => {}}
                      onConfirm={() => {}}
                      locked={locked}
                      locale={locale}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </GroupCard>

      <GroupCard
        title={t(s.scheduledTitle, locale)}
        description={t(s.scheduledIntro, locale)}
        right={
          scheduledGroups.length > 0 ? (
            <span className="whitespace-nowrap text-xs font-medium text-slate-400">
              {scheduledGroups.reduce((n, g) => n + g.items.length, 0)}
            </span>
          ) : undefined
        }
        collapsible
        id="planning.scheduled"
        tone="rose"
      >
        {scheduledGroups.length === 0 ? (
          <p className="p-3 text-sm text-slate-400">
            {hasActiveFilters && occurrences.some((occ) => occ.date || occ.month) ? t(s.noFilterMatches, locale) : t(s.scheduledEmpty, locale)}
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {scheduledGroups.map((group) => (
              <div key={group.key}>
                <div className={`bg-slate-50 px-3 py-1.5 text-xs font-semibold ${group.key === todayIso.slice(0, 7) ? "text-brand-indigo" : "text-slate-600"}`}>
                  {group.label} <span className="font-normal text-slate-400">({group.items.length})</span>
                </div>
                <div className="space-y-2 bg-slate-50/30 p-2">
                  {group.items.map((occ) => (
                    <OccurrenceCard
                      key={`${occ.itemId}-${occ.occurrenceIndex}`}
                      occ={occ}
                      variant="scheduled"
                      isToday={includesToday(occ, todayIso)}
                      showWorkstreamTag={availableWorkstreams.length > 1}
                      onChangeDate={(date) => assign(occ, date)}
                      onChangeTopic={(topic) => renameTopic(occ, topic)}
                      onChangeEndDate={(date) => setEndDate(occ, date)}
                      onChangeMonth={(month) => assignMonth(occ, month)}
                      parentOptions={parentOccurrenceOptions(occ)}
                      onChangeParentLink={(idx) => setParentLink(occ, idx)}
                      team={team}
                      suggestions={sessionPeople(occ)}
                      onChangeAssignees={(list) => assignOcc(occ, list)}
                      onAddOccurrence={() => addOcc(occ)}
                      onRemoveOccurrence={() => removeOcc(occ)}
                      onUnschedule={() => unscheduleFully(occ)}
                      onConfirm={() => confirmOcc(occ)}
                      locked={locked}
                      locale={locale}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </GroupCard>

      <GroupCard title={t(s.calendarTitle, locale)} collapsible id="planning.calendar" tone="rose">
        <div className="p-3">
          {weekendNotice && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-900" role="alert" data-testid="weekend-notice">
              <span>{t(WEEKEND_PLANNING_TEXT, locale)}</span>
              <button type="button" onClick={() => setWeekendNotice(false)} className="text-amber-700 hover:text-amber-900" aria-label="OK">
                <X size={12} />
              </button>
            </div>
          )}
          <div className="mb-3 space-y-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
              <label className="flex cursor-pointer items-center gap-1.5 font-medium">
                <input type="checkbox" checked={showOthers} onChange={(e) => setShowOthers(e.target.checked)} />
                {t(s.othersToggle, locale)}
              </label>
              {vacation.toolbar}
              {schoolHolidays.control}
              {showOthers && (
                <label className="flex items-center gap-1.5">
                  <span className="text-slate-500">{t(s.othersFilterLabel, locale)}</span>
                  <select
                    value={othersFilter}
                    onChange={(e) => setOthersFilter(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-1 py-0.5 text-xs"
                    data-testid="others-filter"
                  >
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
              )}
              {showOthers && othersStatus === "loading" && <span className="text-slate-400">{t(s.othersLoading, locale)}</span>}
              {showOthers && othersStatus === "error" && <span className="text-red-600">{t(s.othersError, locale)}</span>}
              {showOthers && othersStatus === "ready" && (
                <span className="text-slate-400">{t(s.othersCountThisMonth, locale).replace("{n}", String(othersThisMonth))}</span>
              )}
              {showOthers && (
                <button
                  type="button"
                  onClick={() => {
                    setOthersStatus("loading");
                    setOthersReload((n) => n + 1);
                  }}
                  className="flex items-center gap-1 text-slate-500 hover:text-brand-indigo"
                >
                  <RefreshCw size={12} /> {t(s.othersRefresh, locale)}
                </button>
              )}
            </div>
            {showOthers && (
              <p className="text-[11px] text-slate-400">
                {t(s.othersHint, locale)} {othersFilter && t(s.othersFilterHint, locale)}
              </p>
            )}
            {overloads.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" data-testid="planning-overloads">
                <div className="mb-1 flex items-center gap-1 font-semibold">
                  <TriangleAlert size={12} /> {t(s.overloadTitle, locale)}
                </div>
                <ul className="space-y-0.5">
                  {overloads.slice(0, 8).map((o) => (
                    <li key={`${o.day}-${o.personId}`}>
                      {t(o.reason ? s.overloadDayOff : s.overloadLine, locale)
                        .replace("{reason}", o.reason ? t(DAY_OFF_TEXT[o.reason], locale) : "")
                        .replace("{person}", personName(team, o.personId) ?? "?")
                        .replace("{total}", String(o.totalHours))
                        .replace("{date}", formatPlannedDate(o.day, locale))
                        .replace("{parts}", o.parts.map((p) => `${p.client ?? t(s.overloadThisProposal, locale)} ${p.hours} u`.replace(" u", locale === "nl" ? " u" : " h")).join(" + "))}
                    </li>
                  ))}
                </ul>
                {overloads.length > 8 && <div className="mt-0.5 opacity-70">{t(s.conflictsMore, locale).replace("{n}", String(overloads.length - 8))}</div>}
                <div className="mt-1 opacity-70">{t(s.overloadHint, locale)}</div>
              </div>
            )}
            {conflicts.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900" data-testid="planning-conflicts">
                <div className="mb-1 flex items-center gap-1 font-semibold">
                  <TriangleAlert size={12} /> {t(s.conflictsTitle, locale)}
                </div>
                <ul className="space-y-0.5">
                  {conflicts.slice(0, 8).map((c, i) => (
                    <li key={`${c.day}-${c.personId}-${c.own.itemId}-${c.own.occurrenceIndex}-${i}`}>
                      {t(s.conflictLine, locale)
                        .replace("{person}", personName(team, c.personId) ?? "?")
                        .replace("{client}", c.other.clientName)
                        .replace("{date}", formatPlannedDate(c.day, locale))
                        .replace("{other}", c.other.topic[locale])
                        .replace("{own}", c.own.topic[locale])}
                    </li>
                  ))}
                </ul>
                {conflicts.length > 8 && <div className="mt-0.5 opacity-70">{t(s.conflictsMore, locale).replace("{n}", String(conflicts.length - 8))}</div>}
              </div>
            )}
          </div>
          <PlanningCalendar
            year={viewYear}
            month={viewMonth}
            occurrences={occurrences}
            onPrevMonth={prevMonth}
            onNextMonth={nextMonth}
            onUnschedule={(ref) => unscheduleFully(ref)}
            onReschedule={(ref, date) => reschedule(ref, date)}
            onSchedule={(ref, date) => scheduleOn(ref, date)}
            onMovePart={(ref, partIndex, date) => movePart(ref, partIndex, date)}
            others={visibleOthers}
            conflicts={conflicts}
            overloads={overloads}
            team={team}
            vacation={vacation}
            schoolHolidays={schoolHolidays}
            locale={locale}
          />
        </div>
      </GroupCard>

      <GroupCard title={t(s.ganttTitle, locale)} description={t(s.ganttIntro, locale)} collapsible id="planning.gantt" tone="rose">
        <div className="p-3">
          <PlanningGantt
            rows={ganttRows}
            phaseRanges={phaseRanges}
            locale={locale}
            expandedKeys={data.ganttExpandedKeys ?? []}
            onToggleExpanded={(key) => {
              const current = data.ganttExpandedKeys ?? [];
              onChangeGanttExpandedKeys(
                current.includes(key) ? current.filter((k) => k !== key) : [...current, key]
              );
            }}
          />
        </div>
      </GroupCard>
    </div>
  );
}
