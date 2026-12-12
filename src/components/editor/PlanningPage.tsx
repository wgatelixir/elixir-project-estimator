"use client";

import { useMemo, useState } from "react";
import type { EstimationState, LineActivityType, Locale, LocalizedString, OpportunityPhase, StandardWorkstream } from "@/lib/types";
import { t, UI_STRINGS } from "@/lib/i18n";
import { ACTIVITY_STYLES, classifyActivity } from "@/lib/style";
import {
  addMonthsISO,
  addOccurrence,
  allOccurrences,
  formatPlannedDate,
  isSetupActivity,
  occurrenceDate,
  occurrenceEndDate,
  occurrenceSpan,
  occurrenceTopic,
  phaseGanttRanges,
  removeOccurrence,
  rescheduleOccurrence,
  restoreOccurrence,
  setOccurrenceDate,
  setOccurrenceEndDate,
  setOccurrenceTopic,
  todayISODate,
  workstreamGanttRows,
  type OccurrenceRef,
  type PlannedOccurrence,
  type RemovedOccurrenceData,
} from "@/lib/planning";
import { GroupCard } from "./GroupCard";
import { PlanningCalendar } from "./PlanningCalendar";
import { PlanningGantt } from "./PlanningGantt";
import { Calendar, ChevronLeft, ChevronRight, Plus, RefreshCw, Trash2, X, iconProps } from "@/components/ui/icons";

const ROW_GRID = "grid-cols-[1fr_auto_1fr_auto_auto_auto]";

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
  locked,
  locale,
}: {
  occ: PlannedOccurrence;
  onChangeDate: (date: string | null) => void;
  onChangeTopic: (topic: string) => void;
  onChangeEndDate: (date: string | null) => void;
  onAddOccurrence: () => void;
  onRemoveOccurrence: () => void;
  locked: boolean;
  locale: Locale;
}) {
  const s = UI_STRINGS.planningPage;
  const style = ACTIVITY_STYLES[classifyActivity(occ.activity)];
  const showDateRange = isSetupActivity(occ.activity);
  return (
    <div className={`grid ${ROW_GRID} items-center gap-3 px-3 py-2 text-sm`}>
      <span className="truncate text-slate-600" title={t(occ.wsLabel, locale)}>
        {t(occ.wsLabel, locale)}
      </span>
      <span className={`inline-flex items-center whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-medium ${style.badge}`}>
        {t(style.label, locale)}
      </span>
      <input
        value={occ.topic[locale]}
        onChange={(e) => onChangeTopic(e.target.value)}
        title={t(s.editTopicTitle, locale)}
        className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-sm text-brand-ink hover:border-slate-200 focus:border-brand-indigo focus:outline-none"
      />
      <span className="whitespace-nowrap text-xs text-slate-400">
        {occ.occurrenceCount > 1
          ? t(s.occurrenceOf, locale)
              .replace("{index}", String(occ.occurrenceIndex + 1))
              .replace("{count}", String(occ.occurrenceCount))
          : "—"}
      </span>
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => onChangeDate(addMonthsISO(occ.date ?? todayISODate(), -1))}
          title={t(s.prevMonthTitle, locale)}
          className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          <ChevronLeft {...iconProps} size={14} />
        </button>
        <input
          type="date"
          value={occ.date ?? ""}
          onChange={(e) => onChangeDate(e.target.value || null)}
          className="rounded border border-slate-300 px-2 py-1 text-sm"
        />
        <button
          type="button"
          onClick={() => onChangeDate(addMonthsISO(occ.date ?? todayISODate(), 1))}
          title={t(s.nextMonthTitle, locale)}
          className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
        >
          <ChevronRight {...iconProps} size={14} />
        </button>
        {showDateRange && (
          <>
            <span className="text-xs text-slate-400">–</span>
            <input
              type="date"
              value={occ.endDate ?? ""}
              onChange={(e) => onChangeEndDate(e.target.value || null)}
              title={t(s.endDateTitle, locale)}
              className="rounded border border-slate-300 px-2 py-1 text-sm"
            />
            {occ.endDate && (
              <button
                type="button"
                onClick={() => onChangeEndDate(null)}
                title={t(s.clearEndDateTitle, locale)}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-brand-crimson"
              >
                <X {...iconProps} size={12} />
              </button>
            )}
          </>
        )}
      </div>
      <div className="flex items-center gap-0.5">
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

function ColumnHeaderRow({ locale }: { locale: Locale }) {
  const s = UI_STRINGS.planningPage;
  return (
    <div className={`grid ${ROW_GRID} gap-3 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-400`}>
      <span>{t(s.columnWorkstream, locale)}</span>
      <span>{t(s.columnActivity, locale)}</span>
      <span>{t(s.columnTopic, locale)}</span>
      <span>{t(s.columnOccurrence, locale)}</span>
      <span>{t(s.columnDate, locale)}</span>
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

  // Once a deal has a signed contract in motion (or already won), the sessions
  // on it are a commitment, not a draft - adding/removing one here needs a
  // formal change, not a casual click. Dates can still move either way;
  // only the occurrence count itself is locked.
  const locked = opportunityPhase === "CONTRACT_SENT" || opportunityPhase === "CLOSED_WON" || closedWon;

  const occurrences = useMemo(() => allOccurrences(data), [data]);
  const unscheduled = occurrences.filter((occ) => !occ.date);
  const scheduled = occurrences
    .filter((occ) => occ.date)
    .sort((a, b) => (a.date! < b.date! ? -1 : a.date! > b.date! ? 1 : 0));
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

  /** Dragging a scheduled occurrence to a new day on the calendar - keeps its range's length, unlike editing its date directly in the sessions list. */
  function reschedule(ref: OccurrenceRef, date: string) {
    const ws = data.standardWorkstreams.find((w) => w.key === ref.wsKey);
    if (!ws) return;
    onChangeWorkstream(ref.wsKey, rescheduleOccurrence(ws, ref.itemId, ref.occurrenceIndex, date));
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

      <GroupCard title={t(s.unscheduledTitle, locale)} description={t(s.unscheduledIntro, locale)} collapsible>
        {unscheduled.length === 0 ? (
          <p className="p-3 text-sm text-slate-400">{t(s.unscheduledEmpty, locale)}</p>
        ) : (
          <div className="divide-y divide-slate-100">
            <ColumnHeaderRow locale={locale} />
            {unscheduled.map((occ) => (
              <OccurrenceRow
                key={`${occ.itemId}-${occ.occurrenceIndex}`}
                occ={occ}
                onChangeDate={(date) => assign(occ, date)}
                onChangeTopic={(topic) => renameTopic(occ, topic)}
                onChangeEndDate={(date) => setEndDate(occ, date)}
                onAddOccurrence={() => addOcc(occ)}
                onRemoveOccurrence={() => removeOcc(occ)}
                locked={locked}
                locale={locale}
              />
            ))}
          </div>
        )}
      </GroupCard>

      <GroupCard title={t(s.scheduledTitle, locale)} description={t(s.scheduledIntro, locale)} collapsible>
        {scheduled.length === 0 ? (
          <p className="p-3 text-sm text-slate-400">{t(s.scheduledEmpty, locale)}</p>
        ) : (
          <div className="divide-y divide-slate-100">
            <ColumnHeaderRow locale={locale} />
            {scheduled.map((occ) => (
              <OccurrenceRow
                key={`${occ.itemId}-${occ.occurrenceIndex}`}
                occ={occ}
                onChangeDate={(date) => assign(occ, date)}
                onChangeTopic={(topic) => renameTopic(occ, topic)}
                onChangeEndDate={(date) => setEndDate(occ, date)}
                onAddOccurrence={() => addOcc(occ)}
                onRemoveOccurrence={() => removeOcc(occ)}
                locked={locked}
                locale={locale}
              />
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
