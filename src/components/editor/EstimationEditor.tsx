"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type {
  ElixirSyncIntegrationState,
  EstimationRecord,
  EstimationState,
  EstimationStatus,
  HubSpotLicenseState,
  Locale,
  OpportunityPhase,
  ProjectPhase,
  StandardWorkstream,
  TeamState,
  ThirdPartyIntegrationState,
} from "@/lib/types";
import { computeEstimationTotals } from "@/lib/calculations";
import { formatCurrency, formatHours } from "@/lib/format";
import { createDefaultHubSpotLicenseState } from "@/lib/hubspotPricing";
import { DEFAULT_SERVICE_RATE } from "@/lib/templates";
import { migrateLegacyLocaleFields } from "@/lib/migrateLegacyLocale";
import { migrateActivityTypes } from "@/lib/migrateActivityTypes";
import { migrateAssignees } from "@/lib/migrateAssignees";
import { applyDefaultRoles } from "@/lib/defaultRoles";
import { isLegacyTemplate, upgradeToCurrentTemplate } from "@/lib/upgradeTemplate";
import { backfillTemplateLinks } from "@/lib/lineLinks";
import { refreshTemplateComments } from "@/lib/templateComments";
import { FEATURES } from "@/lib/features";
import { buildEstimationExport, exportFileBaseName } from "@/lib/export/model";
import { estimationToJson, estimationToXlsx } from "@/lib/export/exportEstimation";
import { t, UI_STRINGS } from "@/lib/i18n";
import { TopBar } from "./TopBar";
import { SummarySidebar } from "./SummarySidebar";
import { EditorNav, type NavGroup } from "./EditorNav";
import { CoverPage } from "./CoverPage";
import { PhasePage } from "./PhasePage";
import { RatesPanel } from "./RatesPanel";
import { OverviewPanel } from "./OverviewPanel";
import { WorkstreamPanel } from "./WorkstreamPanel";
import { ThirdPartyPanel } from "./ThirdPartyPanel";
import { ElixirSyncPanel } from "./ElixirSyncPanel";
import { HubSpotLicensePanel } from "./HubSpotLicensePanel";
import { PlanningPage } from "./PlanningPage";
import { ClaudePromptsPanel } from "./ClaudePromptsPanel";
import { CapacityPanel } from "./CapacityPanel";
import type { ClaudePromptsState } from "@/lib/claudePrompts";
import { ProposalSummary } from "./ProposalSummary";
import { FOUNDATION_KEYS, HUB_KEYS } from "@/lib/workstreamGroups";
import { isCustomWorkstream } from "@/lib/customWorkstreams";
import {
  Blocks,
  Calculator,
  Calendar,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LayoutGrid,
  Plug,
  Printer,
  Receipt,
  RefreshCw,
  Save,
  Sparkles,
  Users,
  Wrench,
  iconProps,
} from "@/components/ui/icons";

const COVER_TAB_ID = "cover";
const PHASE_TAB_ID = "phase";
const OVERVIEW_TAB_ID = "overview";
const RATES_TAB_ID = "rates";
const HUBSPOT_LICENSE_TAB_ID = "hubspot_license";
const PLANNING_TAB_ID = "planning";
const PROPOSAL_TAB_ID = "proposal_summary";
const CLAUDE_TAB_ID = "claude_prompts";
const CAPACITY_TAB_ID = "capacity";

// Migrates topic/label/comment fields saved before bilingual support
// existed (see migrateLegacyLocale.ts for why that needs a real template
// lookup, not just string-duplication), rewrites pre-merge activity
// literals (see migrateActivityTypes.ts), and backfills `hubspotLicense` /
// `locale` for estimations saved before those fields existed - rather than
// requiring another DB migration for fields that default to "not included"
// / "English" anyway.
function normalizeEstimationState(data: EstimationState, team: TeamState): EstimationState {
  return {
    ...applyDefaultRoles(refreshTemplateComments(backfillTemplateLinks(migrateLegacyLocaleFields(migrateActivityTypes(migrateAssignees(data))))), team),
    hubspotLicense: data.hubspotLicense ?? createDefaultHubSpotLicenseState(),
    locale: data.locale ?? "en",
    serviceRate: data.serviceRate ?? DEFAULT_SERVICE_RATE,
  };
}

interface Meta {
  clientName: string;
  projectName: string;
  ownerName: string;
  status: EstimationStatus;
  opportunityPhase: OpportunityPhase;
  closedWon: boolean;
  /** "" = no deadline set; otherwise an HTML date input value (YYYY-MM-DD). */
  closedWonDeadline: string;
}

function metaFromRecord(r: EstimationRecord): Meta {
  return {
    clientName: r.clientName,
    projectName: r.projectName ?? "",
    ownerName: r.ownerName ?? "",
    status: r.status,
    opportunityPhase: r.opportunityPhase,
    closedWon: r.closedWon,
    closedWonDeadline: r.closedWonDeadline ? r.closedWonDeadline.slice(0, 10) : "",
  };
}

export function EstimationEditor({ initial, team: initialTeam }: { initial: EstimationRecord; team: TeamState }) {
  const router = useRouter();
  // The team can change while the editor is open: vacation is planned straight on the Planning calendar.
  const [team, setTeam] = useState<TeamState>(initialTeam);
  const [meta, setMeta] = useState<Meta>(metaFromRecord(initial));
  const [data, setData] = useState<EstimationState>(() => normalizeEstimationState(initial.data, team));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string>(initial.updatedAt);
  const [error, setError] = useState<string | null>(null);
  const [justUpgraded, setJustUpgraded] = useState(false);

  const totals = useMemo(() => computeEstimationTotals(data), [data]);

  const topBarRef = useRef<HTMLDivElement>(null);
  const [topBarInView, setTopBarInView] = useState(true);
  useEffect(() => {
    const el = topBarRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setTopBarInView(entry.isIntersecting));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // The Proposal Summary is reached via a button under the grand total in
  // the sidebar, not through this nav - keeping it out of `navGroups` keeps
  // the nav to Cover/Overview and workstreams only. Every standard
  // workstream and integration gets a row regardless of whether it's
  // currently in scope - its own checkbox includes/excludes it without
  // leaving the tab you're on - so the nav never changes shape, unlike the
  // old tab bar which only showed what Cover had already checked.
  const locale = data.locale;
  const byKey = (key: string) => data.standardWorkstreams.find((ws) => ws.key === key);
  // Not memoized: it closes over updateWorkstream/updateThirdParty/updateElixirSync,
  // which are plain functions redefined every render anyway (see below), so a
  // dependency array here would recompute on every render regardless.
  const navGroups: NavGroup[] = [
      {
        id: "fixed",
        items: [
          { id: COVER_TAB_ID, label: t(UI_STRINGS.editor.tabCover, locale), icon: FileText },
          { id: PHASE_TAB_ID, label: t(UI_STRINGS.editor.tabPhase, locale), icon: LayoutGrid },
          { id: OVERVIEW_TAB_ID, label: t(UI_STRINGS.editor.tabOverview, locale), icon: LayoutDashboard },
          { id: RATES_TAB_ID, label: t(UI_STRINGS.editor.tabRates, locale), icon: Calculator },
          { id: CLAUDE_TAB_ID, label: t(UI_STRINGS.editor.tabClaude, locale), icon: Sparkles },
          ...(FEATURES.hubspotLicense && data.hubspotLicense.enabled
            ? [{ id: HUBSPOT_LICENSE_TAB_ID, label: t(UI_STRINGS.editor.tabHubspotLicense, locale), icon: Receipt }]
            : []),
          ...(data.planningEnabled
            ? [{ id: PLANNING_TAB_ID, label: t(UI_STRINGS.editor.tabPlanning, locale), icon: Calendar }]
            : []),
          // Not tied to Planning: the split per role/person needs no dates (hours without a date just show as "No date yet").
          { id: CAPACITY_TAB_ID, label: t(UI_STRINGS.editor.tabCapacity, locale), icon: Users },
        ],
      },
      {
        id: "foundation",
        title: t(UI_STRINGS.coverPage.foundationTitle, locale),
        items: FOUNDATION_KEYS.map(byKey)
          .filter((ws): ws is StandardWorkstream => !!ws)
          .map((ws) => ({
            id: ws.key,
            label: t(ws.label, locale),
            hint: formatHours(totals.workstreams.find((w) => w.key === ws.key)?.hours ?? 0, locale),
            icon: ClipboardList,
            enabled: ws.enabled,
            onToggle: () => updateWorkstream(ws.key, { ...ws, enabled: !ws.enabled }),
          })),
      },
      {
        id: "hubs",
        title: t(UI_STRINGS.coverPage.hubsTitle, locale),
        items: HUB_KEYS.map(byKey)
          .filter((ws): ws is StandardWorkstream => !!ws)
          .map((ws) => ({
            id: ws.key,
            label: t(ws.label, locale),
            hint: formatHours(totals.workstreams.find((w) => w.key === ws.key)?.hours ?? 0, locale),
            icon: Blocks,
            enabled: ws.enabled,
            onToggle: () => updateWorkstream(ws.key, { ...ws, enabled: !ws.enabled }),
          })),
      },
      {
        id: "custom",
        title: t(UI_STRINGS.coverPage.customTitle, locale),
        items: data.standardWorkstreams.filter(isCustomWorkstream).map((ws) => ({
          id: ws.key,
          label: t(ws.label, locale),
          hint: formatHours(totals.workstreams.find((w) => w.key === ws.key)?.hours ?? 0, locale),
          icon: Wrench,
          enabled: ws.enabled,
          onToggle: () => updateWorkstream(ws.key, { ...ws, enabled: !ws.enabled }),
        })),
      },
      {
        id: "integrations",
        title: t(UI_STRINGS.coverPage.integrationsTitle, locale),
        items: [
          {
            id: "third_party_integration",
            label: t(UI_STRINGS.editor.tabThirdParty, locale),
            hint: formatHours(totals.thirdParty.hours, locale),
            icon: Plug,
            enabled: data.thirdPartyIntegration.enabled,
            onToggle: () => updateThirdParty({ ...data.thirdPartyIntegration, enabled: !data.thirdPartyIntegration.enabled }),
          },
          {
            id: "elixirsync_integration",
            label: t(UI_STRINGS.editor.tabElixirSync, locale),
            hint: formatHours(totals.elixirSync.hours, locale),
            icon: RefreshCw,
            enabled: data.elixirSyncIntegration.enabled,
            onToggle: () => updateElixirSync({ ...data.elixirSyncIntegration, enabled: !data.elixirSyncIntegration.enabled }),
          },
        ],
      },
    ];
  const [activeTab, setActiveTabState] = useState(() => data.activeTab ?? COVER_TAB_ID);

  // Saved with the estimation (data.activeTab) so reopening it - on any
  // computer - returns to the tab it was left on, instead of always
  // starting on Cover. markDirty() is required here, not optional: the
  // Save button itself is disabled while nothing is dirty (see TopBar), so
  // without it a tab switch alone could never actually be saved.
  function setActiveTab(tabId: string) {
    if (tabId === activeTab) return;
    setActiveTabState(tabId);
    setData((prev) => ({ ...prev, activeTab: tabId }));
    markDirty();
  }

  function markDirty() {
    setDirty(true);
  }

  function updateMeta(next: Partial<Meta>) {
    setMeta((prev) => ({ ...prev, ...next }));
    markDirty();
  }

  function updateWorkstream(key: string, next: StandardWorkstream) {
    setData((prev) => ({
      ...prev,
      standardWorkstreams: prev.standardWorkstreams.map((ws) => (ws.key === key ? next : ws)),
    }));
    markDirty();
  }

  // orderedKeys is one phase group's new key order (see PhaseOverviewTable's
  // drag-and-drop) - every workstream in it gets its position as its order;
  // everything else is left alone.
  function reorderWorkstreams(_phase: ProjectPhase | null, orderedKeys: string[]) {
    setData((prev) => ({
      ...prev,
      standardWorkstreams: prev.standardWorkstreams.map((ws) => {
        const index = orderedKeys.indexOf(ws.key);
        return index === -1 ? ws : { ...ws, order: index };
      }),
    }));
    markDirty();
  }

  /**
   * Moves a line - and whatever's linked to it (its Setup/Prep) - out of one
   * workstream and into another, keeping everything else about those lines
   * (hours, notes, rate, complexity, PM %...) exactly as they were. Avoids
   * an id collision in the target by suffixing the moved line's id (and
   * fixing up any linkedTo that pointed at it) only when the target
   * already has that id - vanishingly rare, but cheap to guard against.
   */
  function moveLineGroup(sourceKey: string, targetKey: string, mainId: string) {
    setData((prev) => {
      const source = prev.standardWorkstreams.find((ws) => ws.key === sourceKey);
      const target = prev.standardWorkstreams.find((ws) => ws.key === targetKey);
      if (!source || !target || sourceKey === targetKey) return prev;
      const movingIds = new Set([mainId, ...source.items.filter((it) => it.linkedTo === mainId).map((it) => it.id)]);
      const targetIds = new Set(target.items.map((it) => it.id));
      const idMap = new Map<string, string>();
      const moved = source.items
        .filter((it) => movingIds.has(it.id))
        .map((it) => {
          if (!targetIds.has(it.id)) return it;
          const newId = `${it.id}-moved-${Math.random().toString(36).slice(2, 7)}`;
          idMap.set(it.id, newId);
          return { ...it, id: newId };
        })
        .map((it) => (it.linkedTo && idMap.has(it.linkedTo) ? { ...it, linkedTo: idMap.get(it.linkedTo) } : it));
      return {
        ...prev,
        standardWorkstreams: prev.standardWorkstreams.map((ws) => {
          if (ws.key === sourceKey) return { ...ws, items: ws.items.filter((it) => !movingIds.has(it.id)) };
          if (ws.key === targetKey) return { ...ws, items: [...ws.items, ...moved] };
          return ws;
        }),
      };
    });
    markDirty();
  }

  function addWorkstream(ws: StandardWorkstream) {
    // Stays on the Cover page, where the new workstream's edit form opens; its tab appears in the bar.
    setData((prev) => ({ ...prev, standardWorkstreams: [...prev.standardWorkstreams, ws] }));
    markDirty();
  }

  function removeWorkstream(key: string) {
    setData((prev) => ({ ...prev, standardWorkstreams: prev.standardWorkstreams.filter((ws) => ws.key !== key) }));
    if (activeTab === key) setActiveTab(COVER_TAB_ID);
    markDirty();
  }

  function updateThirdParty(next: ThirdPartyIntegrationState) {
    setData((prev) => ({ ...prev, thirdPartyIntegration: next }));
    markDirty();
  }

  function updateElixirSync(next: ElixirSyncIntegrationState) {
    setData((prev) => ({ ...prev, elixirSyncIntegration: next }));
    markDirty();
  }

  function updatePm(next: Partial<Pick<EstimationState, "pmRate" | "pmPercent" | "projectManagers" | "roleCast">>) {
    // A changed project team re-fills the default people on the lines that still carry defaults.
    setData((prev) => applyDefaultRoles({ ...prev, ...next }, team));
    markDirty();
  }

  // Bulk-reprices every standard workstream, Third Party Integration and
  // ElixirSync Integration still following the current serviceRate - an
  // onderdeel whose hourlyRate was already changed away from it (a
  // deliberate per-tab override) is left alone.
  function applyServiceRate(nextRate: number) {
    setData((prev) => {
      const follows = (rate: number) => rate === prev.serviceRate;
      return {
        ...prev,
        serviceRate: nextRate,
        standardWorkstreams: prev.standardWorkstreams.map((ws) =>
          follows(ws.hourlyRate) ? { ...ws, hourlyRate: nextRate } : ws
        ),
        thirdPartyIntegration: follows(prev.thirdPartyIntegration.hourlyRate)
          ? { ...prev.thirdPartyIntegration, hourlyRate: nextRate }
          : prev.thirdPartyIntegration,
        elixirSyncIntegration: follows(prev.elixirSyncIntegration.hourlyRate)
          ? { ...prev.elixirSyncIntegration, hourlyRate: nextRate }
          : prev.elixirSyncIntegration,
      };
    });
    markDirty();
  }

  function updateHubSpotLicense(next: HubSpotLicenseState) {
    setData((prev) => ({ ...prev, hubspotLicense: next }));
    markDirty();
  }

  function setPlanningEnabled(enabled: boolean) {
    setData((prev) => ({ ...prev, planningEnabled: enabled }));
    markDirty();
  }

  // Saved with the estimation (data.ganttExpandedKeys), same reasoning as
  // setActiveTab above - markDirty() is required for the Save button to
  // become clickable at all, not just a nice-to-have.
  function setClaudePrompts(next: ClaudePromptsState) {
    setData((prev) => ({ ...prev, claudePrompts: next }));
    markDirty();
  }

  function setGanttExpandedKeys(next: string[]) {
    setData((prev) => ({ ...prev, ganttExpandedKeys: next }));
    markDirty();
  }

  function upgradeTemplate() {
    const s = UI_STRINGS.templateUpgrade;
    const next = upgradeToCurrentTemplate(data);
    const before = formatCurrency(totals.grandTotalPrice, locale);
    const after = formatCurrency(computeEstimationTotals(next).grandTotalPrice, locale);
    const message = [
      t(s.confirmIntro, locale),
      `${t(s.confirmTotals, locale)}: ${before} → ${after}`,
      ...(meta.status === "FINAL" ? [t(s.confirmFinal, locale)] : []),
      t(s.confirmUndo, locale),
    ].join("\n\n");
    if (!window.confirm(message)) return;
    setData(next);
    if (!next.standardWorkstreams.some((ws) => ws.key === activeTab) && data.standardWorkstreams.some((ws) => ws.key === activeTab)) {
      setActiveTab(COVER_TAB_ID);
    }
    setJustUpgraded(true);
    markDirty();
  }

  // Exports what's on screen (incl. unsaved edits), not the last saved version.
  function handleExport(format: "xlsx" | "json") {
    const exportMeta = { id: initial.id, ...meta };
    const model = buildEstimationExport(exportMeta, data, new Date(), team);
    const blob =
      format === "xlsx"
        ? new Blob([estimationToXlsx(model) as BlobPart], {
            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          })
        : new Blob([estimationToJson(model)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${exportFileBaseName(exportMeta)}.${format}`;
    link.click();
    // Released a moment later: revoking synchronously can cancel the download in Safari.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function updateLocale(next: Locale) {
    setData((prev) => ({ ...prev, locale: next }));
    markDirty();
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/estimations/${initial.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientName: meta.clientName,
          projectName: meta.projectName,
          ownerName: meta.ownerName,
          status: meta.status,
          opportunityPhase: meta.opportunityPhase,
          closedWon: meta.closedWon,
          closedWonDeadline: meta.closedWonDeadline || null,
          data,
        }),
      });
      // Your changes stay on the page, so signing in elsewhere is enough to save them.
      if (res.status === 401) {
        throw new Error(
          locale === "nl"
            ? "Je bent uitgelogd. Log in via een nieuw tabblad en klik hier opnieuw op Opslaan; je wijzigingen blijven staan."
            : "You are signed out. Sign in in a new tab, then save again here; your changes are kept."
        );
      }
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error ? JSON.stringify(body.error) : "Save failed");
      }
      const saved: EstimationRecord = await res.json();
      setLastSavedAt(saved.updatedAt);
      setDirty(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  // Ctrl/Cmd+S saves (instead of the browser's "save page"), and leaving the page
  // with unsaved changes asks first. The ref keeps the key handler on the latest save.
  const saveRef = useRef(handleSave);
  useEffect(() => {
    saveRef.current = handleSave;
  });
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveRef.current();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  useEffect(() => {
    if (!dirty) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const activeWorkstream = data.standardWorkstreams.find((ws) => ws.key === activeTab);

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6">
      <div ref={topBarRef}>
        <TopBar
          estimationId={initial.id}
          meta={meta}
          onChange={updateMeta}
          dirty={dirty}
          saving={saving}
          lastSavedAt={lastSavedAt}
          onSave={handleSave}
          error={error}
          locale={locale}
          onChangeLocale={updateLocale}
        />
      </div>

      {isLegacyTemplate(data) && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 print:hidden">
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-amber-900">{t(UI_STRINGS.templateUpgrade.bannerTitle, locale)}</div>
            <p className="mt-0.5 text-xs text-amber-800">{t(UI_STRINGS.templateUpgrade.bannerBody, locale)}</p>
          </div>
          <button
            onClick={upgradeTemplate}
            className="btn btn-primary flex-shrink-0"
          >
            {t(UI_STRINGS.templateUpgrade.button, locale)}
          </button>
        </div>
      )}
      {justUpgraded && dirty && (
        <div className="mt-4 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 print:hidden">
          <div className="text-sm font-semibold text-sky-900">{t(UI_STRINGS.templateUpgrade.doneTitle, locale)}</div>
          <p className="mt-0.5 text-xs text-sky-800">{t(UI_STRINGS.templateUpgrade.doneBody, locale)}</p>
        </div>
      )}

      {activeTab === PROPOSAL_TAB_ID ? (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[252px_minmax(0,1fr)]">
          <div className="print:hidden">
            <EditorNav groups={navGroups} active={activeTab} onChange={setActiveTab} />
          </div>
          <div className="min-w-0">
            <div className="flex justify-end print:hidden">
              <button onClick={() => window.print()} className="btn btn-primary flex-shrink-0">
                <Printer {...iconProps} />
                {t(UI_STRINGS.editor.downloadPdf, locale)}
              </button>
            </div>
            <div className="mt-4">
              <ProposalSummary meta={meta} data={data} />
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
          <div className="space-y-4 print:hidden lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
            <EditorNav groups={navGroups} active={activeTab} onChange={setActiveTab} />
            <SummarySidebar totals={totals} onOpenProposal={() => setActiveTab(PROPOSAL_TAB_ID)} onExport={handleExport} locale={locale} />
          </div>
          <div className="min-w-0">
            {/* Floats in once there's something unsaved and the top bar (with its own Save) has scrolled away. */}
            {dirty && !topBarInView && (
              <div className="sticky top-0 z-20 mb-3 flex justify-end print:hidden">
                <button
                  onClick={handleSave}
                  disabled={saving}
                  title={t(UI_STRINGS.topBar.saveShortcut, locale)}
                  className="btn btn-primary flex-shrink-0 shadow-sm"
                >
                  <Save {...iconProps} />
                  {saving ? t(UI_STRINGS.topBar.saving, locale) : t(UI_STRINGS.topBar.save, locale)}
                </button>
              </div>
            )}
            <div>
              {activeTab === COVER_TAB_ID && (
                <CoverPage
                  data={data}
                  onChangeWorkstream={updateWorkstream}
                  onAddWorkstream={addWorkstream}
                  onRemoveWorkstream={removeWorkstream}
                  onChangeThirdParty={updateThirdParty}
                  onChangeElixirSync={updateElixirSync}
                  onChangeHubSpotLicense={updateHubSpotLicense}
                  onChangePm={updatePm}
                  onApplyServiceRate={applyServiceRate}
                  team={team}
                  onChangePlanningEnabled={setPlanningEnabled}
                  locale={locale}
                />
              )}
              {activeTab === PLANNING_TAB_ID && (
                <PlanningPage
                  estimationId={initial.id}
                  data={data}
                  onChangeWorkstream={updateWorkstream}
                  onChangePlanning={(next) => {
                    setData((prev) => ({ ...prev, standardWorkstreams: next.standardWorkstreams }));
                    markDirty();
                  }}
                  onChangePlanningEnabled={setPlanningEnabled}
                  onChangeGanttExpandedKeys={setGanttExpandedKeys}
                  opportunityPhase={meta.opportunityPhase}
                  closedWon={meta.closedWon}
                  team={team}
                  onTeamChange={setTeam}
                  locale={locale}
                />
              )}
              {activeTab === CAPACITY_TAB_ID && <CapacityPanel estimationId={initial.id} data={data} team={team} locale={locale} />}
              {activeTab === CLAUDE_TAB_ID && (
                <ClaudePromptsPanel
                  data={data}
                  meta={{ id: initial.id, ...meta }}
                  team={team}
                  onChange={setClaudePrompts}
                  locale={locale}
                />
              )}
              {activeTab === PHASE_TAB_ID && (
                <PhasePage
                  data={data}
                  onChangeWorkstream={updateWorkstream}
                  onRemoveWorkstream={removeWorkstream}
                  locale={locale}
                />
              )}
              {activeTab === OVERVIEW_TAB_ID && (
                <OverviewPanel totals={totals} locale={locale} onReorderPhase={reorderWorkstreams} />
              )}
              {activeTab === RATES_TAB_ID && (
                <RatesPanel
                  data={data}
                  totals={totals}
                  onChangeWorkstream={updateWorkstream}
                  onChangeThirdParty={updateThirdParty}
                  onChangeElixirSync={updateElixirSync}
                  onChangePm={updatePm}
                  onApplyServiceRate={applyServiceRate}
                  team={team}
                  locale={locale}
                />
              )}
              {activeTab === HUBSPOT_LICENSE_TAB_ID && (
                <HubSpotLicensePanel state={data.hubspotLicense} onChange={updateHubSpotLicense} locale={locale} />
              )}
              {activeWorkstream && (
                <WorkstreamPanel
                  key={activeWorkstream.key}
                  workstream={activeWorkstream}
                  onChange={(next) => updateWorkstream(activeWorkstream.key, next)}
                  otherWorkstreams={data.standardWorkstreams.filter((ws) => ws.key !== activeWorkstream.key)}
                  onMoveLineGroup={(targetKey, mainId) => moveLineGroup(activeWorkstream.key, targetKey, mainId)}
                  pmPercent={data.pmPercent}
                  pmRate={data.pmRate}
                  team={team}
                  locale={locale}
                />
              )}
              {activeTab === "third_party_integration" && (
                <ThirdPartyPanel
                  state={data.thirdPartyIntegration}
                  onChange={updateThirdParty}
                  pmPercent={data.pmPercent}
                  pmRate={data.pmRate}
                  locale={locale}
                />
              )}
              {activeTab === "elixirsync_integration" && (
                <ElixirSyncPanel
                  state={data.elixirSyncIntegration}
                  onChange={updateElixirSync}
                  hourlyRate={data.elixirSyncIntegration.hourlyRate}
                  pmPercent={data.pmPercent}
                  pmRate={data.pmRate}
                  locale={locale}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
