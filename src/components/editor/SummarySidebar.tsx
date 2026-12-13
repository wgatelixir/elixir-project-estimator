"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, FileJson, FileSpreadsheet, Presentation, iconProps } from "@/components/ui/icons";
import { groupByPhase, totalsByStage, type EstimationTotals } from "@/lib/calculations";
import { formatCurrency, formatHours, formatPercent } from "@/lib/format";
import { t, UI_STRINGS } from "@/lib/i18n";
import { phaseAccent } from "@/lib/style";
import type { Locale } from "@/lib/types";

interface SummarySidebarProps {
  totals: EstimationTotals;
  onOpenProposal: () => void;
  /** Downloads the in-scope workstreams, lines, hours and rates for import into other software. */
  onExport: (format: "xlsx" | "json") => void;
  locale?: Locale;
}

export function SummarySidebar({ totals, onOpenProposal, onExport, locale = "en" }: SummarySidebarProps) {
  const s = UI_STRINGS.summarySidebar;
  const { groups: phaseGroups, showPhases } = groupByPhase(totals);
  const byStage = totalsByStage(totals);
  // Collapsed while screen-sharing/discussing scope, so the numbers aren't
  // what's on screen - the grand total chip in the header stays visible
  // either way, so the headline figure is never fully hidden.
  const [collapsed, setCollapsed] = useState(false);
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="h-1 bg-gradient-to-r from-brand-indigo to-brand-crimson" />
      <div className="p-4">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
          className="flex w-full items-center justify-between gap-2 text-left"
        >
          <span className="flex items-center gap-1.5">
            <span className="text-slate-400">
              {collapsed ? <ChevronRight {...iconProps} size={16} /> : <ChevronDown {...iconProps} size={16} />}
            </span>
            <h2 className="text-sm font-bold text-brand-indigo">{t(s.summary, locale)}</h2>
          </span>
          {collapsed && (
            <span className="whitespace-nowrap rounded-full bg-brand-indigo/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-brand-indigo">
              {formatCurrency(totals.grandTotalPrice, locale)}
            </span>
          )}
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
          </>
        )}
      </div>
    </div>
  );
}
