"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { EstimationState, Locale, TeamState } from "@/lib/types";
import { t, UI_STRINGS } from "@/lib/i18n";
import { formatHours } from "@/lib/format";
import { computeCapacity, HOURS_PER_DAY, type CapacityRow } from "@/lib/capacity";
import { DAY_OFF_TEXT } from "@/lib/availability";
import { allOccurrences, formatMonthLabel, formatPlannedDate } from "@/lib/planning";
import type { OtherOccurrence } from "@/lib/otherPlanning";
import { OccupancyPanel } from "@/components/OccupancyPanel";
import { personName, roleName } from "@/lib/teamUtils";
import { ACTIVITY_STYLES, classifyActivity } from "@/lib/style";
import { GroupCard } from "./GroupCard";
import { ChevronDown, ChevronRight, iconProps } from "@/components/ui/icons";

/**
 * The "Staffing" (Bezetting) tab: hours per role and per person, from the
 * estimation's own assignments - see src/lib/capacity.ts for how the hours
 * are worked out. Read-only: assigning people happens on the Planning tab or
 * in the activity's own editor; this just shows what that adds up to.
 */
export function CapacityPanel({ estimationId, data, team, locale }: { estimationId: string; data: EstimationState; team: TeamState; locale: Locale }) {
  const s = UI_STRINGS.capacityPanel;
  const report = useMemo(() => computeCapacity(data, team), [data, team]);

  // Occupancy per person counts this proposal and every other one, so a person's week is the whole week.
  const [others, setOthers] = useState<OtherOccurrence[]>([]);
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/planning/others?exclude=${encodeURIComponent(estimationId)}`)
      .then((r) => (r.ok ? (r.json() as Promise<OtherOccurrence[]>) : []))
      .then((list) => {
        if (!cancelled) setOthers(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [estimationId]);
  const occupancyItems = useMemo(
    () => [
      ...allOccurrences(data).map((o) => ({ label: t(UI_STRINGS.capacityPanel.thisProposal, locale), assignees: o.assignees, dayHours: o.dayHours })),
      ...others.map((o) => ({ label: o.clientName, assignees: o.assignees, dayHours: o.dayHours })),
    ],
    [data, others, locale]
  );
  const hrs = (n: number) => formatHours(Math.round(n * 100) / 100, locale);
  const empty = report.persons.length === 0 && report.roles.length === 0;
  const noTeam = team.roles.length === 0 && team.members.length === 0;

  const kpis: { label: string; value: string; tone?: "warn" | "bad" }[] = [
    { label: t(s.kpiLineHours, locale), value: hrs(report.lineHours) },
    { label: t(s.kpiAssigned, locale), value: hrs(report.assignedHours) },
    { label: t(s.kpiUnassigned, locale), value: hrs(report.unassignedHours), tone: report.unassignedHours > 0 ? "warn" : undefined },
    { label: t(s.kpiPm, locale), value: hrs(report.pmPercentHours) },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="text-lg font-semibold text-brand-ink">{t(s.heading, locale)}</h2>
          <Link href="/team" className="text-xs font-medium text-brand-indigo hover:underline">
            {t(s.manage, locale)}
          </Link>
        </div>
        <p className="mt-1 text-sm text-slate-600">{t(s.intro, locale)}</p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {kpis.map((k) => (
            <div key={k.label} className="rounded-md border border-slate-200 bg-slate-50/60 px-3 py-2">
              <div className="text-[11px] text-slate-500">{k.label}</div>
              <div className={`text-lg font-semibold tabular-nums ${k.tone === "warn" ? "text-amber-600" : "text-brand-ink"}`}>{k.value}</div>
            </div>
          ))}
        </div>
        {report.pmPercentHours > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            {report.projectManagers.length > 0
              ? t(s.pmNamed, locale)
                  .replace(
                    "{names}",
                    report.projectManagers
                      .map((pm) => [personName(team, pm.personId) ?? (pm.personId ? t(s.removed, locale) : null), roleName(team, pm.roleId) ? `(${roleName(team, pm.roleId)})` : null].filter(Boolean).join(" "))
                      .join(", ")
                  )
                  .replace("{hours}", hrs(report.pmPercentHours))
              : t(s.pmNobody, locale)}{" "}
            {t(s.pmNote, locale)}
          </p>
        )}
      </div>

      {(report.overbooked.length > 0 || report.overAssignedHours > 0) && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <div className="mb-1 font-semibold">{t(s.warningsTitle, locale)}</div>
          <ul className="list-disc space-y-0.5 pl-5">
            {report.overbooked.map((o) => (
              <li key={`${o.personId}-${o.date}`}>
                {t(o.reason ? s.overbookedOff : s.overbooked, locale)
                  .replace("{name}", personName(team, o.personId) ?? t(s.removed, locale))
                  .replace("{hours}", hrs(o.hours))
                  .replace("{date}", formatPlannedDate(o.date, locale))
                  .replace("{reason}", o.reason ? t(DAY_OFF_TEXT[o.reason], locale) : "")
                  .replace("{limit}", hrs(HOURS_PER_DAY))}
              </li>
            ))}
            {report.overAssignedHours > 0 && <li>{t(s.overAssigned, locale).replace("{hours}", hrs(report.overAssignedHours))}</li>}
          </ul>
        </div>
      )}

      {empty ? (
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500 shadow-sm">
          {noTeam ? t(s.emptyTeam, locale) : t(s.empty, locale)}
        </div>
      ) : (
        <>
          <CapacityTable
            title={t(s.byRole, locale)}
            rows={report.roles}
            months={report.months}
            nameOf={(r) => (r.kind === "unassigned" ? t(s.unassigned, locale) : r.kind === "incomplete" ? t(s.personNoRole, locale) : (roleName(team, r.id) ?? t(s.removed, locale)))}
            subOf={() => null}
            hrs={hrs}
            locale={locale}
          />
          <CapacityTable
            title={t(s.byPerson, locale)}
            rows={report.persons}
            months={report.months}
            nameOf={(r) => (r.kind === "unassigned" ? t(s.unassigned, locale) : r.kind === "incomplete" ? t(s.roleNoName, locale) : (personName(team, r.id) ?? t(s.removed, locale)))}
            subOf={(r) => (r.kind === "entry" ? roleName(team, team.members.find((m) => m.id === r.id)?.roleId) : null)}
            hrs={hrs}
            locale={locale}
          />
        </>
      )}
      <OccupancyPanel items={occupancyItems} team={team} locale={locale} />
      <p className="px-1 text-xs text-slate-500">{t(s.footnote, locale)}</p>
    </div>
  );
}

function CapacityTable({
  title,
  rows,
  months,
  nameOf,
  subOf,
  hrs,
  locale,
}: {
  title: string;
  rows: CapacityRow[];
  months: string[];
  nameOf: (row: CapacityRow) => string;
  subOf: (row: CapacityRow) => string | null;
  hrs: (n: number) => string;
  locale: Locale;
}) {
  const s = UI_STRINGS.capacityPanel;
  const [open, setOpen] = useState<Set<string>>(new Set());
  const hasUnscheduled = rows.some((r) => r.unscheduledHours > 0);
  const colCount = 3 + months.length + (hasUnscheduled ? 1 : 0);
  const keyOf = (r: CapacityRow, i: number) => `${r.kind}-${r.id ?? i}`;
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  if (rows.length === 0) return null;
  return (
    <GroupCard title={title} tone="indigo">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
              <th className="px-3 py-2 font-medium">{t(s.colName, locale)}</th>
              <th className="px-3 py-2 text-right font-medium">{t(s.colTotal, locale)}</th>
              <th className="px-3 py-2 text-right font-medium">{t(s.colSlots, locale)}</th>
              {months.map((m) => (
                <th key={m} className="whitespace-nowrap px-3 py-2 text-right font-medium">
                  {formatMonthLabel(`${m}-01`, locale)}
                </th>
              ))}
              {hasUnscheduled && <th className="whitespace-nowrap px-3 py-2 text-right font-medium">{t(s.colUnscheduled, locale)}</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => {
              const key = keyOf(row, i);
              const isOpen = open.has(key);
              const muted = row.kind !== "entry";
              return (
                <Fragment key={key}>
                  <tr className={`border-b border-slate-100 ${muted ? "bg-amber-50/40" : ""}`}>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => toggle(key)}
                        aria-expanded={isOpen}
                        title={isOpen ? t(s.hideDetails, locale) : t(s.showDetails, locale)}
                        className="inline-flex items-center gap-1 text-left font-medium text-brand-ink hover:text-brand-indigo"
                      >
                        {isOpen ? <ChevronDown {...iconProps} size={14} /> : <ChevronRight {...iconProps} size={14} />}
                        {nameOf(row)}
                      </button>
                      {subOf(row) && <span className="ml-2 text-xs text-slate-400">{subOf(row)}</span>}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-brand-ink">{hrs(row.hours)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-500">{row.slots}</td>
                    {months.map((m) => (
                      <td key={m} className="px-3 py-2 text-right tabular-nums text-slate-600">
                        {row.byMonth[m] ? hrs(row.byMonth[m]) : <span className="text-slate-300">-</span>}
                      </td>
                    ))}
                    {hasUnscheduled && (
                      <td className="px-3 py-2 text-right tabular-nums text-slate-500">
                        {row.unscheduledHours ? hrs(row.unscheduledHours) : <span className="text-slate-300">-</span>}
                      </td>
                    )}
                  </tr>
                  {isOpen && (
                    <tr className="border-b border-slate-100 bg-slate-50/60">
                      <td colSpan={colCount} className="px-3 py-2">
                        <ul className="space-y-1 text-xs text-slate-600">
                          {row.details.map((d, j) => (
                            <li key={j} className="flex flex-wrap items-center gap-2">
                              <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${ACTIVITY_STYLES[classifyActivity(d.activity)].badge}`}>
                                {t(ACTIVITY_STYLES[classifyActivity(d.activity)].label, locale)}
                              </span>
                              <span className="font-medium text-brand-ink">{d.topic[locale] || d.topic.en}</span>
                              <span className="text-slate-400">{t(d.wsLabel, locale)}</span>
                              <span className="tabular-nums">{d.date ? formatPlannedDate(d.date, locale) : d.plannedMonth ? formatMonthLabel(`${d.plannedMonth}-01`, locale) : t(s.colUnscheduled, locale)}</span>
                              <span className="ml-auto tabular-nums font-medium">{hrs(d.hours)}</span>
                            </li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </GroupCard>
  );
}
