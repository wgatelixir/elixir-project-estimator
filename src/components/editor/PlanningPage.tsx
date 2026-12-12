"use client";

import { useMemo, useState } from "react";
import type { EstimationState, LineActivityType, Locale, LocalizedString, OpportunityPhase, StandardWorkstream } from "@/lib/types";
import { t, UI_STRINGS } from "@/lib/i18n";
import { ACTIVITY_LEGEND, ACTIVITY_STYLES, classifyActivity, type ActivityBand } from "@/lib/style";
import {
  addMonthsISO,
  addOccurrence,
  allOccurrences,
  formatPlannedDate,
  occurrenceDate,
  occurrenceEndDate,
  occurrenceSpan,
  occurrenceTopic,
  phaseGanttRanges,
  removeOccurrence,
  restoreOccurrence,
  setOccurrenceDate,
  setOccurrenceEndDate,
  setOccurrenceParentLink,
  setOccurrenceTopic,
  shiftOccurrence,
  todayISODate,
  workstreamGanttRows,
  type OccurrenceRef,
  type PlannedOccurrence,
  type RemovedOccurrenceData,
} from "@/lib/planning";
import { GroupCard } from "./GroupCard";
import { PlanningCalendar } from "./PlanningCalendar";
import { PlanningGantt } from "./PlanningGantt";
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Plus, RefreshCw, Search, Trash2, X, iconProps } from "@/components/ui/icons";

// Fixed pixel widths (not `auto`) for every column but Topic - each row (and
// the header) renders as its own independent CSS grid, so leaving a column's
// width to size itself from that row's own content alone would let it drift
// a few pixels from row to row; a shared fixed width keeps every row's
// columns lined up exactly, like a real table.
const ROW_GRID = "grid-cols-[128px_1fr_64px_340px_56px]";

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

/** One row in either the Unscheduled or Scheduled sessions table - same shape, just a different starting date value. */
function OccurrenceRow({
  occ,
  onChangeDate,
  onChangeTopic,
  onChangeEndDate,
  onAddOccurrence,
  onRemoveOccurrence,
  parentOptions,
  onChangeParentLink,
  locked,
  locale,
}: {
  occ: PlannedOccurrence;
  onChangeDate: (date: string | null) => void;
  onChangeTopic: (topic: string) => void;
  onChangeEndDate: (date: string | null) => void;
  onAddOccurrence: () => void;
  onRemoveOccurrence: () => void;
  /** Only non-null when this occurrence is linked to a parent with more than one occurrence - see parentOccurrenceOptions. */
  parentOptions: ParentOccurrenceOption[] | null;
  onChangeParentLink: (parentIndex: number) => void;
  locked: boolean;
  locale: Locale;
}) {
  const s = UI_STRINGS.planningPage;
  const style = ACTIVITY_STYLES[classifyActivity(occ.activity)];
  return (
    <div className={`grid ${ROW_GRID} items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50/80`}>
      <span className={`inline-flex max-w-full items-center truncate whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${style.badge}`}>
        {t(style.label, locale)}
      </span>
      <div className="min-w-0">
        <input
          value={occ.topic[locale]}
          onChange={(e) => onChangeTopic(e.target.value)}
          title={t(s.editTopicTitle, locale)}
          className="w-full rounded border border-transparent border-b-slate-200 bg-transparent px-1 py-0.5 text-sm text-brand-ink hover:border-slate-200 focus:border-brand-indigo focus:outline-none"
        />
        {parentOptions && (
          <select
            value={occ.parentOccurrenceIndex ?? 0}
            onChange={(e) => onChangeParentLink(Number(e.target.value))}
            title={t(s.linkedSessionTitle, locale)}
            className="mt-0.5 w-full max-w-full truncate rounded border-0 bg-transparent px-1 text-[11px] text-slate-500 focus:outline-none focus:ring-1 focus:ring-brand-indigo"
          >
            {parentOptions.map((opt) => (
              <option key={opt.index} value={opt.index}>
                {opt.label}
              </option>
            ))}
          </select>
        )}
      </div>
      <span className="whitespace-nowrap rounded-full bg-slate-100 px-1.5 py-0.5 text-center text-[11px] text-slate-500">
        {occ.occurrenceCount > 1
          ? t(s.occurrenceOf, locale)
              .replace("{index}", String(occ.occurrenceIndex + 1))
              .replace("{count}", String(occ.occurrenceCount))
          : "—"}
      </span>
      <div className="flex flex-wrap items-center gap-1 rounded-md border border-slate-200 bg-slate-50/60 px-1.5 py-1">
        <button
          type="button"
          onClick={() => onChangeDate(addMonthsISO(occ.date ?? todayISODate(), -1))}
          title={t(s.prevMonthTitle, locale)}
          className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-600"
        >
          <ChevronLeft {...iconProps} size={14} />
        </button>
        <input
          type="date"
          value={occ.date ?? ""}
          onChange={(e) => onChangeDate(e.target.value || null)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-sm"
        />
        <button
          type="button"
          onClick={() => onChangeDate(addMonthsISO(occ.date ?? todayISODate(), 1))}
          title={t(s.nextMonthTitle, locale)}
          className="rounded p-0.5 text-slate-400 hover:bg-white hover:text-slate-600"
        >
          <ChevronRight {...iconProps} size={14} />
        </button>
        <span className="text-xs text-slate-400">–</span>
        <input
          type="date"
          value={occ.endDate ?? ""}
          onChange={(e) => onChangeEndDate(e.target.value || null)}
          title={t(s.endDateTitle, locale)}
          className="rounded border border-slate-300 bg-white px-2 py-1 text-sm"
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
      <div className="flex items-center gap-0.5 border-l border-slate-100 pl-2">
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
  );
}

type SortField = "activity" | "topic" | "date";

function SortableHeader({
  field,
  label,
  sortField,
  sortDir,
  onSort,
}: {
  field: SortField;
  label: string;
  sortField: SortField;
  sortDir: "asc" | "desc";
  onSort: (field: SortField) => void;
}) {
  const active = sortField === field;
  return (
    <button
      type="button"
      onClick={() => onSort(field)}
      className={`flex items-center gap-0.5 text-left hover:text-slate-600 ${active ? "text-brand-indigo" : ""}`}
    >
      {label}
      {active && (sortDir === "asc" ? <ChevronUp size={11} strokeWidth={2} /> : <ChevronDown size={11} strokeWidth={2} />)}
    </button>
  );
}

function ColumnHeaderRow({
  locale,
  sortField,
  sortDir,
  onSort,
}: {
  locale: Locale;
  sortField: SortField;
  sortDir: "asc" | "desc";
  onSort: (field: SortField) => void;
}) {
  const s = UI_STRINGS.planningPage;
  return (
    <div className={`grid ${ROW_GRID} gap-3 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400`}>
      <SortableHeader field="activity" label={t(s.columnActivity, locale)} sortField={sortField} sortDir={sortDir} onSort={onSort} />
      <SortableHeader field="topic" label={t(s.columnTopic, locale)} sortField={sortField} sortDir={sortDir} onSort={onSort} />
      <span>{t(s.columnOccurrence, locale)}</span>
      <SortableHeader field="date" label={t(s.columnDate, locale)} sortField={sortField} sortDir={sortDir} onSort={onSort} />
      <span>{t(s.columnActions, locale)}</span>
    </div>
  );
}

/**
 * The Planning tab: schedule session occurrences on a calendar date (see
 * src/lib/planning.ts) and see the workstreams laid out as a Gantt chart
 * derived from those dates. Off by default (see EstimationState.planningEnabled,
 * toggled on Cover) - this page itself also offers the same toggle, so
 * turning it off doesn't require leaving the tab first.
 */
export function PlanningPage({
  data,
  onChangeWorkstream,
  onChangePlanningEnabled,
  opportunityPhase,
  closedWon,
  locale,
}: {
  data: EstimationState;
  onChangeWorkstream: (key: string, next: StandardWorkstream) => void;
  onChangePlanningEnabled: (enabled: boolean) => void;
  /** Adding/removing occurrences is locked once the deal is past these points - see `locked` below. */
  opportunityPhase: OpportunityPhase;
  closedWon: boolean;
  locale: Locale;
}) {
  const s = UI_STRINGS.planningPage;
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getUTCFullYear());
  const [viewMonth, setViewMonth] = useState(today.getUTCMonth());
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

  // Distinct workstreams/activity types actually present among all occurrences
  // (not just the filtered ones), in a stable order, so the filter pills
  // never move around or disappear as other filters narrow the lists.
  const availableWorkstreams = [...new Map(occurrences.map((o) => [o.wsKey, o.wsLabel])).entries()];
  const presentBands = new Set(occurrences.map((o) => classifyActivity(o.activity)));
  const availableBands = ACTIVITY_LEGEND.filter((band) => presentBands.has(band));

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
        cmp = (a.date ?? "9999-99-99").localeCompare(b.date ?? "9999-99-99");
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

  /** Splits a (already filtered + sorted) list into one group per workstream, in the same stable order as the filter pills - repeating the workstream name on every row isn't necessary once rows are grouped under it. */
  function groupByWorkstream(items: PlannedOccurrence[]): { wsKey: string; wsLabel: LocalizedString; items: PlannedOccurrence[] }[] {
    const byWs = new Map<string, PlannedOccurrence[]>();
    for (const occ of items) {
      const list = byWs.get(occ.wsKey) ?? [];
      list.push(occ);
      byWs.set(occ.wsKey, list);
    }
    return availableWorkstreams
      .map(([wsKey, wsLabel]) => ({ wsKey, wsLabel, items: byWs.get(wsKey) ?? [] }))
      .filter((group) => group.items.length > 0);
  }

  const filtered = occurrences.filter(matchesFilters);
  const unscheduledGroups = groupByWorkstream(filtered.filter((occ) => !occ.date).sort(compareOccurrences));
  const scheduledGroups = groupByWorkstream(filtered.filter((occ) => occ.date).sort(compareOccurrences));
  const hasActiveFilters = search.trim() !== "" || wsFilter.size > 0 || activityFilter.size > 0;
  const ganttRows = useMemo(() => workstreamGanttRows(data), [data]);
  const phaseRanges = useMemo(() => phaseGanttRanges(data), [data]);

  function assign(ref: OccurrenceRef, date: string | null) {
    const ws = data.standardWorkstreams.find((w) => w.key === ref.wsKey);
    if (!ws) return;
    onChangeWorkstream(ref.wsKey, setOccurrenceDate(ws, ref.itemId, ref.occurrenceIndex, date));
  }

  function renameTopic(ref: OccurrenceRef, topic: string) {
    const ws = data.standardWorkstreams.find((w) => w.key === ref.wsKey);
    if (!ws) return;
    onChangeWorkstream(ref.wsKey, setOccurrenceTopic(ws, ref.itemId, ref.occurrenceIndex, locale, topic));
  }

  function setEndDate(ref: OccurrenceRef, date: string | null) {
    const ws = data.standardWorkstreams.find((w) => w.key === ref.wsKey);
    if (!ws) return;
    onChangeWorkstream(ref.wsKey, setOccurrenceEndDate(ws, ref.itemId, ref.occurrenceIndex, date));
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
    const ws = data.standardWorkstreams.find((w) => w.key === ref.wsKey);
    if (!ws) return;
    onChangeWorkstream(ref.wsKey, shiftOccurrence(ws, ref.itemId, ref.occurrenceIndex, deltaDays));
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
      parentLinkOverride: item.occurrenceParentLinks?.[ref.occurrenceIndex] ?? null,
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
      <div className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-brand-indigo">{t(s.heading, locale)}</h2>
          <p className="mt-1 text-sm text-slate-500">{t(s.intro, locale)}</p>
        </div>
        <button onClick={() => onChangePlanningEnabled(false)} className="btn btn-secondary flex-shrink-0 text-xs">
          {t(s.disableButton, locale)}
        </button>
      </div>

      {removedHistory.length > 0 && (
        <GroupCard title={t(s.removedTitle, locale)} description={t(s.removedIntro, locale)}>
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
      >
        {unscheduledGroups.length === 0 ? (
          <p className="p-3 text-sm text-slate-400">
            {hasActiveFilters && occurrences.some((occ) => !occ.date) ? t(s.noFilterMatches, locale) : t(s.unscheduledEmpty, locale)}
          </p>
        ) : (
          <div>
            <ColumnHeaderRow locale={locale} sortField={sortField} sortDir={sortDir} onSort={toggleSort} />
            {unscheduledGroups.map((group) => (
              <div key={group.wsKey} className="border-t border-slate-100">
                <div className="bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600">
                  {t(group.wsLabel, locale)} <span className="font-normal text-slate-400">({group.items.length})</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {group.items.map((occ) => (
                    <OccurrenceRow
                      key={`${occ.itemId}-${occ.occurrenceIndex}`}
                      occ={occ}
                      onChangeDate={(date) => assign(occ, date)}
                      onChangeTopic={(topic) => renameTopic(occ, topic)}
                      onChangeEndDate={(date) => setEndDate(occ, date)}
                      parentOptions={parentOccurrenceOptions(occ)}
                      onChangeParentLink={(idx) => setParentLink(occ, idx)}
                      onAddOccurrence={() => addOcc(occ)}
                      onRemoveOccurrence={() => removeOcc(occ)}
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
      >
        {scheduledGroups.length === 0 ? (
          <p className="p-3 text-sm text-slate-400">
            {hasActiveFilters && occurrences.some((occ) => occ.date) ? t(s.noFilterMatches, locale) : t(s.scheduledEmpty, locale)}
          </p>
        ) : (
          <div>
            <ColumnHeaderRow locale={locale} sortField={sortField} sortDir={sortDir} onSort={toggleSort} />
            {scheduledGroups.map((group) => (
              <div key={group.wsKey} className="border-t border-slate-100">
                <div className="bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600">
                  {t(group.wsLabel, locale)} <span className="font-normal text-slate-400">({group.items.length})</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {group.items.map((occ) => (
                    <OccurrenceRow
                      key={`${occ.itemId}-${occ.occurrenceIndex}`}
                      occ={occ}
                      onChangeDate={(date) => assign(occ, date)}
                      onChangeTopic={(topic) => renameTopic(occ, topic)}
                      onChangeEndDate={(date) => setEndDate(occ, date)}
                      parentOptions={parentOccurrenceOptions(occ)}
                      onChangeParentLink={(idx) => setParentLink(occ, idx)}
                      onAddOccurrence={() => addOcc(occ)}
                      onRemoveOccurrence={() => removeOcc(occ)}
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

      <GroupCard title={t(s.calendarTitle, locale)} collapsible>
        <div className="p-3">
          <PlanningCalendar
            year={viewYear}
            month={viewMonth}
            occurrences={occurrences}
            onPrevMonth={prevMonth}
            onNextMonth={nextMonth}
            onUnschedule={(ref) => assign(ref, null)}
            onReschedule={(ref, date) => reschedule(ref, date)}
            locale={locale}
          />
        </div>
      </GroupCard>

      <GroupCard title={t(s.ganttTitle, locale)} description={t(s.ganttIntro, locale)} collapsible>
        <div className="p-3">
          <PlanningGantt rows={ganttRows} phaseRanges={phaseRanges} locale={locale} />
        </div>
      </GroupCard>
    </div>
  );
}
