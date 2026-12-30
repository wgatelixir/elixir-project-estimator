"use client";

import { Fragment } from "react";
import Image from "next/image";
import type { EstimationState, EstimationStatus, Locale, ProjectPhase, StandardWorkstream } from "@/lib/types";
import {
  computeEstimationTotals,
  groupByPhase,
  resolvePhase,
  resolveLinePhase,
  lineItemFinalEffort,
  lineItemOccurrences,
  lineItemPeopleCount,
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
import { allOccurrences, chipDays, parseISODate, toISODate, type PlannedOccurrence } from "@/lib/planning";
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
// People/Occurrences carry more client-facing weight than the template's own
// "Standard" baseline hours (how many Elixir people are involved, how many
// times a session/interview runs) - shown as their own columns instead, and
// the Std column dropped. Two separate widths since the two table shapes no
// longer have the same column count once Std only ever applied to one of them.
const WORKSTREAM_COLS_STANDARD = ["12%", "40%", "10%", "9%", "15%", "14%"];
const WORKSTREAM_COLS_CUSTOM = ["12%", "30%", "10%", "9%", "10%", "12%", "17%"];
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
const SESSIONS_OVERVIEW_COLS_WITH_OTHER = ["30%", "10%", "14%", "10%", "14%", "10%", "12%"];

/**
 * A dedicated "only the sessions" page: per workstream, Session hours/price
 * (always including Preparation and Wrap-up) against Setup hours/price - see
 * workstreamSessionSetupSplit for the fold-in rules, plus an "Other" block
 * (Consulting, Risk Buffer, ...) when any line uses it, so the page always
 * adds up to each workstream's budget. A workstream with nothing in any block
 * is left out rather than shown as a row of dashes.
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
        otherHours: split.otherHours * months,
        otherPrice: split.otherPrice * months,
      };
    })
    .filter((row) => row.sessionHours > 0 || row.setupHours > 0 || row.otherHours > 0);

  const sum = (pick: (r: (typeof rows)[number]) => number) => rows.reduce((acc, r) => acc + pick(r), 0);
  // The Other block (Consulting, Risk Buffer, ...) only appears once something
  // in this estimation actually uses it, so the common case keeps its two
  // blocks - but whenever it's used, it's shown, so the page always adds up.
  const showOther = rows.some((r) => r.otherHours > 0);
  const blocks = [
    { key: "session", label: s.columnSession, hours: (r: (typeof rows)[number]) => r.sessionHours, price: (r: (typeof rows)[number]) => r.sessionPrice },
    { key: "setup", label: s.columnSetup, hours: (r: (typeof rows)[number]) => r.setupHours, price: (r: (typeof rows)[number]) => r.setupPrice },
    ...(showOther
      ? [{ key: "other", label: s.columnOther, hours: (r: (typeof rows)[number]) => r.otherHours, price: (r: (typeof rows)[number]) => r.otherPrice }]
      : []),
  ];

  return (
    <table className="w-full table-fixed text-left">
      <ColGroup widths={showOther ? SESSIONS_OVERVIEW_COLS_WITH_OTHER : SESSIONS_OVERVIEW_COLS} />
      <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400 print:text-[11px]">
        <tr>
          <th rowSpan={2} className="truncate px-3 py-1 align-bottom font-medium">
            {t(s.columnWorkstream, locale)}
          </th>
          {blocks.map((b) => (
            <th key={b.key} colSpan={2} className="truncate border-l border-slate-100 px-3 py-1 text-center font-medium">
              {t(b.label, locale)}
            </th>
          ))}
        </tr>
        <tr>
          {blocks.map((b) => (
            <Fragment key={b.key}>
              <th className="truncate border-l border-slate-100 px-3 py-1 text-right font-medium">{t(s.columnHours, locale)}</th>
              <th className="truncate px-3 py-1 text-right font-medium">{t(s.columnPrice, locale)}</th>
            </Fragment>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-200">
        {rows.map((row) => (
          <tr key={row.ws.key} className="print:break-inside-avoid">
            <td className="truncate px-3 py-1 text-brand-ink">{t(row.ws.label, locale)}</td>
            {blocks.map((b) => (
              <Fragment key={b.key}>
                <td className="border-l border-slate-100 px-3 py-1 text-right tabular-nums text-slate-600">
                  {b.hours(row) > 0 ? formatHours(b.hours(row), locale) : "—"}
                </td>
                <td className="px-3 py-1 text-right tabular-nums font-medium text-brand-ink">
                  {b.hours(row) > 0 ? formatCurrency(b.price(row), locale) : "—"}
                </td>
              </Fragment>
            ))}
          </tr>
        ))}
        {rows.length === 0 && (
          <tr>
            <td colSpan={1 + blocks.length * 2} className="px-3 py-2 text-center text-slate-400">
              {t(s.noLineItems, locale)}
            </td>
          </tr>
        )}
      </tbody>
      <tfoot>
        <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-brand-ink">
          <td className="px-3 py-1">{t(s.total, locale)}</td>
          {blocks.map((b) => (
            <Fragment key={b.key}>
              <td className="border-l border-slate-100 px-3 py-1 text-right tabular-nums">{formatHours(sum(b.hours), locale)}</td>
              <td className="px-3 py-1 text-right tabular-nums">{formatCurrency(sum(b.price), locale)}</td>
            </Fragment>
          ))}
        </tr>
      </tfoot>
    </table>
  );
}

interface CalendarDayCell {
  date: string;
  inMonth: boolean;
}

/** A Sunday-start 6x7 grid covering `month` (0-indexed) plus the lead/trail days needed to fill whole weeks - same shape as the editor's own PlanningCalendar, minus the drag-and-drop/today-highlighting a static print page has no use for. */
function buildStaticMonthGrid(year: number, month: number): CalendarDayCell[] {
  const firstOfMonth = new Date(Date.UTC(year, month, 1));
  const gridStart = new Date(firstOfMonth);
  gridStart.setUTCDate(gridStart.getUTCDate() - firstOfMonth.getUTCDay());
  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(gridStart);
    d.setUTCDate(gridStart.getUTCDate() + i);
    cells.push({ date: toISODate(d), inMonth: d.getUTCMonth() === month });
  }
  return cells;
}

/**
 * A static, print-safe month-by-month calendar: every scheduled Session/
 * Interview (or other standalone line) shown on its own date, one small grid
 * per calendar month from the earliest to the latest scheduled date -
 * however many that spans. A linked Preparation/Wrap-up/Setup occurrence is
 * never shown on its own - same reasoning as the all-inclusive session/
 * interview rows on the onderdeel pages below: a client reads "Strategy
 * Interview on 11 January", not three separate entries for its own prep and
 * write-up. Colored by workstream (same palette PlanningGantt's bars use)
 * so sessions from the same workstream read as a group at a glance.
 */
function ProposalCalendar({
  occurrences,
  workstreamOrder,
  locale,
}: {
  occurrences: PlannedOccurrence[];
  workstreamOrder: string[];
  locale: Locale;
}) {
  const weekdays = t(UI_STRINGS.planningPage.weekdaysShort, locale).split(",");

  // A multi-day occurrence (an end date set) shows up on every day of its
  // range, and a block of more than 8 hours per person on each day of its
  // parts - same convention as the editor's own PlanningCalendar (chipDays).
  const byDate = new Map<string, { topic: string; wsKey: string; tentative: boolean }[]>();
  for (const occ of occurrences) {
    for (const c of chipDays(occ)) {
      const list = byDate.get(c.day) ?? [];
      list.push({ topic: occ.topic[locale], wsKey: occ.wsKey, tentative: occ.tentative });
      byDate.set(c.day, list);
    }
  }

  // Occurrences planned in a month without a date yet: listed under that month's grid, not on a day.
  const monthOnly = new Map<string, { topic: string; wsKey: string }[]>();
  for (const occ of occurrences) {
    if (occ.date || !occ.month) continue;
    const list = monthOnly.get(occ.month) ?? [];
    list.push({ topic: occ.topic[locale], wsKey: occ.wsKey });
    monthOnly.set(occ.month, list);
  }

  const sortedDates = [...byDate.keys(), ...[...monthOnly.keys()].map((m) => `${m}-01`)].sort();
  if (sortedDates.length === 0) return null;
  const lastOfLastMonth = (() => {
    const m = sortedDates[sortedDates.length - 1].slice(0, 7);
    return `${m}-01`;
  })();

  const months: { year: number; month: number }[] = [];
  const first = parseISODate(sortedDates[0]);
  const lastDate = parseISODate(lastOfLastMonth);
  const cursor = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), 1));
  const endCursor = new Date(Date.UTC(lastDate.getUTCFullYear(), lastDate.getUTCMonth(), 1));
  while (cursor.getTime() <= endCursor.getTime()) {
    months.push({ year: cursor.getUTCFullYear(), month: cursor.getUTCMonth() });
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }

  const colorFor = (wsKey: string) => BAR_COLORS[Math.max(0, workstreamOrder.indexOf(wsKey)) % BAR_COLORS.length];

  return (
    <div className="space-y-4 p-3">
      {occurrences.some((occ) => occ.tentative) && <p className="text-[11px] text-slate-500 print:text-[12px]">{t(UI_STRINGS.autoPlan.proposalNote, locale)}</p>}
      {months.map(({ year, month }) => {
        const cells = buildStaticMonthGrid(year, month);
        const monthLabel = new Date(Date.UTC(year, month, 1)).toLocaleDateString(locale === "nl" ? "nl-NL" : "en-GB", {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        });
        return (
          <div key={`${year}-${month}`} className="print:break-inside-avoid">
            <div className="mb-1.5 text-xs font-semibold capitalize text-brand-ink print:text-sm">{monthLabel}</div>
            <div className="grid grid-cols-7 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 text-[10px]">
              {weekdays.map((wd) => (
                <div key={wd} className="bg-slate-50 px-1 py-1 text-center font-medium text-slate-500 print:text-[11px]">
                  {wd}
                </div>
              ))}
              {cells.map((cell) => {
                const dayItems = cell.inMonth ? (byDate.get(cell.date) ?? []) : [];
                return (
                  <div key={cell.date} className={`min-h-[42px] p-1 ${cell.inMonth ? "bg-white" : "bg-slate-50/60"}`}>
                    {cell.inMonth && (
                      <div className="text-right text-[9px] text-slate-400 print:text-[10px]">{Number(cell.date.slice(8, 10))}</div>
                    )}
                    <div className="mt-0.5 space-y-0.5">
                      {dayItems.map((it, i) => (
                        <div
                          key={i}
                          className={`whitespace-normal break-words rounded px-1 py-0.5 text-[9px] font-medium leading-snug text-white print:text-[10px] ${colorFor(it.wsKey)} ${it.tentative ? "outline-dashed outline-1 -outline-offset-2 outline-white" : ""}`}
                          title={it.topic}
                        >
                          {it.topic}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            {(monthOnly.get(`${year}-${String(month + 1).padStart(2, "0")}`) ?? []).length > 0 && (
              <div className="mt-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-50/60 p-1.5">
                <div className="mb-1 text-[10px] font-semibold text-slate-500 print:text-[11px]">{t(UI_STRINGS.planningPage.proposalMonthOnlyTitle, locale)}</div>
                <div className="flex flex-wrap gap-1">
                  {(monthOnly.get(`${year}-${String(month + 1).padStart(2, "0")}`) ?? []).map((it, i) => (
                    <div key={i} className={`whitespace-normal break-words rounded px-1 py-0.5 text-[9px] font-medium leading-snug text-white print:text-[10px] ${colorFor(it.wsKey)}`}>
                      {it.topic}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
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
    // Only relevant when at least one row here actually folds in its own
    // Preparation/Wrap-up - a workstream with nothing linked (e.g. a custom
    // workstream priced purely as Consulting) has nothing for the note to
    // explain.
    const hasLinkedGroups = groups.some((g) => g.childItems.length > 0);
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
            <ColGroup widths={ws.custom ? WORKSTREAM_COLS_CUSTOM : WORKSTREAM_COLS_STANDARD} />
            <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400 print:text-[11px]">
              <tr>
                <th className="truncate px-3 py-1 font-medium">{t(s.columnActivity, locale)}</th>
                <th className="truncate px-3 py-1 font-medium">{t(s.columnTopic, locale)}</th>
                <th className="truncate px-3 py-1 text-right font-medium">{t(UI_STRINGS.workstreamPanel.columnPeopleCount, locale)}</th>
                <th className="truncate px-3 py-1 text-right font-medium">{t(s.columnOccurrencesShort, locale)}</th>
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
                const combinedFinal = groupItems.reduce((sum, it) => sum + lineItemFinalEffort(it, ws), 0);
                const combinedPrice = groupItems.reduce((sum, it) => sum + lineItemPrice(it, ws), 0);
                // A single effective rate only makes sense to show when there's
                // nothing else in the group that might carry a different one.
                const singleRate = childItems.length === 0 ? lineItemRate(main, ws) : null;
                // The session/interview's own people/occurrences count - not
                // summed across the group, since these describe the booking
                // itself (how many people attend, how many times it runs),
                // not something that compounds across its own prep/wrap-up.
                const mainPeopleCount = lineItemPeopleCount(main);
                const mainOccurrences = lineItemOccurrences(main);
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
                    <td className="px-3 py-1 text-right tabular-nums text-slate-600">{mainPeopleCount}</td>
                    <td className="px-3 py-1 text-right tabular-nums text-slate-600">{mainOccurrences}</td>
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
          {hasLinkedGroups && (
            <p className="border-t border-slate-100 px-3 py-1 text-[10px] text-slate-400 print:text-[11px]">
              {t(s.finalHoursIncludeNote, locale)}
            </p>
          )}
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
        <p className="border-t border-slate-100 px-3 py-1 text-[10px] text-slate-400 print:text-[11px]">
          {t(s.finalHoursIncludeNote, locale)}
        </p>
      </SectionCard>
    ),
  });

  // Only when Planning is actually in use for this estimation, and at least
  // one session/interview (or other standalone line) has an actual date -
  // otherwise there's no calendar to draw (same "leave it out rather than
  // show nothing" convention as Sessions overview above). A linked
  // Preparation/Wrap-up/Setup occurrence never shows on its own, so it's
  // excluded here rather than just left unrendered by ProposalCalendar.
  if (data.planningEnabled) {
    const calendarOccurrences = allOccurrences(data).filter((occ) => occ.linkedTo === null && (occ.date || occ.month));
    if (calendarOccurrences.length > 0) {
      pages.push({
        key: "planning_overview",
        content: (
          <SectionCard title={t(s.planningOverview, locale)} subtitle={t(s.planningOverviewIntro, locale)}>
            <ProposalCalendar
              occurrences={calendarOccurrences}
              workstreamOrder={enabledWorkstreams.map((ws) => ws.key)}
              locale={locale}
            />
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
