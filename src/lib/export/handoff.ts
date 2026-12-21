// The estimator -> Projects hand-off: one JSON file with a fixed schema that the
// finance dashboard's Projects tab imports. Unlike the general-purpose export in
// model.ts (which works at any phase and carries the on-screen state), this one
//   - is built from a SAVED version, so `version` always matches its content;
//   - only exists for deals in FORECASTED and/or CLOSED_WON;
//   - identifies the estimation (`estimateId`) and each workstream (`id`) by
//     values that never change, so the dashboard can match on them instead of
//     on names.
// The numbers come from buildEstimationExport, so this file and the Excel/JSON
// export can never disagree. Bump HANDOFF_SCHEMA_VERSION on any breaking change
// (renamed/removed field, changed meaning or unit) and tell the dashboard.

import { allOccurrences, phaseGanttRanges, workstreamGanttRows } from "../planning";
import type { CustomWorkstreamType, DealStage, EstimationState, EstimationStatus, Locale, OpportunityPhase, ProjectPhase } from "../types";
import { buildEstimationExport } from "./model";

export const HANDOFF_FORMAT = "elixir-project-handoff";
export const HANDOFF_SCHEMA_VERSION = 1;

/** The only opportunity phases a hand-off can be exported in. */
export const HANDOFF_PHASES = ["FORECASTED", "CLOSED_WON"] as const;
export type HandoffPhase = (typeof HANDOFF_PHASES)[number];

export function isHandoffPhase(phase: OpportunityPhase): phase is HandoffPhase {
  return (HANDOFF_PHASES as readonly string[]).includes(phase);
}

export interface HandoffPlanning {
  /** Earliest / latest planned date (YYYY-MM-DD) - null while nothing is scheduled. */
  start: string | null;
  end: string | null;
}

export interface HandoffWorkstream {
  /** The workstream's stable key - never reused, never renamed. Match on this, not on `name`. */
  id: string;
  name: string;
  /** null = no phase ("n.v.t."). */
  phase: ProjectPhase | null;
  /** "closed_won" is sold; "proposal" is still forecast. */
  stage: DealStage;
  /** Set for client-specific workstreams, else null. */
  type: CustomWorkstreamType | null;
  billing: "one_off" | "retainer";
  /** Retainer only, else null. `hours` / `budget` below are totals over all months. */
  retainer: { months: number; hoursPerMonth: number; pricePerMonth: number } | null;
  hours: number;
  /** EUR per hour. */
  rate: number;
  /** hours x rate, excl. project management, EUR. */
  budget: number;
  pmHours: number;
  pmRate: number;
  pmBudget: number;
  /** budget + pmBudget. */
  totalBudget: number;
  planning: HandoffPlanning & {
    /** Occurrence slots with a planned date / all occurrence slots of this workstream's lines. Planned dates are a planning aid, not a commitment. */
    plannedSlots: number;
    totalSlots: number;
  };
}

export interface ProjectHandoff {
  format: typeof HANDOFF_FORMAT;
  schemaVersion: typeof HANDOFF_SCHEMA_VERSION;
  /** The estimation's id - the same value in every version of it. */
  estimateId: string;
  /** Saved version number (v1, v2, ... in the version list). Only ever goes up, also when an older version is restored. */
  version: number;
  exportedAt: string;
  currency: "EUR";
  locale: Locale;
  /** Opportunity phase of that version. */
  phase: HandoffPhase;
  project: {
    clientName: string;
    projectName: string | null;
    ownerName: string | null;
    status: EstimationStatus;
    /** YYYY-MM-DD, or null when no deadline is set. */
    closedWonDeadline: string | null;
  };
  /** projectManagementFraction is a fraction of the work hours (0.15 = 15 %), projectManagementRate is EUR per hour. */
  rates: { projectManagementFraction: number; projectManagementRate: number };
  workstreams: HandoffWorkstream[];
  subscriptions: { id: string; name: string; quantity: number; unitPrice: number; budget: number }[];
  planning: HandoffPlanning & { phases: { phase: ProjectPhase; start: string; end: string }[] };
  budget: {
    hours: number;
    pmHours: number;
    totalHours: number;
    work: number;
    pm: number;
    subscriptions: number;
    /** work + pm + subscriptions. */
    total: number;
    closedWon: number;
    proposal: number;
  };
}

/** A saved version of an estimation - the same fields EstimationVersion carries. */
export interface HandoffSource {
  estimateId: string;
  version: number;
  clientName: string;
  projectName: string | null;
  ownerName: string | null;
  status: EstimationStatus;
  opportunityPhase: OpportunityPhase;
  closedWonDeadline: string | null;
  /** Already normalised (see normalizeEstimationState) so it matches the editor. */
  data: EstimationState;
}

export class HandoffNotAllowedError extends Error {
  constructor(public readonly phase: OpportunityPhase) {
    super(`A hand-off can only be exported in FORECASTED or CLOSED_WON, not ${phase}.`);
  }
}

export function buildProjectHandoff(src: HandoffSource, now = new Date()): ProjectHandoff {
  if (!isHandoffPhase(src.opportunityPhase)) throw new HandoffNotAllowedError(src.opportunityPhase);

  const model = buildEstimationExport(
    {
      id: src.estimateId,
      clientName: src.clientName,
      projectName: src.projectName ?? "",
      ownerName: src.ownerName ?? "",
      status: src.status,
    },
    src.data,
    now
  );

  const rows = new Map(workstreamGanttRows(src.data).map((r) => [r.key, r]));
  const slots = new Map<string, { planned: number; total: number }>();
  for (const o of allOccurrences(src.data)) {
    const s = slots.get(o.wsKey) ?? { planned: 0, total: 0 };
    s.total += 1;
    if (o.date) s.planned += 1;
    slots.set(o.wsKey, s);
  }

  const workstreams: HandoffWorkstream[] = model.workstreams.map((w) => {
    const row = rows.get(w.key);
    const s = slots.get(w.key) ?? { planned: 0, total: 0 };
    return {
      id: w.key,
      name: w.name,
      phase: w.phase,
      stage: w.stage,
      type: w.type,
      billing: w.billing,
      retainer:
        w.billing === "retainer" && w.retainerMonths != null
          ? { months: w.retainerMonths, hoursPerMonth: w.hoursPerMonth ?? 0, pricePerMonth: w.pricePerMonth ?? 0 }
          : null,
      hours: w.hours,
      rate: w.hourlyRate,
      budget: w.price,
      pmHours: w.pmHours,
      pmRate: w.pmRate,
      pmBudget: w.pmPrice,
      totalBudget: w.totalPrice,
      planning: { start: row?.start ?? null, end: row?.end ?? null, plannedSlots: s.planned, totalSlots: s.total },
    };
  });

  const starts = workstreams.map((w) => w.planning.start).filter((d): d is string => !!d).sort();
  const ends = workstreams.map((w) => w.planning.end).filter((d): d is string => !!d).sort();
  const t = model.totals;

  return {
    format: HANDOFF_FORMAT,
    schemaVersion: HANDOFF_SCHEMA_VERSION,
    estimateId: src.estimateId,
    version: src.version,
    exportedAt: model.exportedAt,
    currency: "EUR",
    locale: model.locale,
    phase: src.opportunityPhase,
    project: {
      clientName: src.clientName,
      projectName: src.projectName,
      ownerName: src.ownerName,
      status: src.status,
      closedWonDeadline: src.closedWonDeadline ? src.closedWonDeadline.slice(0, 10) : null,
    },
    rates: { projectManagementFraction: model.projectManagement.percent, projectManagementRate: model.projectManagement.hourlyRate },
    workstreams,
    subscriptions: model.subscriptions.map((s) => ({ id: s.key, name: s.name, quantity: s.quantity, unitPrice: s.unitPrice, budget: s.price })),
    planning: {
      start: starts[0] ?? null,
      end: ends[ends.length - 1] ?? null,
      phases: phaseGanttRanges(src.data),
    },
    budget: {
      hours: t.hours,
      pmHours: t.pmHours,
      totalHours: t.totalHours,
      work: t.price,
      pm: t.pmPrice,
      subscriptions: t.subscriptionsPrice,
      total: t.grandTotalPrice,
      closedWon: t.closedWonPrice,
      proposal: t.proposalPrice,
    },
  };
}

/** File name without extension, e.g. "acme-crm-rollout-project-handoff-v3". */
export function handoffFileBaseName(src: Pick<HandoffSource, "clientName" | "projectName" | "version">): string {
  const slug = (s: string | null) =>
    (s ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  return [slug(src.clientName), slug(src.projectName), "project-handoff", `v${src.version}`].filter(Boolean).join("-");
}
