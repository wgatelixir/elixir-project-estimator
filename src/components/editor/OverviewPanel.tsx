"use client";

import { useState } from "react";
import type { Locale, ProjectPhase } from "@/lib/types";
import { groupByPhase, type EstimationTotals } from "@/lib/calculations";
import { formatCurrency, formatHours } from "@/lib/format";
import { t, UI_STRINGS } from "@/lib/i18n";
import { phaseAccent } from "@/lib/style";
import { PhaseOverviewTable } from "./PhaseOverviewTable";

const WORKSTREAM_VIEW_COLS = ["34%", "16%", "20%", "15%", "15%"];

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

/**
 * The same roadmap as PhaseOverviewTable, flattened into one list - no phase
 * headings, with Phase shown as its own column instead. Read-only: reorder
 * from the "By phase" view, since a phase boundary isn't visible here to
 * drag across.
 */
function WorkstreamOverviewTable({ totals, locale }: { totals: EstimationTotals; locale: Locale }) {
  const s = UI_STRINGS.proposalSummary;
  const { groups } = groupByPhase(totals);
  const rows = groups.flatMap((g) => g.rows.map((r) => ({ ...r, phase: g.phase })));

  return (
    <table className="w-full table-fixed text-left">
      <ColGroup widths={WORKSTREAM_VIEW_COLS} />
      <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
        <tr>
          <th className="truncate px-3 py-1 font-medium">{t(s.columnWorkstream, locale)}</th>
          <th className="truncate px-3 py-1 font-medium">{t(UI_STRINGS.overviewPanel.columnPhase, locale)}</th>
          <th className="truncate px-3 py-1 text-right font-medium">{t(s.columnHours, locale)}</th>
          <th className="truncate px-3 py-1 text-right font-medium">{t(s.columnRate, locale)}</th>
          <th className="truncate px-3 py-1 text-right font-medium">{t(s.columnPrice, locale)}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200">
        {rows.map((w) => (
          <tr key={w.key} className="hover:bg-brand-indigo/5">
            <td className="truncate px-3 py-1 text-brand-ink">
              {t(w.label, locale)}
              {w.isPartial && <span className="text-slate-400"> ({t(s.partialNote, locale)})</span>}
            </td>
            <td className="truncate px-3 py-1">
              <span className={`rounded-full px-1.5 py-0.5 text-xs font-medium ${phaseAccent(w.phase).chip}`}>
                {phaseLabel(w.phase, locale)}
              </span>
            </td>
            <td className="px-3 py-1 text-right tabular-nums text-slate-600">{formatHours(w.hours + w.pmHours, locale)}</td>
            <td className="px-3 py-1 text-right tabular-nums text-slate-600">{formatCurrency(w.hourlyRate, locale)}</td>
            <td className="px-3 py-1 text-right tabular-nums font-medium text-brand-ink">
              {formatCurrency(w.price + w.pmPrice, locale)}
            </td>
          </tr>
        ))}
        {rows.length === 0 && (
          <tr>
            <td colSpan={5} className="px-3 py-2 text-center text-slate-400">
              {t(s.noLineItems, locale)}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

/**
 * Editor-native view of the same phase-grouped roadmap shown on the
 * Proposal Summary's "Overview" page - lets you check how the project
 * splits across Phase 1/2/3 (set per onderdeel on Cover, or per session
 * within a workstream) without leaving the editor to open the proposal.
 * Switches between that phase-first grouping (with drag-to-reorder within
 * each phase) and a flat workstream-first list in the same order.
 */
export function OverviewPanel({
  totals,
  locale = "en",
  onReorderPhase,
}: {
  totals: EstimationTotals;
  locale?: Locale;
  onReorderPhase: (phase: ProjectPhase | null, orderedKeys: string[]) => void;
}) {
  const s = UI_STRINGS.overviewPanel;
  const [view, setView] = useState<"phase" | "workstream">("phase");

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white text-sm shadow-sm">
      <div className="h-1 bg-gradient-to-r from-brand-indigo to-brand-crimson" />
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-4">
        <div>
          <h2 className="text-sm font-bold text-brand-indigo">{t(s.title, locale)}</h2>
          <p className="mt-0.5 text-xs text-slate-500">{t(view === "phase" ? s.intro : s.introByWorkstream, locale)}</p>
        </div>
        <div className="inline-flex flex-shrink-0 gap-0.5 rounded-full bg-slate-100 p-0.5">
          {(["phase", "workstream"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setView(mode)}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
                view === mode ? "bg-white text-brand-indigo shadow-sm" : "text-slate-500 hover:text-brand-indigo"
              }`}
            >
              {t(mode === "phase" ? s.viewByPhase : s.viewByWorkstream, locale)}
            </button>
          ))}
        </div>
      </div>
      {view === "phase" ? (
        <PhaseOverviewTable totals={totals} locale={locale} onReorderPhase={onReorderPhase} accent />
      ) : (
        <WorkstreamOverviewTable totals={totals} locale={locale} />
      )}
    </div>
  );
}
