"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, FileJson, FileSpreadsheet, Presentation, iconProps } from "@/components/ui/icons";
import { groupByPhase, totalsByStage, type EstimationTotals } from "@/lib/calculations";
import { formatCurrency, formatHours, formatPercent } from "@/lib/format";
import { t, UI_STRINGS } from "@/lib/i18n";
import { phaseAccent } from "@/lib/style";
import type { Locale } from "@/lib/types";
import { readStoredCollapsed, writeStoredCollapsed } from "./GroupCard";

const STORAGE_ID = "summarySidebar";

interface SummarySidebarProps {
  totals: EstimationTotals;
  onOpenProposal: () => void;
  /** Downloads the in-scope workstreams, lines, hours and rates for import into other software. */
  onExport: (format: "xlsx" | "json") => void;
  /** Downloads the estimator -> Projects hand-off. `blockedReason` set = the button is disabled and shows it as its tooltip. */
  onHandoff: () => void;
  handoffBlockedReason: string | null;
  locale?: Locale;
}

export function SummarySidebar({ totals, onOpenProposal, onExport, onHandoff, handoffBlockedReason, locale = "en" }: SummarySidebarProps) {
  const s = UI_STRINGS.summarySidebar;
  const { groups: phaseGroups, showPhases } = groupByPhase(totals);
  const byStage = totalsByStage(totals);
  // Collapsed while screen-sharing/discussing scope, so no number on this
  // card is visible at all - not even the grand total - until expanded again.
  // Remembered per browser (see GroupCard's own storage helpers), so it
  // doesn't reset back open on the next page load.
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const stored = readStoredCollapsed(STORAGE_ID);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberately deferred past the first render so SSR/hydration output always starts expanded; this browser's own last state, if collapsed, applies right after mount.
    if (stored !== null) setCollapsed(stored);
  }, []);
  function toggleCollapsed() {
    setCollapsed((c) => {
      const next = !c;
      writeStoredCollapsed(STORAGE_ID, next);
      return next;
    });
  }
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="h-1 bg-gradient-to-r from-brand-indigo to-brand-crimson" />
      <div className="p-4">
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          className="flex w-full items-center gap-1.5 text-left"
        >
          <span className="text-slate-400">
            {collapsed ? <ChevronRight {...iconProps} size={16} /> : <ChevronDown {...iconProps} size={16} />}
          </span>
          <h2 className="text-sm font-bold text-brand-indigo">{t(s.summary, locale)}</h2>
        </button>

        {!collapsed && (
          <>
            {/* One line per onderdeel: name and price. Hours, PM per onderdeel and phase
                subtotals live on the Overview tab, so this stays readable at a glance. */}
            <div className="mt-3 space-y-3">
              {phaseGroups.length === 0 && <p className="text-sm text-slate-400">{t(s.nothingIncluded, locale)}</p>}
              {phaseGroups.map((group) => (
                <div key={String(group.phase)}>
                  {showPhases && (
                    <div className={`mb-1 text-[10px] font-semibold uppercase tracking-wide ${phaseAccent(group.phase).text}`}>
                      {group.phase === null
                        ? t(UI_STRINGS.proposalSummary.phaseNotApplicable, locale)
                        : `${t(UI_STRINGS.proposalSummary.phase, locale)} ${group.phase}`}
                    </div>
                  )}
                  <ul className="space-y-1 text-sm">
                    {group.rows.map((w) => (
                      <li key={w.key} className="flex items-baseline justify-between gap-3">
                        <span className="truncate text-slate-600" title={t(w.label, locale)}>
                          {t(w.label, locale)}
                          {w.isPartial && (
                            <span className="text-slate-400"> ({t(UI_STRINGS.proposalSummary.partialNote, locale)})</span>
                          )}
                        </span>
                        <span className="whitespace-nowrap tabular-nums text-brand-ink">{formatCurrency(w.price, locale)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <dl className="mt-4 space-y-1 border-t border-slate-200 pt-3 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-slate-600">
                  {t(s.implementation, locale)}
                  <span className="ml-1.5 text-xs text-slate-400">{formatHours(totals.billableHours, locale)}</span>
                </dt>
                <dd className="tabular-nums text-brand-ink">{formatCurrency(totals.billablePrice, locale)}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-slate-600" title={t(s.projectManagement, locale)}>
                  {t(s.pmShort, locale)} ({formatPercent(totals.pmPercent)})
                  <span className="ml-1.5 text-xs text-slate-400">{formatHours(totals.pmHours, locale)}</span>
                </dt>
                <dd className="tabular-nums text-brand-ink">{formatCurrency(totals.pmPrice, locale)}</dd>
              </div>
              {totals.subscriptions
                .filter((sub) => sub.qty > 0)
                .map((sub) => (
                  <div key={sub.label.en} className="flex items-baseline justify-between gap-3">
                    <dt className="truncate text-slate-600">{t(sub.label, locale)}</dt>
                    <dd className="tabular-nums text-brand-ink">{formatCurrency(sub.price, locale)}</dd>
                  </div>
                ))}
            </dl>

            <div className="mt-3 rounded-md bg-gradient-to-br from-brand-indigo to-brand-crimson px-3 py-2.5 text-white">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-xs font-semibold uppercase tracking-wide text-white/80">{t(s.grandTotal, locale)}</span>
                <span className="text-xs text-white/70">{formatHours(totals.totalEffortHours, locale)}</span>
              </div>
              <div className="text-xl font-semibold tabular-nums">{formatCurrency(totals.grandTotalPrice, locale)}</div>
              {/* Forecast split, only once something is actually won - otherwise it would just repeat the total. */}
              {byStage.closed_won.price > 0 && (
                <div className="mt-1.5 space-y-0.5 border-t border-white/20 pt-1.5 text-xs" title={t(s.stageSplitTitle, locale)}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/80">{t(UI_STRINGS.coverPage.stageClosedWon, locale)}</span>
                    <span className="tabular-nums">{formatCurrency(byStage.closed_won.price, locale)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white/80">{t(s.forecastProposal, locale)}</span>
                    <span className="tabular-nums">{formatCurrency(byStage.proposal.price, locale)}</span>
                  </div>
                </div>
              )}
            </div>

            <button onClick={onOpenProposal} className="btn btn-secondary mt-2 w-full">
              <Presentation {...iconProps} />
              {t(s.viewProposalSummary, locale)}
            </button>
            <div className="mt-2 flex items-center gap-2 text-xs text-slate-500" title={t(s.exportTitle, locale)}>
              <span>{t(s.exportLabel, locale)}</span>
              {(["xlsx", "json"] as const).map((format) => (
                <button key={format} onClick={() => onExport(format)} className="btn btn-sm btn-ghost flex-1 border-slate-200">
                  {format === "xlsx" ? <FileSpreadsheet {...iconProps} /> : <FileJson {...iconProps} />}
                  {format === "xlsx" ? t(s.exportExcel, locale) : t(s.exportJson, locale)}
                </button>
              ))}
            </div>
            <button
              onClick={onHandoff}
              disabled={handoffBlockedReason !== null}
              title={handoffBlockedReason ?? t(s.handoffTitle, locale)}
              className="btn btn-sm btn-ghost mt-2 w-full border-slate-200 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FileJson {...iconProps} />
              {t(s.handoffButton, locale)}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
