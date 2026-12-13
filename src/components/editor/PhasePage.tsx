"use client";

import type { EstimationState, Locale, ProjectPhase, StandardWorkstream } from "@/lib/types";
import { computeEstimationTotals } from "@/lib/calculations";
import { formatCurrency, formatHours } from "@/lib/format";
import { t, UI_STRINGS } from "@/lib/i18n";
import { isCustomWorkstream } from "@/lib/customWorkstreams";
import { GroupCard, type GroupCardTone } from "./GroupCard";
import { ColumnHeader, CustomWorkstreamRow, WorkstreamRow } from "./CoverPage";

/** Mirrors resolvePhase in calculations.ts: missing phase = Phase 1. */
function resolveWorkstreamPhase(ws: StandardWorkstream): ProjectPhase | null {
  return ws.phase === undefined ? 1 : ws.phase;
}

function phaseTitle(phase: ProjectPhase | null, locale: Locale) {
  const s = UI_STRINGS.proposalSummary;
  return phase === null ? t(s.phaseNotApplicable, locale) : `${t(s.phase, locale)} ${phase}`;
}

/** Same indigo/amber/crimson progression as phaseAccent (style.ts) - this page is the one other place Phase 1/2/3 get their own color, so it uses the identical mapping. */
function phaseTone(phase: ProjectPhase | null): GroupCardTone {
  if (phase === 1) return "indigo";
  if (phase === 2) return "amber";
  if (phase === 3) return "crimson";
  return "neutral";
}

/**
 * The same workstreams Cover lists, in the same editable row shape
 * (WorkstreamRow/CustomWorkstreamRow), just grouped into blocks by delivery
 * phase instead of by category (Foundation/Hubs/Custom/Integrations) - so
 * "which workstreams are proposed in Phase 1/2/3" reads the way Cover's own
 * blocks already do, rather than as a dense table. Changing a row's own
 * Phase select moves it to a different block on the next render; the order
 * within a block follows StandardWorkstream.order, same as the Overview
 * tab's "By phase" view (set by dragging a row there).
 */
export function PhasePage({
  data,
  onChangeWorkstream,
  onRemoveWorkstream,
  locale,
}: {
  data: EstimationState;
  onChangeWorkstream: (key: string, next: StandardWorkstream) => void;
  onRemoveWorkstream: (key: string) => void;
  locale: Locale;
}) {
  const s = UI_STRINGS.phasePage;
  const cs = UI_STRINGS.coverPage;
  const totals = computeEstimationTotals(data);
  const resultFor = (key: string) => totals.workstreams.find((w) => w.key === key);

  const groups = ([1, 2, 3, null] as const)
    .map((phase) => {
      const workstreams = data.standardWorkstreams
        .filter((ws) => ws.enabled && resolveWorkstreamPhase(ws) === phase)
        .sort(
          (a, b) =>
            (a.order ?? data.standardWorkstreams.indexOf(a)) - (b.order ?? data.standardWorkstreams.indexOf(b))
        );
      const totalHours = workstreams.reduce((sum, ws) => {
        const r = resultFor(ws.key);
        return sum + (r ? r.hours + r.pmHours : 0);
      }, 0);
      const totalPrice = workstreams.reduce((sum, ws) => {
        const r = resultFor(ws.key);
        return sum + (r ? r.price + r.pmPrice : 0);
      }, 0);
      return { phase, workstreams, totalHours, totalPrice };
    })
    .filter((group) => group.workstreams.length > 0);

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        <div className="h-1 bg-brand-indigo" />
        <div className="p-4">
          <h2 className="text-base font-bold text-brand-indigo">{t(s.heading, locale)}</h2>
          <p className="mt-1 text-sm text-slate-500">{t(s.intro, locale)}</p>
        </div>
      </div>

      {groups.map((group) => (
        <GroupCard
          key={group.phase ?? "na"}
          title={phaseTitle(group.phase, locale)}
          tone={phaseTone(group.phase)}
          right={
            <div className="text-right" title={t(s.phaseTotal, locale)}>
              <div className="text-sm font-semibold tabular-nums text-brand-ink">
                {formatCurrency(group.totalPrice, locale)}
              </div>
              <div className="text-xs tabular-nums text-slate-500">{formatHours(group.totalHours, locale)}</div>
            </div>
          }
        >
          <ColumnHeader locale={locale} />
          <div className="divide-y divide-slate-100 p-1.5 pt-0">
            {group.workstreams.map((ws) =>
              isCustomWorkstream(ws) ? (
                <CustomWorkstreamRow
                  key={ws.key}
                  workstream={ws}
                  hours={resultFor(ws.key)?.hours ?? 0}
                  price={resultFor(ws.key)?.price ?? 0}
                  locale={locale}
                  onChange={(next) => onChangeWorkstream(ws.key, next)}
                  onRemove={() => {
                    if (window.confirm(`${t(cs.removeWorkstreamConfirm, locale)} "${t(ws.label, locale)}"?`)) {
                      onRemoveWorkstream(ws.key);
                    }
                  }}
                />
              ) : (
                <WorkstreamRow
                  key={ws.key}
                  workstream={ws}
                  hours={resultFor(ws.key)?.hours ?? 0}
                  price={resultFor(ws.key)?.price ?? 0}
                  locale={locale}
                  onChange={(next) => onChangeWorkstream(ws.key, next)}
                />
              )
            )}
          </div>
        </GroupCard>
      ))}

      {groups.length === 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-6 text-center text-sm text-slate-400">
          {t(s.empty, locale)}
        </div>
      )}
    </div>
  );
}
