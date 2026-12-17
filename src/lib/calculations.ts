import type {
  ComplexityTable,
  ElixirSyncIntegrationState,
  ElixirSyncStream,
  EstimationState,
  DealStage,
  LocalizedString,
  ProjectPhase,
  StandardLineItem,
  StandardWorkstream,
  ThirdPartyIntegrationState,
  ThirdPartyLineItem,
} from "./types";

const THIRD_PARTY_INTEGRATION_LABEL: LocalizedString = {
  en: "Third Party Integration",
  nl: "Third Party Integration",
};
const ELIXIRSYNC_INTEGRATION_LABEL: LocalizedString = {
  en: "ElixirSync Integration",
  nl: "ElixirSync Integration",
};

function complexityHours(table: ComplexityTable, level: string): number {
  return table[level]?.hours ?? 0;
}

/** This line's own headcount multiplier; missing/null = 1 (no change in behavior). */
export function lineItemPeopleCount(item: Pick<StandardLineItem, "peopleCount">): number {
  return item.peopleCount ?? 1;
}

/** How many times this line actually happens; missing/null = 1 (no change in behavior). */
export function lineItemOccurrences(item: Pick<StandardLineItem, "occurrences">): number {
  return item.occurrences ?? 1;
}

/** Just the complexity table's delta for this line's current level - the piece lineItemFinalEffort adds on top of standardEffort, before the people multiplier. */
export function lineItemComplexityHours(
  item: Pick<StandardLineItem, "complexityTable" | "complexity">,
  workstream: Pick<StandardWorkstream, "sessionComplexity" | "setupComplexity">
): number {
  const table = item.complexityTable === "session" ? workstream.sessionComplexity : workstream.setupComplexity;
  return complexityHours(table, item.complexity);
}

/**
 * Final Effort = (Standard Effort + the additional hours for the chosen
 * complexity level) x how many Elixir people the line needs (peopleCount)
 * x how many times it happens (occurrences) - both default 1, e.g. a
 * 4-hour session with 2 people run 3 times budgets 24 hours, not 4.
 * Applies to every activity type and every workstream, template or
 * client-specific alike - a Setup, Consulting or Risk Buffer line can need
 * more than one person, or repeat, just as much as a Session can.
 */
export function lineItemFinalEffort(
  item: StandardLineItem,
  workstream: Pick<StandardWorkstream, "sessionComplexity" | "setupComplexity">
): number {
  return (
    (item.standardEffort + lineItemComplexityHours(item, workstream)) *
    lineItemPeopleCount(item) *
    lineItemOccurrences(item)
  );
}

/**
 * A line's optional low/high effort bound, each resolved the same way as
 * `complexity` itself (standard effort + that level's delta, x peopleCount
 * x occurrences) - or null when neither bound is set. Purely a discussion
 * aid: never fed into any total.
 */
export function lineItemRangeHours(
  item: StandardLineItem,
  workstream: Pick<StandardWorkstream, "sessionComplexity" | "setupComplexity">
): { low: number; high: number } | null {
  if (item.rangeLow == null && item.rangeHigh == null) return null;
  const table = item.complexityTable === "session" ? workstream.sessionComplexity : workstream.setupComplexity;
  const multiplier = lineItemPeopleCount(item) * lineItemOccurrences(item);
  return {
    low: (item.standardEffort + complexityHours(table, item.rangeLow ?? item.complexity)) * multiplier,
    high: (item.standardEffort + complexityHours(table, item.rangeHigh ?? item.complexity)) * multiplier,
  };
}

/** The rate a line is priced at: its own, or else the workstream's. */
export function lineItemRate(item: StandardLineItem, workstream: Pick<StandardWorkstream, "hourlyRate">): number {
  return item.hourlyRate ?? workstream.hourlyRate;
}

/** One line's price for one month (or the whole job, for one-off work). */
export function lineItemPrice(
  item: StandardLineItem,
  workstream: Pick<StandardWorkstream, "sessionComplexity" | "setupComplexity" | "hourlyRate">
): number {
  return lineItemFinalEffort(item, workstream) * lineItemRate(item, workstream);
}

/**
 * A workstream-wide low/high band: each line contributes its own range when
 * it has one, or its single final-effort value (to both ends) when it
 * doesn't - so the band collapses to the committed total while nothing has a
 * range set, and widens exactly where a range is. Excludes disabled lines,
 * same as every other total; per-month for a retainer, same as the rest.
 */
export function workstreamRangeTotals(
  workstream: Pick<StandardWorkstream, "items" | "sessionComplexity" | "setupComplexity" | "hourlyRate">
): { lowHours: number; highHours: number; lowPrice: number; highPrice: number } {
  let lowHours = 0;
  let highHours = 0;
  let lowPrice = 0;
  let highPrice = 0;
  for (const item of workstream.items) {
    if (!item.enabled) continue;
    const range = lineItemRangeHours(item, workstream);
    const standard = lineItemFinalEffort(item, workstream);
    const rate = lineItemRate(item, workstream);
    const low = range ? range.low : standard;
    const high = range ? range.high : standard;
    lowHours += low;
    highHours += high;
    lowPrice += low * rate;
    highPrice += high * rate;
  }
  return { lowHours, highHours, lowPrice, highPrice };
}

export interface SessionSetupSplit {
  sessionHours: number;
  sessionPrice: number;
  setupHours: number;
  setupPrice: number;
  /** Everything else that's billed in the workstream (Consulting, Risk Buffer, Development, Support, legacy Desk work...) - only Project Management lines are excluded, since PM is shown on its own row elsewhere. */
  otherHours: number;
  otherPrice: number;
}

/**
 * Splits a standard workstream's lines into the two client-facing blocks for
 * the Proposal Summary's Sessions overview page: Session (an "Interview" counts
 * the same as a "Session" here - they're mechanically identical, just worded
 * differently; always also includes Preparation and Wrap-up - a prep/write-up
 * line answers the same question as its session, not a separate one) and
 * Setup (the workstream's own build/config work, kept separate). Technical
 * Assessment is the one named exception:
 * none of its "Setup"-activity lines are independent build work - they're
 * either a session's own write-up or the closing Functional Requirements
 * Document - so its Setup is folded into Session too, same as Preparation.
 * Every remaining line (Risk Buffer, Consulting, Development, Support,
 * legacy Desk work) goes in a third "Other" block, so the page always adds up
 * to the workstream's own total (Project Management lines excepted - those
 * are shown as their own PM row on the Overview). Returns
 * per-month figures, same convention as workstreamRangeTotals; multiply by
 * workstreamMonths(ws) for a retainer.
 */
export function workstreamSessionSetupSplit(ws: StandardWorkstream): SessionSetupSplit {
  const foldSetupIntoSession = ws.key === "technical_assessment";
  let sessionHours = 0;
  let sessionPrice = 0;
  let setupHours = 0;
  let setupPrice = 0;
  let otherHours = 0;
  let otherPrice = 0;
  for (const item of ws.items) {
    if (!item.enabled) continue;
    const isSessionLike =
      item.activity === "Session" ||
      item.activity === "Preparation" ||
      item.activity === "Wrap-up" ||
      item.activity === "Interview";
    const isSetup = item.activity === "Setup";
    if (isProjectManagementLine(item)) continue;
    const hours = lineItemFinalEffort(item, ws);
    const price = lineItemPrice(item, ws);
    if (!isSessionLike && !isSetup) {
      otherHours += hours;
      otherPrice += price;
    } else if (isSessionLike || (isSetup && foldSetupIntoSession)) {
      sessionHours += hours;
      sessionPrice += price;
    } else {
      setupHours += hours;
      setupPrice += price;
    }
  }
  return { sessionHours, sessionPrice, setupHours, setupPrice, otherHours, otherPrice };
}

/** null = no phase ("n.v.t."); a missing value is phase 1 (saved before phases existed). */
export function resolvePhase(phase: ProjectPhase | null | undefined): ProjectPhase | null {
  return phase === undefined ? 1 : phase;
}

/** A line's own phase if set, otherwise its workstream's (already-resolved) phase. */
export function resolveLinePhase(
  itemPhase: ProjectPhase | null | undefined,
  workstreamPhase: ProjectPhase | null
): ProjectPhase | null {
  return itemPhase === undefined ? workstreamPhase : itemPhase;
}

/** A standard workstream's hours/price/PM for just the lines in one phase. */
export interface WorkstreamPhaseSlice {
  phase: ProjectPhase | null;
  hours: number;
  price: number;
  pmHours: number;
  pmPrice: number;
}

export interface WorkstreamTotals {
  key: string;
  label: LocalizedString;
  enabled: boolean;
  phase: ProjectPhase | null;
  stage: DealStage;
  /**
   * Display order among whatever else shares this phase - see
   * StandardWorkstream.order. Third Party/ElixirSync Integration always
   * sort last within their phase, matching today's fixed position.
   */
  order: number;
  hours: number;
  /** The workstream's rate - or, when lines carry their own rates, the effective (blended) rate: price / hours. */
  hourlyRate: number;
  price: number;
  /** This onderdeel's own share of project management, at the estimation's pmPercent/pmRate. */
  pmHours: number;
  pmPrice: number;
  /**
   * The estimation's own pmPercent - or, for a standard workstream where one
   * or more lines override their own PM % (see StandardLineItem.pmPercent),
   * the effective (blended) percentage: pmHours / (hours that PM % applies
   * to). Shown next to pmHours so the two always agree, same reasoning as
   * hourlyRate above.
   */
  pmPercent: number;
  /**
   * The split of pmHours into a part driven by the estimation's own
   * pmPercent (pmVariableBaseHours * pmPercent) and a part that's fixed
   * regardless of it (from lines with their own PM % override): pmHours =
   * pmFixedHours + pmVariableBaseHours * pmPercent. Lets the global PM
   * setting be entered as hours and reverse-solved into a percentage - see
   * RatesCard - without that solve having to know about every line's own
   * override itself.
   */
  pmFixedHours: number;
  pmVariableBaseHours: number;
  /** Set for a monthly retainer: hours/price above are the totals over all months. */
  retainer?: { months: number; monthlyHours: number; monthlyPrice: number };
  /**
   * This onderdeel's own lines, split by their resolved phase (see
   * resolveLinePhase) - one slice per phase actually in use. More than one
   * entry means the onderdeel's sessions span multiple delivery phases.
   * Only set for standard workstreams; Third Party and ElixirSync carry a
   * single phase for the whole onderdeel.
   */
  phaseSlices?: WorkstreamPhaseSlice[];
  /**
   * Set only while at least one of this workstream's lines has a range bound
   * - see workstreamRangeTotals. Already scaled by retainer months, same as
   * hours/price above.
   */
  range?: { lowHours: number; highHours: number; lowPrice: number; highPrice: number };
}

/** Months a workstream's line hours are multiplied by: the retainer length, or 1 for one-off work. */
export function workstreamMonths(ws: Pick<StandardWorkstream, "custom">): number {
  const months = ws.custom?.retainerMonths;
  return months && months > 0 ? months : 1;
}

/** A line planned explicitly as project management: it counts as hours, but gets no PM % on top. */
export function isProjectManagementLine(item: Pick<StandardLineItem, "activity">): boolean {
  return item.activity === "Project Management";
}

/**
 * A line's own effective PM % - its own override, else its workstream's own
 * (see StandardWorkstream.pmPercent), else the estimation's own pmPercent.
 */
export function lineItemEffectivePmPercent(
  item: Pick<StandardLineItem, "pmPercent">,
  ws: Pick<StandardWorkstream, "pmPercent">,
  pmPercent: number
): number {
  return item.pmPercent ?? ws.pmPercent ?? pmPercent;
}

/**
 * Per-month PM hours: each included, non-PM line's own hours times its
 * effective PM % (see lineItemEffectivePmPercent).
 */
export function workstreamPmHours(ws: StandardWorkstream, pmPercent: number): number {
  return ws.items
    .filter((item) => item.enabled && !isProjectManagementLine(item))
    .reduce((sum, item) => sum + lineItemFinalEffort(item, ws) * lineItemEffectivePmPercent(item, ws, pmPercent), 0);
}

export function computeStandardWorkstreamTotals(
  ws: StandardWorkstream,
  pmPercent: number,
  pmRate: number,
  index: number
): WorkstreamTotals {
  const lines = ws.enabled ? ws.items.filter((item) => item.enabled) : [];
  const monthlyHours = lines.reduce((sum, item) => sum + lineItemFinalEffort(item, ws), 0);
  const monthlyPrice = lines.reduce((sum, item) => sum + lineItemPrice(item, ws), 0);
  const hasLineRates = lines.some((item) => item.hourlyRate != null && item.hourlyRate !== ws.hourlyRate);
  const months = workstreamMonths(ws);
  const hours = monthlyHours * months;
  const pmHours = (ws.enabled ? workstreamPmHours(ws, pmPercent) : 0) * months;
  // Split the PM-eligible lines into those with their own or their
  // workstream's own override (fixed, regardless of the estimation's
  // pmPercent) and those without either (still driven by it) - see
  // WorkstreamTotals.pmFixedHours/pmVariableBaseHours.
  let overriddenBaseHours = 0;
  let pmFixedMonthlyHours = 0;
  let nonOverriddenBaseHours = 0;
  for (const item of lines) {
    if (isProjectManagementLine(item)) continue;
    const itemHours = lineItemFinalEffort(item, ws);
    const ownOrWorkstreamPercent = item.pmPercent ?? ws.pmPercent;
    if (ownOrWorkstreamPercent != null) {
      overriddenBaseHours += itemHours;
      pmFixedMonthlyHours += itemHours * ownOrWorkstreamPercent;
    } else {
      nonOverriddenBaseHours += itemHours;
    }
  }
  const pmBaseMonthlyHours = overriddenBaseHours + nonOverriddenBaseHours;
  const effectivePmPercent = pmBaseMonthlyHours > 0 ? pmHours / (pmBaseMonthlyHours * months) : pmPercent;
  const pmFixedHours = ws.enabled ? pmFixedMonthlyHours * months : 0;
  const pmVariableBaseHours = ws.enabled ? nonOverriddenBaseHours * months : 0;
  const wsPhase = resolvePhase(ws.phase);

  // Bucket this onderdeel's own lines by resolved phase, so a workstream whose
  // sessions span multiple phases can contribute to each phase's roadmap total.
  const buckets = new Map<ProjectPhase | null, { hours: number; price: number; pmHours: number }>();
  for (const item of lines) {
    const itemPhase = resolveLinePhase(item.phase, wsPhase);
    const bucket = buckets.get(itemPhase) ?? { hours: 0, price: 0, pmHours: 0 };
    bucket.hours += lineItemFinalEffort(item, ws) * months;
    bucket.price += lineItemPrice(item, ws) * months;
    if (!isProjectManagementLine(item)) {
      bucket.pmHours += lineItemFinalEffort(item, ws) * months * lineItemEffectivePmPercent(item, ws, pmPercent);
    }
    buckets.set(itemPhase, bucket);
  }
  const phaseSlices: WorkstreamPhaseSlice[] =
    buckets.size > 0
      ? [...buckets.entries()].map(([phase, b]) => ({
          phase,
          hours: b.hours,
          price: b.price,
          pmHours: b.pmHours,
          pmPrice: b.pmHours * pmRate,
        }))
      : [{ phase: wsPhase, hours: 0, price: 0, pmHours: 0, pmPrice: 0 }];

  const hasRange = lines.some((item) => item.rangeLow != null || item.rangeHigh != null);
  const rangeMonthly = hasRange ? workstreamRangeTotals(ws) : null;

  return {
    key: ws.key,
    label: ws.label,
    enabled: ws.enabled,
    phase: wsPhase,
    stage: ws.stage ?? "proposal",
    order: ws.order ?? index,
    hours,
    hourlyRate: hasLineRates && monthlyHours > 0 ? monthlyPrice / monthlyHours : ws.hourlyRate,
    price: monthlyPrice * months,
    pmHours,
    pmPrice: pmHours * pmRate,
    pmPercent: effectivePmPercent,
    pmFixedHours,
    pmVariableBaseHours,
    ...(ws.custom?.retainerMonths ? { retainer: { months, monthlyHours, monthlyPrice } } : {}),
    phaseSlices,
    ...(rangeMonthly
      ? {
          range: {
            lowHours: rangeMonthly.lowHours * months,
            highHours: rangeMonthly.highHours * months,
            lowPrice: rangeMonthly.lowPrice * months,
            highPrice: rangeMonthly.highPrice * months,
          },
        }
      : {}),
  };
}

/** Third Party Integration: each line's hours come straight from its own activity-type table. */
export function thirdPartyLineItemHours(
  item: ThirdPartyLineItem,
  state: Pick<ThirdPartyIntegrationState, "sessionComplexity" | "setupComplexity">
): number {
  const table = item.activity === "Session" ? state.sessionComplexity : state.setupComplexity;
  return complexityHours(table, item.complexity);
}

export function computeThirdPartyTotals(
  state: ThirdPartyIntegrationState,
  pmPercent: number,
  pmRate: number
): WorkstreamTotals {
  const hours = state.enabled
    ? state.items.reduce(
        (sum, item) => (item.enabled ? sum + thirdPartyLineItemHours(item, state) : sum),
        0
      )
    : 0;
  const pmHours = hours * pmPercent;
  return {
    key: "third_party_integration",
    label: THIRD_PARTY_INTEGRATION_LABEL,
    enabled: state.enabled,
    phase: resolvePhase(state.phase),
    stage: state.stage ?? "proposal",
    order: Number.POSITIVE_INFINITY,
    hours,
    hourlyRate: state.hourlyRate,
    price: hours * state.hourlyRate,
    pmHours,
    pmPrice: pmHours * pmRate,
    pmPercent,
    pmFixedHours: 0,
    pmVariableBaseHours: hours,
  };
}

/** ElixirSync stream total = sum of each item's "Realistic" hours. */
export function elixirSyncStreamHours(stream: ElixirSyncStream): number {
  return stream.items.reduce((sum, item) => sum + item.realistic, 0);
}

export interface ElixirSyncTotals extends WorkstreamTotals {
  /** Realistic hours across every stream, regardless of whether it's checked (informational). */
  allStreamsHours: number;
}

export function computeElixirSyncTotals(
  state: ElixirSyncIntegrationState,
  pmPercent: number,
  pmRate: number
): ElixirSyncTotals {
  const allStreamsHours = state.streams.reduce(
    (sum, stream) => sum + elixirSyncStreamHours(stream),
    0
  );
  const hours = state.enabled
    ? state.streams.reduce(
        (sum, stream) => (stream.included ? sum + elixirSyncStreamHours(stream) : sum),
        0
      )
    : 0;
  const pmHours = hours * pmPercent;
  return {
    key: "elixirsync_integration",
    label: ELIXIRSYNC_INTEGRATION_LABEL,
    enabled: state.enabled,
    phase: resolvePhase(state.phase),
    stage: state.stage ?? "proposal",
    order: Number.POSITIVE_INFINITY,
    hours,
    hourlyRate: state.hourlyRate,
    price: hours * state.hourlyRate,
    pmHours,
    pmPrice: pmHours * pmRate,
    pmPercent,
    pmFixedHours: 0,
    pmVariableBaseHours: hours,
    allStreamsHours,
  };
}

export interface SubscriptionTotals {
  label: LocalizedString;
  qty: number;
  unitPrice: number;
  price: number;
}

export interface EstimationTotals {
  workstreams: WorkstreamTotals[];
  thirdParty: WorkstreamTotals;
  elixirSync: ElixirSyncTotals;
  /** Sum of hours across all included workstreams and integrations (before PM). */
  billableHours: number;
  /** Sum of price across all included workstreams and integrations (before PM). */
  billablePrice: number;
  pmHours: number;
  pmPrice: number;
  pmRate: number;
  pmPercent: number;
  /**
   * Same split as WorkstreamTotals.pmFixedHours/pmVariableBaseHours, summed
   * across every workstream and integration: pmHours = pmFixedHours +
   * pmVariableBaseHours * pmPercent. Lets the Rates tab's PM field be
   * entered as hours and reverse-solved into pmPercent - see RatesCard.
   */
  pmFixedHours: number;
  pmVariableBaseHours: number;
  totalEffortHours: number;
  totalEffortPrice: number;
  subscriptions: SubscriptionTotals[];
  subscriptionsPrice: number;
  grandTotalPrice: number;
  /**
   * Set only while at least one standard workstream has a range bound set.
   * Each workstream contributes its own range (or its single value to both
   * ends, when it has none); PM and subscriptions are added unranged to
   * both ends, same as the per-workstream Budget-vs-Range split, so this
   * brackets grandTotalPrice rather than replacing it.
   */
  range?: { lowHours: number; highHours: number; lowPrice: number; highPrice: number };
}

export function computeEstimationTotals(state: EstimationState): EstimationTotals {
  const workstreams = state.standardWorkstreams.map((ws, index) =>
    computeStandardWorkstreamTotals(ws, state.pmPercent, state.pmRate, index)
  );
  const thirdParty = computeThirdPartyTotals(state.thirdPartyIntegration, state.pmPercent, state.pmRate);
  const elixirSync = computeElixirSyncTotals(state.elixirSyncIntegration, state.pmPercent, state.pmRate);

  const billableHours =
    workstreams.reduce((sum, w) => sum + w.hours, 0) + thirdParty.hours + elixirSync.hours;
  const billablePrice =
    workstreams.reduce((sum, w) => sum + w.price, 0) + thirdParty.price + elixirSync.price;

  // Project management is computed per onderdeel above (so each tab/Overview row can show its
  // own share) and summed here - equivalent to billableHours * pmPercent since pmPercent/pmRate
  // are uniform across onderdelen, but structured so the breakdown and the total always agree.
  const pmHours = workstreams.reduce((sum, w) => sum + w.pmHours, 0) + thirdParty.pmHours + elixirSync.pmHours;
  const pmPrice = workstreams.reduce((sum, w) => sum + w.pmPrice, 0) + thirdParty.pmPrice + elixirSync.pmPrice;
  const pmFixedHours =
    workstreams.reduce((sum, w) => sum + w.pmFixedHours, 0) + thirdParty.pmFixedHours + elixirSync.pmFixedHours;
  const pmVariableBaseHours =
    workstreams.reduce((sum, w) => sum + w.pmVariableBaseHours, 0) +
    thirdParty.pmVariableBaseHours +
    elixirSync.pmVariableBaseHours;

  const totalEffortHours = billableHours + pmHours;
  const totalEffortPrice = billablePrice + pmPrice;

  const subscriptions: SubscriptionTotals[] = [
    {
      label: { en: "ElixirSync Integration Subscription", nl: "ElixirSync Integration abonnement" },
      qty: state.elixirSyncIntegration.subscriptionQty,
      unitPrice: state.elixirSyncIntegration.subscriptionUnitPrice,
      price:
        state.elixirSyncIntegration.subscriptionQty *
        state.elixirSyncIntegration.subscriptionUnitPrice,
    },
    {
      label: { en: "Third Party Integration Subscription", nl: "Third Party Integration abonnement" },
      qty: state.thirdPartyIntegration.subscriptionQty,
      unitPrice: state.thirdPartyIntegration.subscriptionUnitPrice,
      price:
        state.thirdPartyIntegration.subscriptionQty *
        state.thirdPartyIntegration.subscriptionUnitPrice,
    },
  ];
  const subscriptionsPrice = subscriptions.reduce((sum, s) => sum + s.price, 0);

  const hasAnyRange = workstreams.some((w) => w.range);
  const range = hasAnyRange
    ? {
        lowHours:
          workstreams.reduce((sum, w) => sum + (w.range ? w.range.lowHours : w.hours), 0) +
          thirdParty.hours +
          elixirSync.hours +
          pmHours,
        highHours:
          workstreams.reduce((sum, w) => sum + (w.range ? w.range.highHours : w.hours), 0) +
          thirdParty.hours +
          elixirSync.hours +
          pmHours,
        lowPrice:
          workstreams.reduce((sum, w) => sum + (w.range ? w.range.lowPrice : w.price), 0) +
          thirdParty.price +
          elixirSync.price +
          pmPrice +
          subscriptionsPrice,
        highPrice:
          workstreams.reduce((sum, w) => sum + (w.range ? w.range.highPrice : w.price), 0) +
          thirdParty.price +
          elixirSync.price +
          pmPrice +
          subscriptionsPrice,
      }
    : undefined;

  return {
    workstreams,
    thirdParty,
    elixirSync,
    billableHours,
    billablePrice,
    pmHours,
    pmPrice,
    pmRate: state.pmRate,
    pmPercent: state.pmPercent,
    pmFixedHours,
    pmVariableBaseHours,
    totalEffortHours,
    totalEffortPrice,
    subscriptions,
    subscriptionsPrice,
    grandTotalPrice: totalEffortPrice + subscriptionsPrice,
    range,
  };
}

/** One onderdeel's contribution to one phase group - the whole onderdeel, or just the slice of its lines in this phase. */
export interface PhaseGroupRow {
  key: string;
  label: LocalizedString;
  /** This onderdeel's display order within this phase group - see WorkstreamTotals.order. */
  order: number;
  hours: number;
  hourlyRate: number;
  price: number;
  pmHours: number;
  pmPrice: number;
  /**
   * The onderdeel's own effective PM % (see WorkstreamTotals.pmPercent). For
   * a workstream sliced across phases, this is still the whole workstream's
   * blended percentage, not a per-slice one - close enough to pair with
   * pmHours in every practical case, since per-line PM % overrides and
   * multi-phase lines rarely combine.
   */
  pmPercent: number;
  retainer?: { months: number; monthlyHours: number; monthlyPrice: number };
  /** True when this onderdeel's own lines span more than one phase, so this row is only part of it. */
  isPartial: boolean;
}

export interface PhaseGroup {
  phase: ProjectPhase | null;
  rows: PhaseGroupRow[];
  /** Implementation + PM, the same basis as the per-onderdeel Total (incl. PM) rows. */
  hours: number;
  price: number;
  /** Just this phase's own share of project management (already folded into hours/price above). */
  pmHours: number;
  pmPrice: number;
}

/**
 * Every included onderdeel (standard workstreams, then the integrations),
 * grouped by delivery phase in phase order. A standard workstream whose own
 * lines span multiple phases (see StandardLineItem.phase) contributes one
 * row per phase, each carrying just that phase's slice of its hours/price/PM
 * - `isPartial` flags those rows. `showPhases` is false when everything
 * sits in one phase, so views can skip phase headings that would only
 * repeat "Phase 1".
 */
export function groupByPhase(totals: EstimationTotals): { groups: PhaseGroup[]; showPhases: boolean } {
  const rows: (PhaseGroupRow & { phase: ProjectPhase | null })[] = [];

  for (const w of totals.workstreams.filter((ws) => ws.enabled)) {
    const slices = w.phaseSlices ?? [{ phase: w.phase, hours: w.hours, price: w.price, pmHours: w.pmHours, pmPrice: w.pmPrice }];
    const isPartial = slices.length > 1;
    for (const slice of slices) {
      rows.push({
        key: w.key,
        label: w.label,
        order: w.order,
        phase: slice.phase,
        hours: slice.hours,
        price: slice.price,
        hourlyRate: slice.hours > 0 ? slice.price / slice.hours : w.hourlyRate,
        pmHours: slice.pmHours,
        pmPrice: slice.pmPrice,
        pmPercent: w.pmPercent,
        retainer: w.retainer,
        isPartial,
      });
    }
  }
  for (const w of [totals.thirdParty, totals.elixirSync]) {
    if (!w.enabled) continue;
    rows.push({
      key: w.key,
      label: w.label,
      order: w.order,
      phase: w.phase,
      hours: w.hours,
      price: w.price,
      hourlyRate: w.hourlyRate,
      pmHours: w.pmHours,
      pmPrice: w.pmPrice,
      pmPercent: w.pmPercent,
      isPartial: false,
    });
  }

  // Onderdelen (or slices) without a phase ("n.v.t.") come last, as their own group.
  const groups = ([1, 2, 3, null] as const)
    .map((phase) => {
      const groupRows: PhaseGroupRow[] = rows.filter((r) => r.phase === phase).sort((a, b) => a.order - b.order);
      return {
        phase,
        rows: groupRows,
        hours: groupRows.reduce((sum, w) => sum + w.hours + w.pmHours, 0),
        price: groupRows.reduce((sum, w) => sum + w.price + w.pmPrice, 0),
        pmHours: groupRows.reduce((sum, w) => sum + w.pmHours, 0),
        pmPrice: groupRows.reduce((sum, w) => sum + w.pmPrice, 0),
      };
    })
    .filter((group) => group.rows.length > 0);
  return { groups, showPhases: groups.length > 1 };
}

export interface StageTotals {
  hours: number;
  /** Implementation + PM + the subscriptions of integrations in this stage. */
  price: number;
}

/**
 * Splits the grand total by sales stage, for the forecast: what's already won
 * and what is still proposed. Every included onderdeel counts with its PM; an
 * integration's subscription follows that integration's stage. The two prices
 * always add up to grandTotalPrice.
 */
export function totalsByStage(totals: EstimationTotals): Record<DealStage, StageTotals> {
  const result: Record<DealStage, StageTotals> = {
    proposal: { hours: 0, price: 0 },
    closed_won: { hours: 0, price: 0 },
  };
  const onderdelen = [...totals.workstreams, totals.thirdParty, totals.elixirSync].filter((w) => w.enabled);
  for (const w of onderdelen) {
    result[w.stage].hours += w.hours + w.pmHours;
    result[w.stage].price += w.price + w.pmPrice;
  }
  const [elixirSyncSubscription, thirdPartySubscription] = totals.subscriptions;
  result[totals.elixirSync.stage].price += elixirSyncSubscription?.price ?? 0;
  result[totals.thirdParty.stage].price += thirdPartySubscription?.price ?? 0;
  return result;
}
