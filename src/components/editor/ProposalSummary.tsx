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
const WORKSTREAM_COLS = ["13%", "39%", "9%", "22%", "17%"];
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
    <span className={`inline-flex items-center whitespace-nowrap rounded px-1 py-0.5 text-[11px] font-medium ${style.badge}`}>
      {t(style.label, locale)}
    </span>
  );
}

function ComplexityPill({ level }: { level: string }) {
  const style = COMPLEXITY_STYLES[classifyComplexity(level)];
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded px-1 py-0.5 text-[11px] font-medium ${style.badge}`}>
      {level}
    </span>
  );
}

/** Shown next to a line's topic only when its onderdeel's own lines span more than one phase. */
function PhasePill({ phase, locale }: { phase: ProjectPhase | null; locale: Locale }) {
  const s = UI_STRINGS.proposalSummary;
  return (
    <span className="mt-0.5 inline-flex w-fit items-center whitespace-nowrap rounded bg-brand-indigo/10 px-1 py-0.5 text-[10px] font-medium text-brand-indigo">
      {phase === null ? t(s.phaseNotApplicable, locale) : `${t(s.phase, locale)} ${phase}`}
    </span>
  );
}

const SESSIONS_OVERVIEW_COLS = ["28%", "16%", "20%", "16%", "20%"];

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
      <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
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
      <div className="flex items-baseline justify-between gap-3 bg-brand-indigo px-3 py-1.5 text-white">
        <h3 className="text-xs font-semibold">{title}</h3>
        {subtitle && <span className="text-[11px] text-white/80">{subtitle}</span>}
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
          <h2 className="text-base font-bold text-brand-indigo">{meta.clientName || t(s.untitledClient, locale)}</h2>
          {meta.projectName && <p className="text-[11px] text-slate-500">{meta.projectName}</p>}
        </div>
        <div className="text-right text-[11px] text-slate-400">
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
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-[10px] font-medium text-amber-800">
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
            <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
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
              {items.map((item) => {
                const activityStyle = ACTIVITY_STYLES[classifyActivity(item.activity)];
                return (
                  <tr key={item.id} className={`${activityStyle.rowBg} print:break-inside-avoid`}>
                    <td className="px-3 py-1">
                      <ActivityPill activity={item.activity} locale={locale} />
                    </td>
                    <td className="px-3 py-1 text-brand-ink">
                      <div className="truncate">{t(item.topic, locale)}</div>
                      <LineItemNote comment={item.comment} locale={locale} />
                      {showLinePhases && (
                        <PhasePill phase={resolveLinePhase(item.phase, wTotals.phase)} locale={locale} />
                      )}
                    </td>
                    {ws.custom ? (
                      // Client-specific lines are priced per line (own rate possible), so show hours, rate and amount.
                      <>
                        <td className="px-3 py-1 text-right tabular-nums text-slate-600">
                          {formatHours(lineItemFinalEffort(item, ws), locale)}
                        </td>
                        <td className="px-3 py-1 text-right tabular-nums text-slate-600">
                          {formatCurrency(lineItemRate(item, ws), locale)}
                        </td>
                        <td className="px-3 py-1 text-right tabular-nums font-medium text-brand-ink">
                          {formatCurrency(lineItemPrice(item, ws), locale)}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="px-3 py-1 text-right tabular-nums text-slate-600">{item.standardEffort}</td>
                        <td className="px-3 py-1">
                          <ComplexityPill level={item.complexity} />
                        </td>
                        <td className="px-3 py-1 text-right tabular-nums font-medium text-brand-ink">
                          {formatHours(lineItemFinalEffort(item, ws), locale)}
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
              {items.length === 0 && (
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
            activityBands={ws.custom ? CUSTOM_ACTIVITY_LEGEND : UNIVERSAL_ACTIVITY_LEGEND}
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
            <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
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
            <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wide text-slate-400">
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
          <p className="border-t border-slate-100 px-3 py-1 text-[10px] text-slate-400">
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
  // Sessions overview follows right behind the grand total, ahead of every onderdeel page.
  const sessionsOverviewIndex = pages.findIndex((page) => page.key === "sessions_overview");
  if (sessionsOverviewIndex > 1) {
    const [sessionsOverviewPage] = pages.splice(sessionsOverviewIndex, 1);
    pages.splice(1, 0, sessionsOverviewPage);
  }

  return (
    <div className="mx-auto max-w-[960px] space-y-6 text-xs print:space-y-0">
      {pages.map((page, i) => (
        <Page key={page.key} first={i === 0}>
          <ProposalHeader meta={meta} locale={locale} generatedOn={generatedOn} statusLabel={statusLabel} />
          {page.content}
        </Page>
      ))}
    </div>
  );
}
