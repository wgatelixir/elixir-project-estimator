"use client";

import { useState } from "react";
import type { Locale, ProjectPhase } from "@/lib/types";
import { groupByPhase, type EstimationTotals } from "@/lib/calculations";
import { formatCurrency, formatHours, formatPercent } from "@/lib/format";
import { t, UI_STRINGS } from "@/lib/i18n";
import { phaseAccent } from "@/lib/style";
import { GripVertical, iconProps } from "@/components/ui/icons";

const OVERVIEW_COLS = ["40%", "20%", "20%", "20%"];

function ColGroup({ widths }: { widths: string[] }) {
  return (
    <colgroup>
      {widths.map((w, i) => (
        <col key={i} style={{ width: w }} />
      ))}
    </colgroup>
  );
}

function phaseLabel(phase: ProjectPhase | null, locale: Locale) {
  const s = UI_STRINGS.proposalSummary;
  return phase === null ? t(s.phaseNotApplicable, locale) : `${t(s.phase, locale)} ${phase}`;
}

function retainerText(r: { months: number; monthlyPrice: number }, locale: Locale) {
  const s = UI_STRINGS.proposalSummary;
  return `${formatCurrency(r.monthlyPrice, locale)}/${t(s.monthShort, locale)} × ${r.months} ${t(UI_STRINGS.workstreamPanel.months, locale)}`;
}

/** A single onderdeel's (or whole phase's) own PM contribution, nested under its row. */
export function OverviewPmRow({
  label,
  pmPercent,
  pmHours,
  pmRate,
  pmPrice,
  locale,
}: {
  label: string;
  pmPercent: number;
  pmHours: number;
  pmRate: number;
  pmPrice: number;
  locale: Locale;
}) {
  return (
    <tr className="print:break-inside-avoid">
      <td className="truncate py-1 pl-6 pr-3 text-slate-400">
        {label} ({formatPercent(pmPercent)})
      </td>
      <td className="px-3 py-1 text-right tabular-nums text-slate-400">{formatHours(pmHours, locale)}</td>
      <td className="px-3 py-1 text-right tabular-nums text-slate-400">{formatCurrency(pmRate, locale)}</td>
      <td className="px-3 py-1 text-right tabular-nums text-slate-500">{formatCurrency(pmPrice, locale)}</td>
    </tr>
  );
}

/**
 * The phase-grouped roadmap table: every included onderdeel (or, for a
 * workstream whose own sessions span multiple phases, one row per phase
 * slice - see groupByPhase), grouped under Phase 1/2/3/"No phase", each with
 * its own PM line and subtotal, plus subscriptions and the grand total.
 * Shared by the Proposal Summary's own "Overview" page and the editor's
 * "Overview" tab, so both always show the identical roadmap.
 */
export function PhaseOverviewTable({
  totals,
  locale,
  onReorderPhase,
  accent = false,
}: {
  totals: EstimationTotals;
  locale: Locale;
  /**
   * When set, each row within a phase group gets a drag handle; dropping it
   * elsewhere in the same group calls this with that phase and the group's
   * new key order (see StandardWorkstream.order). Left unset on the
   * client-facing Proposal Summary - reordering is an editor-only tool.
   */
  onReorderPhase?: (phase: ProjectPhase | null, orderedKeys: string[]) => void;
  /**
   * Colors each phase group with its own accent (see phaseAccent) and warms
   * up the grand total bar with a brand gradient, instead of the plain
   * black/white look. Only the editor's own Overview tab opts in - the
   * client-facing Proposal Summary leaves this off, unchanged.
   */
  accent?: boolean;
}) {
  const s = UI_STRINGS.proposalSummary;
  const { groups: phaseGroups, showPhases } = groupByPhase(totals);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ phase: ProjectPhase | null; key: string; after: boolean } | null>(null);

  function moveRow(phase: ProjectPhase | null, fromKey: string, toKey: string, after: boolean) {
    if (!onReorderPhase || fromKey === toKey) return;
    const group = phaseGroups.find((g) => g.phase === phase);
    if (!group) return;
    const keys = group.rows.map((r) => r.key);
    const fromIndex = keys.indexOf(fromKey);
    if (fromIndex === -1) return;
    keys.splice(fromIndex, 1);
    let toIndex = keys.indexOf(toKey);
    if (toIndex === -1) return;
    if (after) toIndex += 1;
    keys.splice(toIndex, 0, fromKey);
    onReorderPhase(phase, keys);
  }

  return (
    <>
      <table className="w-full table-fixed text-left">
        <ColGroup widths={OVERVIEW_COLS} />
        <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
          <tr>
            <th className="truncate px-3 py-1 font-medium">{t(s.columnWorkstream, locale)}</th>
            <th className="truncate px-3 py-1 text-right font-medium">{t(s.columnHours, locale)}</th>
            <th className="truncate px-3 py-1 text-right font-medium">{t(s.columnRate, locale)}</th>
            <th className="truncate px-3 py-1 text-right font-medium">{t(s.columnPrice, locale)}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {phaseGroups.flatMap((group) => [
            ...(showPhases
              ? [
                  <tr key={`phase-${group.phase}`} className="print:break-inside-avoid">
                    <td
                      className={
                        accent
                          ? `border-l-4 px-3 pb-2 pt-4 text-sm font-semibold ${phaseAccent(group.phase).band} ${phaseAccent(group.phase).text}`
                          : "bg-slate-50 px-3 pb-2 pt-4 text-[1.15em] font-semibold text-brand-indigo"
                      }
                      colSpan={4}
                    >
                      {phaseLabel(group.phase, locale)}
                    </td>
                  </tr>,
                ]
              : []),
            ...group.rows.flatMap((w) => [
              <tr
                key={w.key}
                className={`print:break-inside-avoid ${accent ? "hover:bg-brand-indigo/5" : ""} ${dragKey === w.key ? "opacity-30" : ""} ${
                  dropTarget?.phase === group.phase && dropTarget.key === w.key && dragKey !== w.key
                    ? dropTarget.after
                      ? "shadow-[inset_0_-2px_0_0_var(--color-brand-indigo)]"
                      : "shadow-[inset_0_2px_0_0_var(--color-brand-indigo)]"
                    : ""
                }`}
                onDragOver={(e) => {
                  if (!onReorderPhase || !dragKey) return;
                  e.preventDefault();
                  const after = e.clientY - e.currentTarget.getBoundingClientRect().top > e.currentTarget.clientHeight / 2;
                  setDropTarget({ phase: group.phase, key: w.key, after });
                }}
                onDrop={(e) => {
                  if (!onReorderPhase || !dragKey) return;
                  e.preventDefault();
                  if (dropTarget) moveRow(group.phase, dragKey, dropTarget.key, dropTarget.after);
                  setDragKey(null);
                  setDropTarget(null);
                }}
              >
                <td className="truncate px-3 py-1 text-brand-ink">
                  {onReorderPhase && (
                    <span
                      draggable
                      onDragStart={(e) => {
                        setDragKey(w.key);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        setDragKey(null);
                        setDropTarget(null);
                      }}
                      title={t(s.reorderWorkstreamTitle, locale)}
                      className="mr-1 inline-flex cursor-grab select-none align-middle text-slate-300 hover:text-slate-500 active:cursor-grabbing"
                    >
                      <GripVertical {...iconProps} />
                    </span>
                  )}
                  {t(w.label, locale)}
                  {w.isPartial && <span className="text-slate-400"> ({t(s.partialNote, locale)})</span>}
                  {w.retainer && <span className="text-slate-400"> ({retainerText(w.retainer, locale)})</span>}
                </td>
                <td className="px-3 py-1 text-right tabular-nums text-slate-600">{formatHours(w.hours, locale)}</td>
                <td className="px-3 py-1 text-right tabular-nums text-slate-600">
                  {formatCurrency(w.hourlyRate, locale)}
                </td>
                <td className="px-3 py-1 text-right tabular-nums font-medium text-brand-ink">
                  {formatCurrency(w.price, locale)}
                </td>
              </tr>,
              <OverviewPmRow
                key={`${w.key}-pm`}
                label={t(s.projectManagement, locale)}
                pmPercent={w.pmPercent}
                pmHours={w.pmHours}
                pmRate={totals.pmRate}
                pmPrice={w.pmPrice}
                locale={locale}
              />,
            ]),
            // PM is already listed once per onderdeel above; the phase subtotal includes it
            // (repeating a phase-level PM line here showed the same PM twice).
            ...(showPhases
              ? [
                  <tr key={`phase-${group.phase}-total`} className="font-semibold text-brand-ink print:break-inside-avoid [&>td]:pb-3 [&>td]:pt-2">
                    <td className="truncate px-3">
                      {t(s.phaseSubtotal, locale)} {group.phase ?? t(s.notApplicableShort, locale)}
                      <span className="font-normal text-slate-400"> {t(UI_STRINGS.summarySidebar.inclPm, locale)}</span>
                    </td>
                    <td className="px-3 text-right tabular-nums">{formatHours(group.hours, locale)}</td>
                    <td />
                    <td className="px-3 text-right tabular-nums">{formatCurrency(group.price, locale)}</td>
                  </tr>,
                ]
              : []),
          ])}
          {totals.subscriptions
            .filter((sub) => sub.qty > 0)
            .map((sub) => (
              <tr key={sub.label.en} className="print:break-inside-avoid">
                <td className="truncate px-3 py-1 text-brand-ink" colSpan={3}>
                  {t(sub.label, locale)} ({sub.qty}&times;)
                </td>
                <td className="px-3 py-1 text-right tabular-nums font-medium text-brand-ink">
                  {formatCurrency(sub.price, locale)}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
      <div
        className={`flex items-center justify-between px-3 py-2 text-white ${
          accent ? "bg-gradient-to-r from-brand-indigo to-brand-crimson" : "bg-brand-indigo"
        }`}
      >
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wide text-white/80">{t(s.grandTotal, locale)}</div>
          <div className="text-[10px] text-white/70">
            {formatHours(totals.totalEffortHours, locale)} {t(s.totalEffort, locale)}
          </div>
        </div>
        <div className="text-lg font-semibold tabular-nums">{formatCurrency(totals.grandTotalPrice, locale)}</div>
      </div>
      {totals.range && (
        <div
          className="flex items-center justify-between bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500"
          title={t(UI_STRINGS.workstreamPanel.rangeTitle, locale)}
        >
          <span>
            {t(s.budgetRange, locale)} ({formatHours(totals.range.lowHours, locale)}&ndash;{formatHours(totals.range.highHours, locale)})
          </span>
          <span className="tabular-nums">
            {formatCurrency(totals.range.lowPrice, locale)}&ndash;{formatCurrency(totals.range.highPrice, locale)}
          </span>
        </div>
      )}
    </>
  );
}
