"use client";

import Image from "next/image";
import type { EstimationState, EstimationStatus, Locale, ProjectPhase, StandardWorkstream } from "@/lib/types";
import {
  computeEstimationTotals,
  groupByPhase,
  resolvePhase,
  resolveLinePhase,
  lineItemFinalEffort,
  lineItemPrice,
  lineItemRate,
  thirdPartyLineItemHours,
  workstreamMonths,
  workstreamSessionSetupSplit,
} from "@/lib/calculations";
import { formatCurrency, formatHours, formatPercent } from "@/lib/format";
import {
  ACTIVITY_STYLES,
  CUSTOM_ACTIVITY_LEGEND,
  UNIVERSAL_ACTIVITY_LEGEND,
  classifyActivity,
  classifyComplexity,
  complexityCommentsByBand,
  complexityHoursByBand,
  COMPLEXITY_STYLES,
} from "@/lib/style";
import { t, UI_STRINGS } from "@/lib/i18n";
import { CUSTOM_WORKSTREAM_TYPE_LABELS } from "@/lib/customWorkstreams";
import { groupLinkedLines } from "@/lib/lineLinks";
import { formatPlannedDate, parseISODate, phaseGanttRanges, workstreamGanttRows, type PhaseGanttRange, type WorkstreamGanttRow } from "@/lib/planning";
import { BAR_COLORS } from "./PlanningGantt";
import { PanelLegend } from "./Legend";
import { LineItemNote } from "./LineItemNote";
import { PhaseOverviewTable } from "./PhaseOverviewTable";

interface Meta {
  clientName: string;
  projectName: string;
  ownerName: string;
  status: EstimationStatus;
}

// Fixed column widths so every table of a given shape lines up with every
// other table of that shape, down the whole page - not just internally
// consistent within its own SectionCard.
const WORKSTREAM_COLS = ["12%", "42%", "9%", "19%", "18%"];
const THIRD_PARTY_COLS = ["10%", "24%", "16%", "16%", "20%", "14%"];
const ELIXIRSYNC_COLS = ["75%", "25%"];

function ColGroup({ widths }: { widths: string[] }) {
  return (
    <colgroup>
      {widths.map((w, i) => (
        <col key={i} style={{ width: w }} />
      ))}
    </colgroup>
  );
}

function ActivityPill({ activity, locale }: { activity: string; locale: Locale }) {
  const style = ACTIVITY_STYLES[classifyActivity(activity)];
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium print:text-[12px] ${style.badge}`}>
      {t(style.label, locale)}
    </span>
  );
}

function ComplexityPill({ level }: { level: string }) {
  const style = COMPLEXITY_STYLES[classifyComplexity(level)];
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium print:text-[12px] ${style.badge}`}>
      {level}
    </span>
  );
}

/** Shown next to a line's topic only when its onderdeel's own lines span more than one phase. */
function PhasePill({ phase, locale }: { phase: ProjectPhase | null; locale: Locale }) {
  const s = UI_STRINGS.proposalSummary;
  return (
    <span className="mt-0.5 inline-flex w-fit items-center whitespace-nowrap rounded bg-brand-indigo/10 px-1.5 py-0.5 text-[10px] font-medium text-brand-indigo print:text-[11px]">
      {phase === null ? t(s.phaseNotApplicable, locale) : `${t(s.phase, locale)} ${phase}`}
    </span>
  );
}

const SESSIONS_OVERVIEW_COLS = ["34%", "14%", "18%", "14%", "20%"];

/**
 * A dedicated "only the sessions" page: per workstream, Session hours/price
 * (always including Preparation and Wrap-up) against Setup hours/price - see
 * workstreamSessionSetupSplit for the fold-in rules. A workstream with
 * nothing in either block (e.g. a custom workstream priced entirely as
 * Consulting/Development/Support) is left out rather than shown as a row of
 * dashes.
 */
function SessionsOverviewTable({ workstreams, locale }: { workstreams: StandardWorkstream[]; locale: Locale }) {
  const s = UI_STRINGS.proposalSummary;
  const rows = workstreams
    .map((ws) => {
      const months = workstreamMonths(ws);
      const split = workstreamSessionSetupSplit(ws);
      return {
        ws,
        sessionHours: split.sessionHours * months,
        sessionPrice: split.sessionPrice * months,
        setupHours: split.setupHours * months,
        setupPrice: split.setupPrice * months,
      };
    })
    .filter((row) => row.sessionHours > 0 || row.setupHours > 0);

  const totalSessionHours = rows.reduce((sum, r) => sum + r.sessionHours, 0);
  const totalSessionPrice = rows.reduce((sum, r) => sum + r.sessionPrice, 0);
  const totalSetupHours = rows.reduce((sum, r) => sum + r.setupHours, 0);
  const totalSetupPrice = rows.reduce((sum, r) => sum + r.setupPrice, 0);

  return (
    <table className="w-full table-fixed text-left">
      <ColGroup widths={SESSIONS_OVERVIEW_COLS} />
      <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400 print:text-[11px]">
        <tr>
          <th rowSpan={2} className="truncate px-3 py-1 align-bottom font-medium">
            {t(s.columnWorkstream, locale)}
          </th>
          <th colSpan={2} className="truncate border-l border-slate-100 px-3 py-1 text-center font-medium">
            {t(s.columnSession, locale)}
          </th>
          <th colSpan={2} className="truncate border-l border-slate-100 px-3 py-1 text-center font-medium">
            {t(s.columnSetup, locale)}
          </th>
        </tr>
        <tr>
          <th className="truncate border-l border-slate-100 px-3 py-1 text-right font-medium">{t(s.columnHours, locale)}</th>
          <th className="truncate px-3 py-1 text-right font-medium">{t(s.columnPrice, locale)}</th>
          <th className="truncate border-l border-slate-100 px-3 py-1 text-right font-medium">{t(s.columnHours, locale)}</th>
          <th className="truncate px-3 py-1 text-right font-medium">{t(s.columnPrice, locale)}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200">
        {rows.map((row) => (
          <tr key={row.ws.key} className="print:break-inside-avoid">
            <td className="truncate px-3 py-1 text-brand-ink">{t(row.ws.label, locale)}</td>
            <td className="border-l border-slate-100 px-3 py-1 text-right tabular-nums text-slate-600">
              {row.sessionHours > 0 ? formatHours(row.sessionHours, locale) : "—"}
            </td>
            <td className="px-3 py-1 text-right tabular-nums font-medium text-brand-ink">
              {row.sessionHours > 0 ? formatCurrency(row.sessionPrice, locale) : "—"}
            </td>
            <td className="border-l border-slate-100 px-3 py-1 text-right tabular-nums text-slate-600">
              {row.setupHours > 0 ? formatHours(row.setupHours, locale) : "—"}
            </td>
            <td className="px-3 py-1 text-right tabular-nums font-medium text-brand-ink">
              {row.setupHours > 0 ? formatCurrency(row.setupPrice, locale) : "—"}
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
      <tfoot>
        <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-brand-ink">
          <td className="px-3 py-1">{t(s.total, locale)}</td>
          <td className="border-l border-slate-100 px-3 py-1 text-right tabular-nums">{formatHours(totalSessionHours, locale)}</td>
          <td className="px-3 py-1 text-right tabular-nums">{formatCurrency(totalSessionPrice, locale)}</td>
          <td className="border-l border-slate-100 px-3 py-1 text-right tabular-nums">{formatHours(totalSetupHours, locale)}</td>
          <td className="px-3 py-1 text-right tabular-nums">{formatCurrency(totalSetupPrice, locale)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

const GANTT_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * A static, print-safe timeline: one bar per workstream, spanning its
 * earliest to latest scheduled date. Unlike the editor's own interactive
 * Gantt chart (PlanningGantt), every position here is a percentage of the
 * whole range rather than a fixed pixel-per-day scale, so the chart always
 * fits the page width exactly - no horizontal scrolling, which a printed
 * page can't do anyway. Deliberately workstream-level only (no per-activity
 * breakdown): a presentation/SOW timeline reads as "when does each
 * workstream happen", not a hundred individual sessions.
 */
function ProposalGanttChart({
  rows,
  phaseRanges,
  locale,
}: {
  rows: WorkstreamGanttRow[];
  phaseRanges: PhaseGanttRange[];
  locale: Locale;
}) {
  const s = UI_STRINGS.proposalSummary;
  const rangeStart = Math.min(...rows.map((r) => parseISODate(r.start).getTime()));
  const rangeEnd = Math.max(...rows.map((r) => parseISODate(r.end).getTime())) + GANTT_DAY_MS;
  const totalDays = Math.max(1, Math.round((rangeEnd - rangeStart) / GANTT_DAY_MS));
  const pctFor = (iso: string) => ((parseISODate(iso).getTime() - rangeStart) / GANTT_DAY_MS / totalDays) * 100;

  const monthTicks: { label: string; pct: number }[] = [];
  const monthCursor = new Date(rangeStart);
  monthCursor.setUTCDate(1);
  while (monthCursor.getTime() <= rangeEnd) {
    monthTicks.push({
      label: monthCursor.toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }),
      // The 1st of the range's own starting month is usually before
      // rangeStart itself (whichever day the earliest session actually
      // falls on) - clamped to 0 so that label still shows pinned to the
      // left edge instead of landing at a negative, invisible position.
      pct: Math.max(0, ((monthCursor.getTime() - rangeStart) / GANTT_DAY_MS / totalDays) * 100),
    });
    monthCursor.setUTCMonth(monthCursor.getUTCMonth() + 1);
  }

  return (
    <div className="p-3 print:break-inside-avoid">
      <div className="flex">
        <div className="w-32 flex-shrink-0" />
        <div className="relative h-4 flex-1 border-b border-slate-200">
          {monthTicks.map((tick, i) => (
            <span
              key={i}
              className="absolute top-0 whitespace-nowrap pl-0.5 text-[9px] font-semibold text-slate-500 print:text-[10px]"
              style={{ left: `${tick.pct}%` }}
            >
              {tick.label}
            </span>
          ))}
        </div>
      </div>
      {phaseRanges.length > 0 && (
        <div className="flex">
          <div className="w-32 flex-shrink-0" />
          <div className="relative h-4 flex-1">
            {phaseRanges.map((p) => (
              <span
                key={p.phase}
                className="absolute top-0 whitespace-nowrap pl-0.5 text-[9px] font-medium text-brand-indigo print:text-[10px]"
                style={{ left: `${pctFor(p.start)}%` }}
                title={`${formatPlannedDate(p.start, locale)} – ${formatPlannedDate(p.end, locale)}`}
              >
                {t(s.phase, locale)} {p.phase}
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="space-y-1.5 pt-1.5">
        {rows.map((row, i) => (
          <div key={row.key} className="flex items-center gap-2 print:break-inside-avoid">
            <div className="w-32 flex-shrink-0 truncate text-[10px] font-medium text-slate-700 print:text-[11px]" title={t(row.label, locale)}>
              {t(row.label, locale)}
            </div>
            <div className="relative h-3.5 flex-1">
              {phaseRanges.map((p) => (
                <div
                  key={p.phase}
                  className="absolute top-0 bottom-0 border-l border-dashed border-slate-300"
                  style={{ left: `${pctFor(p.start)}%` }}
                />
              ))}
              <div
                className={`absolute top-0 h-3.5 min-w-[3px] rounded-full ${BAR_COLORS[i % BAR_COLORS.length]}`}
                style={{ left: `${pctFor(row.start)}%`, width: `${Math.max(0.6, pctFor(row.end) - pctFor(row.start))}%` }}
                title={`${t(row.label, locale)} · ${formatPlannedDate(row.start, locale)} – ${formatPlannedDate(row.end, locale)}`}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function SectionCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-md border border-slate-200 bg-white shadow-sm">
      <div className="flex items-baseline justify-between gap-3 bg-brand-indigo px-3 py-2 text-white print:py-2.5">
        <h3 className="text-xs font-semibold print:text-sm">{title}</h3>
        {subtitle && <span className="text-[11px] text-white/80 print:text-[12px]">{subtitle}</span>}
      </div>
      {children}
    </div>
  );
}

function ProposalHeader({
  meta,
  locale,
  generatedOn,
  statusLabel,
}: {
  meta: Meta;
  locale: Locale;
  generatedOn: string;
  statusLabel: string;
}) {
  const s = UI_STRINGS.proposalSummary;
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white p-3 shadow-sm">
        <div>
          <Image src="/elixir-logo.png" alt="Elixir" width={72} height={24} className="mb-1.5" />
          <h2 className="text-base font-bold text-brand-indigo print:text-lg">{meta.clientName || t(s.untitledClient, locale)}</h2>
          {meta.projectName && <p className="text-[11px] text-slate-500 print:text-[12px]">{meta.projectName}</p>}
        </div>
        <div className="text-right text-[11px] text-slate-400 print:text-[12px]">
          <div>
            {t(s.generated, locale)} {generatedOn}
          </div>
          {meta.ownerName && (
            <div>
              {t(s.preparedBy, locale)} {meta.ownerName}
            </div>
          )}
          <div className="mt-0.5 font-medium uppercase tracking-wide text-brand-indigo">{statusLabel}</div>
        </div>
      </div>
      {meta.status !== "FINAL" && (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-[10px] font-medium text-amber-800 print:text-[11px]">
          {t(s.draftDisclaimer, locale)}
        </p>
      )}
    </div>
  );
}

/**
 * One printed page per onderdeel: the client header repeats at the top of
 * every page (so a single printed sheet still identifies itself), and every
 * page but the first forces a page break before it so each section starts
 * clean rather than splitting mid-table across a page boundary.
 */
function Page({ children, first }: { children: React.ReactNode; first: boolean }) {
  return <div className={`space-y-2.5 ${first ? "" : "print:break-before-page"}`}>{children}</div>;
}

export function ProposalSummary({ meta, data }: { meta: Meta; data: EstimationState }) {
  const locale = data.locale;
  const s = UI_STRINGS.proposalSummary;
  const totals = computeEstimationTotals(data);
  const generatedOn = new Date().toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });

  const enabledWorkstreams = data.standardWorkstreams.filter((ws) => ws.enabled);
  const thirdParty = data.thirdPartyIntegration;
  const elixirSync = data.elixirSyncIntegration;
  const includedStreams = elixirSync.streams.filter((stream) => stream.included);
  const statusLabel = meta.status === "FINAL" ? t(s.statusFinal, locale) : t(s.statusDraft, locale);

  const { showPhases } = groupByPhase(totals);
  // Phase label in each onderdeel's page header - only once more than one phase is in use.
  const phasePrefix = (phase: ProjectPhase | null | undefined) => {
    if (!showPhases) return "";
    const resolved = resolvePhase(phase);
    return resolved === null ? `${t(s.phaseNotApplicable, locale)} · ` : `${t(s.phase, locale)} ${resolved} · `;
  };

  const retainerText = (r: { months: number; monthlyPrice: number }) =>
    `${formatCurrency(r.monthlyPrice, locale)}/${t(s.monthShort, locale)} × ${r.months} ${t(UI_STRINGS.workstreamPanel.months, locale)}`;

  const pages: { key: string; phase?: ProjectPhase | null; content: React.ReactNode }[] = [];

  enabledWorkstreams.forEach((ws) => {
    const items = ws.items.filter((item) => item.enabled);
    const groups = groupLinkedLines(items);
    // Now that a session/interview's own Preparation/Wrap-up fold into its
    // row rather than showing as their own pills, the legend below the
    // table should only list the bands actually still visible (almost never
    // Preparation/Wrap-up themselves) - not the full static list.
    const presentBands = new Set(groups.map((g) => classifyActivity(g.main.activity)));
    const legendBands = (ws.custom ? CUSTOM_ACTIVITY_LEGEND : UNIVERSAL_ACTIVITY_LEGEND).filter((band) =>
      presentBands.has(band)
    );
    const wTotals = totals.workstreams.find((w) => w.key === ws.key)!;
    const hours = wTotals.hours;
    const retainer = wTotals.retainer;
    // Only shown per line when this onderdeel's own sessions actually span more than one phase.
    const showLinePhases = (wTotals.phaseSlices?.length ?? 1) > 1;
    const typePrefix = ws.custom ? `${t(CUSTOM_WORKSTREAM_TYPE_LABELS[ws.custom.type], locale)} · ` : "";
    const retainerPrefix = retainer ? `${retainerText(retainer)} · ` : "";
    pages.push({
      key: ws.key,
      phase: resolvePhase(ws.phase),
      content: (
        <SectionCard
          title={t(ws.label, locale)}
          subtitle={`${phasePrefix(ws.phase)}${typePrefix}${retainerPrefix}${formatHours(hours, locale)} · ${formatCurrency(wTotals.price, locale)}`}
        >
          <table className="w-full table-fixed text-left">
            <ColGroup widths={WORKSTREAM_COLS} />
            <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400 print:text-[11px]">
              <tr>
                <th className="truncate px-3 py-1 font-medium">{t(s.columnActivity, locale)}</th>
                <th className="truncate px-3 py-1 font-medium">{t(s.columnTopic, locale)}</th>
                {ws.custom ? (
                  <>
                    <th className="truncate px-3 py-1 text-right font-medium">{t(UI_STRINGS.workstreamPanel.columnHours, locale)}</th>
                    <th className="truncate px-3 py-1 text-right font-medium">{t(UI_STRINGS.workstreamPanel.columnRate, locale)}</th>
                    <th className="truncate px-3 py-1 text-right font-medium">
                      {t(UI_STRINGS.workstreamPanel.columnAmount, locale)}
                      {retainer && ` / ${t(s.monthShort, locale)}`}
                    </th>
                  </>
                ) : (
                  <>
                    <th className="truncate px-3 py-1 text-right font-medium">{t(s.columnStd, locale)}</th>
                    <th className="truncate px-3 py-1 font-medium">{t(s.columnComplexity, locale)}</th>
                    <th className="truncate px-3 py-1 text-right font-medium">
                      {t(s.columnFinal, locale)}
                      {retainer && ` / ${t(s.monthShort, locale)}`}
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {groups.map(({ main, childItems }) => {
                // A session/interview reads as one all-inclusive deliverable
                // here - its own linked Preparation/Wrap-up/Setup lines are
                // folded into this one row's totals rather than listed as
                // separate "Setup"/"Wrap-up" rows, so a client sees what a
                // session or interview costs in total, not an itemized
                // breakdown of its own prep/write-up mechanics. A standalone
                // line with nothing linked to it (e.g. a workstream's own
                // Setup/build work) renders exactly as before.
                const groupItems = [main, ...childItems];
                const activityStyle = ACTIVITY_STYLES[classifyActivity(main.activity)];
                const combinedStandard = groupItems.reduce((sum, it) => sum + it.standardEffort, 0);
                const combinedFinal = groupItems.reduce((sum, it) => sum + lineItemFinalEffort(it, ws), 0);
                const combinedPrice = groupItems.reduce((sum, it) => sum + lineItemPrice(it, ws), 0);
                // A single effective rate only makes sense to show when there's
                // nothing else in the group that might carry a different one.
                const singleRate = childItems.length === 0 ? lineItemRate(main, ws) : null;
                return (
                  <tr key={main.id} className={`${activityStyle.rowBg} print:break-inside-avoid`}>
                    <td className="px-3 py-1">
                      <ActivityPill activity={main.activity} locale={locale} />
                    </td>
                    <td className="px-3 py-1 text-brand-ink">
                      <div className="truncate">{t(main.topic, locale)}</div>
                      <LineItemNote comment={main.comment} locale={locale} />
                      {(() => {
                        // A linked line sometimes carries the exact same
                        // Content text as its session (a V3-template
                        // artifact) - skip repeating it verbatim once it's
                        // already shown above.
                        const seen = new Set(main.comment ? [main.comment.en] : []);
                        return childItems.map((c) => {
                          if (!c.comment || seen.has(c.comment.en)) return null;
                          seen.add(c.comment.en);
                          return <LineItemNote key={c.id} comment={c.comment} locale={locale} />;
                        });
                      })()}
                      {showLinePhases && (
                        <PhasePill phase={resolveLinePhase(main.phase, wTotals.phase)} locale={locale} />
                      )}
                    </td>
                    {ws.custom ? (
                      // Client-specific lines are priced per line (own rate possible), so show hours, rate and amount.
                      <>
                        <td className="px-3 py-1 text-right tabular-nums text-slate-600">
                          {formatHours(combinedFinal, locale)}
                        </td>
                        <td className="px-3 py-1 text-right tabular-nums text-slate-600">
                          {singleRate !== null ? formatCurrency(singleRate, locale) : "—"}
                        </td>
                        <td className="px-3 py-1 text-right tabular-nums font-medium text-brand-ink">
                          {formatCurrency(combinedPrice, locale)}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-1 text-right tabular-nums text-slate-600">{combinedStandard}</td>
                        <td className="px-3 py-1">
                          <ComplexityPill level={main.complexity} />
                        </td>
                        <td className="px-3 py-1 text-right tabular-nums font-medium text-brand-ink">
                          {formatHours(combinedFinal, locale)}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
              {groups.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-2 text-center text-slate-400">
                    {t(s.noLineItems, locale)}
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              {retainer && (
                <tr className="border-t border-slate-200 bg-slate-50 text-brand-ink">
                  <td className="px-3 py-1" colSpan={4}>
                    {t(UI_STRINGS.workstreamPanel.perMonth, locale)} &middot; {formatHours(retainer.monthlyHours, locale)}
                  </td>
                  <td className="px-3 py-1 text-right tabular-nums">{formatCurrency(retainer.monthlyPrice, locale)}</td>
                </tr>
              )}
              <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-brand-ink">
                <td className="px-3 py-1" colSpan={4}>
                  {retainer
                    ? `${t(UI_STRINGS.workstreamPanel.totalOverMonths, locale)} ${retainer.months} ${t(UI_STRINGS.workstreamPanel.months, locale)}`
                    : t(s.total, locale)}
                </td>
                <td className="px-3 py-1 text-right tabular-nums">{formatHours(hours, locale)}</td>
              </tr>
              <tr className="bg-slate-50 text-brand-ink">
                <td className="px-3 py-1" colSpan={4}>
                  {t(UI_STRINGS.workstreamPanel.budget, locale)}
                </td>
                <td className="px-3 py-1 text-right tabular-nums">{formatCurrency(wTotals.price, locale)}</td>
              </tr>
              {wTotals.range && (
                <tr className="bg-slate-50 text-slate-500" title={t(UI_STRINGS.workstreamPanel.rangeTitle, locale)}>
                  <td className="px-3 py-1" colSpan={4}>
                    {t(UI_STRINGS.workstreamPanel.rangeGroupLabel, locale)} ({formatHours(wTotals.range.lowHours, locale)}
                    &ndash;{formatHours(wTotals.range.highHours, locale)})
                  </td>
                  <td className="px-3 py-1 text-right tabular-nums">
                    {formatCurrency(wTotals.range.lowPrice, locale)}&ndash;{formatCurrency(wTotals.range.highPrice, locale)}
                  </td>
                </tr>
              )}
              <tr className="bg-slate-50 text-slate-600">
                <td className="px-3 py-1" colSpan={4}>
                  {t(UI_STRINGS.workstreamPanel.projectManagement, locale)} ({formatPercent(wTotals.pmPercent)} &middot;{" "}
                  {formatHours(wTotals.pmHours, locale)})
                </td>
                <td className="px-3 py-1 text-right tabular-nums">{formatCurrency(wTotals.pmPrice, locale)}</td>
              </tr>
              <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-brand-ink">
                <td className="px-3 py-1" colSpan={4}>
                  {t(UI_STRINGS.workstreamPanel.total, locale)}
                </td>
                <td className="px-3 py-1 text-right tabular-nums">
                  {formatCurrency(wTotals.price + wTotals.pmPrice, locale)}
                </td>
              </tr>
            </tfoot>
          </table>
          <PanelLegend
            variant="standard"
            position="bottom"
            sessionHours={complexityHoursByBand(ws.sessionComplexity)}
            setupHours={complexityHoursByBand(ws.setupComplexity)}
            comments={complexityCommentsByBand(ws.sessionComplexity)}
            activityBands={legendBands}
            locale={locale}
          />
        </SectionCard>
      ),
    });
  });

  if (thirdParty.enabled) {
    pages.push({
      key: "third_party_integration",
      phase: resolvePhase(thirdParty.phase),
      content: (
        <SectionCard
          title={t(s.thirdPartyIntegration, locale)}
          subtitle={`${phasePrefix(thirdParty.phase)}${formatHours(totals.thirdParty.hours, locale)} · ${formatCurrency(totals.thirdParty.price, locale)}`}
        >
          <table className="w-full table-fixed text-left">
            <ColGroup widths={THIRD_PARTY_COLS} />
            <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400 print:text-[11px]">
              <tr>
                <th className="truncate px-3 py-1 font-medium">{t(s.columnActivity, locale)}</th>
                <th className="truncate px-3 py-1 font-medium">{t(s.columnTopic, locale)}</th>
                <th className="truncate px-3 py-1 font-medium">{t(s.columnFrom, locale)}</th>
                <th className="truncate px-3 py-1 font-medium">{t(s.columnTo, locale)}</th>
                <th className="truncate px-3 py-1 font-medium">{t(s.columnComplexity, locale)}</th>
                <th className="truncate px-3 py-1 text-right font-medium">{t(s.columnHours, locale)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {thirdParty.items
                .filter((item) => item.enabled)
                .map((item) => {
                  const activityStyle = ACTIVITY_STYLES[classifyActivity(item.activity)];
                  return (
                    <tr key={item.id} className={`${activityStyle.rowBg} print:break-inside-avoid`}>
                      <td className="px-3 py-1">
                        <ActivityPill activity={item.activity} locale={locale} />
                      </td>
                      <td className="truncate px-3 py-1 text-brand-ink">{t(item.topic, locale)}</td>
                      <td className="truncate px-3 py-1 text-slate-600">{item.from || "—"}</td>
                      <td className="truncate px-3 py-1 text-slate-600">{item.to || "—"}</td>
                      <td className="px-3 py-1">
                        <ComplexityPill level={item.complexity} />
                      </td>
                      <td className="px-3 py-1 text-right tabular-nums font-medium text-brand-ink">
                        {formatHours(thirdPartyLineItemHours(item, thirdParty), locale)}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-brand-ink">
                <td className="px-3 py-1" colSpan={5}>
                  {t(s.total, locale)}
                </td>
                <td className="px-3 py-1 text-right tabular-nums">{formatHours(totals.thirdParty.hours, locale)}</td>
              </tr>
              <tr className="bg-slate-50 text-brand-ink">
                <td className="px-3 py-1" colSpan={5}>
                  {t(UI_STRINGS.workstreamPanel.budget, locale)}
                </td>
                <td className="px-3 py-1 text-right tabular-nums">{formatCurrency(totals.thirdParty.price, locale)}</td>
              </tr>
              <tr className="bg-slate-50 text-slate-600">
                <td className="px-3 py-1" colSpan={5}>
                  {t(UI_STRINGS.workstreamPanel.projectManagement, locale)} ({formatPercent(totals.pmPercent)} &middot;{" "}
                  {formatHours(totals.thirdParty.pmHours, locale)})
                </td>
                <td className="px-3 py-1 text-right tabular-nums">{formatCurrency(totals.thirdParty.pmPrice, locale)}</td>
              </tr>
              <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-brand-ink">
                <td className="px-3 py-1" colSpan={5}>
                  {t(UI_STRINGS.workstreamPanel.total, locale)}
                </td>
                <td className="px-3 py-1 text-right tabular-nums">
                  {formatCurrency(totals.thirdParty.price + totals.thirdParty.pmPrice, locale)}
                </td>
              </tr>
            </tfoot>
          </table>
          <PanelLegend
            variant="thirdParty"
            showActivity={false}
            position="bottom"
            sessionHours={complexityHoursByBand(thirdParty.sessionComplexity)}
            setupHours={complexityHoursByBand(thirdParty.setupComplexity)}
            comments={complexityCommentsByBand(thirdParty.sessionComplexity)}
            locale={locale}
          />
        </SectionCard>
      ),
    });
  }

  if (elixirSync.enabled) {
    pages.push({
      key: "elixirsync_integration",
      phase: resolvePhase(elixirSync.phase),
      content: (
        <SectionCard
          title={t(s.elixirSyncIntegration, locale)}
          subtitle={`${phasePrefix(elixirSync.phase)}${formatHours(totals.elixirSync.hours, locale)} · ${formatCurrency(totals.elixirSync.price, locale)}`}
        >
          <table className="w-full table-fixed text-left">
            <ColGroup widths={ELIXIRSYNC_COLS} />
            <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400 print:text-[11px]">
              <tr>
                <th className="truncate px-3 py-1 font-medium">{t(s.columnStream, locale)}</th>
                <th className="truncate px-3 py-1 text-right font-medium">{t(s.columnRealisticEffort, locale)}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {includedStreams.map((stream) => {
                const hours = stream.items.reduce((sum, item) => sum + item.realistic, 0);
                return (
                  <tr key={stream.id} className="print:break-inside-avoid">
                    <td className="truncate px-3 py-1 text-brand-ink">{stream.label}</td>
                    <td className="px-3 py-1 text-right tabular-nums font-medium text-brand-ink">
                      {formatHours(hours, locale)}
                    </td>
                  </tr>
                );
              })}
              {includedStreams.length === 0 && (
                <tr>
                  <td colSpan={2} className="px-3 py-2 text-center text-slate-400">
                    {t(s.noStreamsSelected, locale)}
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-brand-ink">
                <td className="px-3 py-1">{t(s.total, locale)}</td>
                <td className="px-3 py-1 text-right tabular-nums">{formatHours(totals.elixirSync.hours, locale)}</td>
              </tr>
              <tr className="bg-slate-50 text-brand-ink">
                <td className="px-3 py-1">{t(UI_STRINGS.workstreamPanel.budget, locale)}</td>
                <td className="px-3 py-1 text-right tabular-nums">{formatCurrency(totals.elixirSync.price, locale)}</td>
              </tr>
              <tr className="bg-slate-50 text-slate-600">
                <td className="px-3 py-1">
                  {t(UI_STRINGS.workstreamPanel.projectManagement, locale)} ({formatPercent(totals.pmPercent)} &middot;{" "}
                  {formatHours(totals.elixirSync.pmHours, locale)})
                </td>
                <td className="px-3 py-1 text-right tabular-nums">{formatCurrency(totals.elixirSync.pmPrice, locale)}</td>
              </tr>
              <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-brand-ink">
                <td className="px-3 py-1">{t(UI_STRINGS.workstreamPanel.total, locale)}</td>
                <td className="px-3 py-1 text-right tabular-nums">
                  {formatCurrency(totals.elixirSync.price + totals.elixirSync.pmPrice, locale)}
                </td>
              </tr>
            </tfoot>
          </table>
          <p className="border-t border-slate-100 px-3 py-1 text-[10px] text-slate-400 print:text-[11px]">
            {t(s.technicalBreakdownNote, locale)}
          </p>
        </SectionCard>
      ),
    });
  }

  pages.push({
    key: "overview",
    content: (
      <SectionCard title={t(s.overview, locale)}>
        <PhaseOverviewTable totals={totals} locale={locale} accent />
      </SectionCard>
    ),
  });

  pages.push({
    key: "sessions_overview",
    content: (
      <SectionCard title={t(s.sessionsOverview, locale)}>
        <SessionsOverviewTable workstreams={enabledWorkstreams} locale={locale} />
      </SectionCard>
    ),
  });

  // Only when Planning is actually in use for this estimation, and at least
  // one workstream has something scheduled - otherwise there's no timeline
  // to draw (same "leave it out rather than show nothing" convention as
  // Sessions overview above).
  if (data.planningEnabled) {
    const ganttRows = workstreamGanttRows(data);
    if (ganttRows.length > 0) {
      pages.push({
        key: "planning_overview",
        content: (
          <SectionCard title={t(s.planningOverview, locale)} subtitle={t(s.planningOverviewIntro, locale)}>
            <ProposalGanttChart rows={ganttRows} phaseRanges={phaseGanttRanges(data)} locale={locale} />
          </SectionCard>
        ),
      });
    }
  }

  // Onderdeel pages follow delivery order (stable within a phase).
  // (Overview has no phase and is moved to the front below; "n.v.t." pages go last.)
  const pageOrder = (phase: ProjectPhase | null | undefined) => (phase === undefined ? 0 : phase === null ? 4 : phase);
  pages.sort((a, b) => pageOrder(a.phase) - pageOrder(b.phase));

  // Grand total leads instead of trailing - both on screen and as the PDF's first page.
  const overviewIndex = pages.findIndex((page) => page.key === "overview");
  if (overviewIndex > 0) {
    const [overviewPage] = pages.splice(overviewIndex, 1);
    pages.unshift(overviewPage);
  }
  // Sessions overview, then Planning overview, follow right behind the grand
  // total, ahead of every onderdeel page.
  const sessionsOverviewIndex = pages.findIndex((page) => page.key === "sessions_overview");
  if (sessionsOverviewIndex > 1) {
    const [sessionsOverviewPage] = pages.splice(sessionsOverviewIndex, 1);
    pages.splice(1, 0, sessionsOverviewPage);
  }
  const planningOverviewIndex = pages.findIndex((page) => page.key === "planning_overview");
  if (planningOverviewIndex > 2) {
    const [planningOverviewPage] = pages.splice(planningOverviewIndex, 1);
    pages.splice(2, 0, planningOverviewPage);
  }

  return (
    <div className="mx-auto max-w-[960px] space-y-6 text-xs print:max-w-none print:space-y-0 print:text-sm">
      {pages.map((page, i) => (
        <Page key={page.key} first={i === 0}>
          <ProposalHeader meta={meta} locale={locale} generatedOn={generatedOn} statusLabel={statusLabel} />
          {page.content}
        </Page>
      ))}
    </div>
  );
}
