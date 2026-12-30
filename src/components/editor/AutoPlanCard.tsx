"use client";

import { useState } from "react";
import { UI_STRINGS, t } from "@/lib/i18n";
import { confirmProposal, countTentative, discardProposal, proposePlanning, type AutoPlanIssue, type AutoPlanResult } from "@/lib/autoPlan";
import { formatHours } from "@/lib/format";
import type { OtherOccurrence } from "@/lib/otherPlanning";
import { addDaysISO, formatPlannedDate, mondayOnOrBeforeISO, todayISODate } from "@/lib/planning";
import type { EstimationState, Locale, TeamState } from "@/lib/types";
import { Check, Sparkles, Trash2, TriangleAlert, iconProps } from "@/components/ui/icons";
import { GroupCard } from "./GroupCard";

const MAX_ISSUES = 5;

/**
 * Lets the app work out a planning for everything without a date (src/lib/autoPlan.ts) and put it on the
 * calendar as tentative. Making a new proposal replaces the previous one; confirmed dates always stay.
 */
export function AutoPlanCard({
  data,
  others,
  othersStatus,
  team,
  onChange,
  onShowMonth,
  locale,
}: {
  data: EstimationState;
  /** The planning of the other estimations, so nobody is booked twice. */
  others: OtherOccurrence[];
  othersStatus: "loading" | "ready" | "error";
  team: TeamState;
  onChange: (next: EstimationState) => void;
  /** Turns the calendar to the month of this date. */
  onShowMonth: (date: string) => void;
  locale: Locale;
}) {
  const s = UI_STRINGS.autoPlan;
  const [startDate, setStartDate] = useState(() => addDaysISO(mondayOnOrBeforeISO(todayISODate()), 7));
  const [sessionsPerWeek, setSessionsPerWeek] = useState(3);
  const [hoursPerDay, setHoursPerDay] = useState(6);
  const [othersScope, setOthersScope] = useState<"all" | "won">("all");
  const [result, setResult] = useState<Omit<AutoPlanResult, "data"> | null>(null);
  const tentative = countTentative(data);

  function propose() {
    const counted = othersScope === "all" ? others : others.filter((o) => o.closedWon || o.opportunityPhase === "CLOSED_WON");
    const { data: next, ...summary } = proposePlanning(data, counted, team, { startDate, sessionsPerWeek, hoursPerDay });
    onChange(next);
    setResult(summary);
    if (summary.start) onShowMonth(summary.start);
  }

  const field = "rounded border border-slate-300 bg-white px-2 py-1 text-sm focus:border-brand-indigo focus:outline-none";
  const label = "flex flex-col gap-1 text-xs font-medium text-slate-600";
  const issues = (text: string, list: AutoPlanIssue[]) =>
    list.length > 0 && (
      <li>
        {text}{" "}
        {list
          .slice(0, MAX_ISSUES)
          .map((i) => `${i.topic[locale]} (${i.wsLabel[locale]})`)
          .join(", ")}
        {list.length > MAX_ISSUES && ` ${t(s.more, locale).replace("{n}", String(list.length - MAX_ISSUES))}`}
      </li>
    );
  const hasWarnings = result && (result.withoutPerson > 0 || result.unplaced.length > 0 || result.tooEarly.length > 0 || result.afterMonth.length > 0);

  return (
    <GroupCard title={t(s.title, locale)} description={t(s.intro, locale)} collapsible id="planning.autoPlan" tone="indigo">
      <div className="space-y-3 p-3">
        <div className="flex flex-wrap items-end gap-3">
          <label className={label}>
            {t(s.startDate, locale)}
            <input type="date" value={startDate} min={todayISODate()} onChange={(e) => setStartDate(e.target.value)} className={field} />
          </label>
          <label className={label}>
            {t(s.sessionsPerWeek, locale)}
            <select value={sessionsPerWeek} onChange={(e) => setSessionsPerWeek(Number(e.target.value))} className={field}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            {t(s.hoursPerDay, locale)}
            <select value={hoursPerDay} onChange={(e) => setHoursPerDay(Number(e.target.value))} className={field}>
              {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className={label}>
            {t(s.othersScope, locale)}
            <select value={othersScope} onChange={(e) => setOthersScope(e.target.value as "all" | "won")} className={field}>
              <option value="all">{t(s.othersAll, locale)}</option>
              <option value="won">{t(s.othersWon, locale)}</option>
            </select>
          </label>
          <button type="button" onClick={propose} disabled={!startDate || othersStatus !== "ready"} className="btn btn-primary">
            <Sparkles {...iconProps} />
            {t(tentative > 0 ? s.proposeAgain : s.propose, locale)}
          </button>
        </div>
        {othersStatus !== "ready" && (
          <p className={`text-xs ${othersStatus === "error" ? "text-red-600" : "text-slate-400"}`}>{t(othersStatus === "error" ? s.othersError : s.othersLoading, locale)}</p>
        )}

        {tentative > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-brand-indigo/40 bg-brand-indigo/[0.03] px-3 py-2 text-sm" data-testid="auto-plan-tentative">
            <span className="mr-auto text-slate-600">{t(tentative === 1 ? s.tentativeOne : s.tentativeCount, locale).replace("{n}", String(tentative))}</span>
            <button
              type="button"
              onClick={() => {
                onChange(discardProposal(data));
                setResult(null);
              }}
              className="btn btn-sm btn-secondary"
            >
              <Trash2 {...iconProps} size={14} />
              {t(s.discard, locale)}
            </button>
            <button type="button" onClick={() => onChange(confirmProposal(data))} className="btn btn-sm btn-secondary">
              <Check {...iconProps} size={14} />
              {t(s.confirmAll, locale)}
            </button>
          </div>
        )}

        {result && (
          <div className="space-y-2 text-sm" data-testid="auto-plan-result">
            <p className="font-medium text-brand-ink">
              {result.placed > 0
                ? t(s.resultPlaced, locale)
                    .replace("{n}", String(result.placed))
                    .replace("{start}", formatPlannedDate(result.start!, locale))
                    .replace("{end}", formatPlannedDate(result.end!, locale))
                : t(s.resultNothing, locale)}
            </p>
            {hasWarnings && (
              <div className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                <TriangleAlert size={14} className="mt-px flex-shrink-0" />
                <ul className="space-y-0.5">
                  {result.withoutPerson > 0 && <li>{t(s.withoutPerson, locale).replace("{n}", String(result.withoutPerson))}</li>}
                  {issues(t(s.unplaced, locale), result.unplaced)}
                  {issues(t(s.tooEarly, locale), result.tooEarly)}
                  {issues(t(s.afterMonth, locale), result.afterMonth)}
                </ul>
              </div>
            )}
            {(result.riskBufferHours > 0 || result.spreadLines > 0) && (
              <p className="text-xs text-slate-500">
                {result.riskBufferHours > 0 && t(s.riskBuffer, locale).replace("{h}", formatHours(result.riskBufferHours, locale))}{" "}
                {result.spreadLines > 0 && t(s.spreadLines, locale).replace("{n}", String(result.spreadLines))}
              </p>
            )}
          </div>
        )}
        <p className="text-xs text-slate-400">{t(s.limits, locale)}</p>
      </div>
    </GroupCard>
  );
}
