// Shared shape for an estimation's editable state. Persisted as JSON on the
// Estimation.data column (see prisma/schema.prisma) and used directly by the UI.

export type Locale = "en" | "nl";

/** English/Dutch pair for any piece of client-facing content (topic, label, comment). */
export interface LocalizedString {
  en: string;
  nl: string;
}

export interface ComplexityTableEntry {
  hours: number;
  comment?: LocalizedString | null;
}

// Keyed by the complexity level's display label (e.g. "Standard", "High complexity").
export type ComplexityTable = Record<string, ComplexityTableEntry>;

// "Desk work" only exists on estimations created from the V2 template; V3 uses
// "Preparation" for session preparation and "Risk Buffer" for contingency lines.
export type LineActivityType =
  | "Session"
  /** Prep/write-up work before a Session or Interview (merged from "Session Prep" and "Interview Setup" - same activity, generic wording so it doesn't need to match the booking's own name). */
  | "Preparation"
  /** Follow-up/write-up work after a Session or Interview (merged from "Recap" and "Interview Recap" - the mirror of Preparation). */
  | "Wrap-up"
  /**
   * Mechanically identical to "Session" (can have Preparation/Wrap-up/Setup
   * linked to it, same occurrences/complexity/range propagation) - a separate
   * wording for a booking that's specifically an interview, so its badge
   * doesn't read "Session" next to a topic that already says "Interview".
   */
  | "Interview"
  | "Setup"
  | "Risk Buffer"
  | "Desk work"
  // Service activities, offered in client-specific workstreams.
  | "Consulting"
  | "Development"
  | "Support"
  // Hours planned explicitly as project management; these lines get no PM % on top.
  | "Project Management";

export interface StandardLineItem {
  id: string;
  activity: LineActivityType;
  topic: LocalizedString;
  standardEffort: number;
  /**
   * How many Elixir people this line needs; missing/null = 1. Multiplies
   * into the final effort (see lineItemFinalEffort) - a 4-hour session with
   * 2 people budgets 8 hours, not 4. Applies to every activity type, not
   * just Session/Session Prep.
   */
  peopleCount?: number | null;
  /**
   * How many times this line actually happens; missing/null = 1. Multiplies
   * into the final effort the same way peopleCount does - 3 occurrences of
   * a 4-hour session with 2 people budgets 24 hours, not 4. Typically set on
   * a Session (or Session Prep) that recurs, but not restricted to those.
   */
  occurrences?: number | null;
  /**
   * This line's planned calendar date(s), one slot per occurrence (so 3
   * occurrences can land on 3 different days) - index i is occurrence i's
   * date, as an ISO "YYYY-MM-DD" calendar date (never a timestamp, so it
   * can't shift a day depending on the viewer's time zone). null at an
   * index = that occurrence isn't scheduled yet; missing/undefined = none
   * of them are. Purely a planning aid shown on the Planning tab's
   * calendar/Gantt - never affects hours, price or any other total.
   */
  plannedDates?: (string | null)[] | null;
  /**
   * Per-occurrence topic override, same indexing as plannedDates - lets 3
   * occurrences of one line be renamed independently (e.g. 3 planned
   * workshops that turn out to cover 3 different teams) instead of sharing
   * this line's own `topic`. null at an index = that occurrence uses this
   * line's own topic; missing/undefined = none of them override it.
   */
  occurrenceTopics?: (LocalizedString | null)[] | null;
  /**
   * Per-occurrence end date ("YYYY-MM-DD"), same indexing as plannedDates -
   * turns that occurrence's own plannedDates entry into the start of a date
   * range instead of a single day, for any activity (a Session that runs
   * over two days, a Consulting block spanning a week, etc). null at an
   * index = that occurrence is a single day; missing/undefined = none of
   * them have a range. See occurrenceSpan in planning.ts for turning this +
   * the matching plannedDates entry into a normalized start/end.
   */
  occurrenceEndDates?: (string | null)[] | null;
  /**
   * Per-occurrence dates of the CONTINUATION parts of a block that is longer than a
   * working day (more than 8 hours per person, see occurrenceParts in planning.ts),
   * same indexing as plannedDates. Entry k-1 is the date of part k (k = 2, 3, ...);
   * the first part is the occurrence's own date. Missing/null = the parts simply
   * follow on the next working days. Only set once someone moves a part to another
   * day; ignored while the occurrence has an end date (a range spreads its hours
   * over the range instead).
   */
  occurrencePartDates?: (string[] | null)[] | null;
  /**
   * Per-occurrence "tentative" mark, same indexing as plannedDates: set on every date
   * the automatic planner (src/lib/autoPlan.ts) proposed and nobody has confirmed yet.
   * A tentative date is a real date everywhere (occupancy, warnings, Gantt), it is only
   * drawn as a proposal and may be replaced by the next proposal. Moving or changing the
   * date by hand removes the mark. `month` remembers the month the occurrence was planned
   * in before the proposal, so discarding the proposal puts it back. null/missing = firm.
   */
  occurrenceTentative?: ({ month: string | null } | null)[] | null;
  /**
   * Per-occurrence planned month ("YYYY-MM"), same indexing as plannedDates -
   * for an occurrence that is known to happen "in January 2027" but has no
   * date yet. It only matters while that occurrence's plannedDates entry is
   * empty: setting a date replaces it (the date's own month wins), clearing
   * the date falls back to the month the date was in. Shown at the bottom of
   * that month on the Planning calendar, from where it can be dragged onto a
   * day. Planning aid only - never changes hours or price.
   */
  plannedMonths?: (string | null)[] | null;
  /**
   * Per-occurrence link to a specific occurrence of the line this one is
   * `linkedTo` (e.g. which Session occurrence a Session Prep occurrence
   * actually preps) - same indexing as plannedDates, each entry an index
   * into the parent's own occurrences. null/missing at an index = pair by
   * matching position instead (this occurrence's own index), which is right
   * for the common case since a linked line's occurrence count is kept in
   * sync with its parent's (see setLineOccurrences) - this only needs
   * setting when a parent has several occurrences and the prep/wrap-up for
   * one of them doesn't line up by position. Meaningless when `linkedTo`
   * isn't set. Purely a planning-aid grouping for the Gantt chart; never
   * affects hours, price or any other total.
   */
  occurrenceParentLinks?: (number | null)[] | null;
  /**
   * Who does this line, for project planning: one entry per Elixir person
   * (a line can need several - see `peopleCount`), each a role (TeamRole id)
   * and/or a person (TeamMember id) from the Team page. This is the line's
   * default for every occurrence; `occurrenceAssignees` overrides it for a
   * single occurrence. Ids only (never names) so renaming someone on the
   * Team page updates every estimation. Purely a planning aid - never
   * affects hours, price or any other total.
   */
  assignees?: Assignee[];
  /** True while `assignees` still holds the defaults from src/lib/defaultRoles.ts (role per activity + the person playing it on this project); editing the people by hand sets it to false for good. */
  assigneesAuto?: boolean | null;
  /**
   * Per-occurrence override, same indexing as plannedDates. null/missing at
   * an index = that occurrence follows `assignees`; an empty array = nobody
   * on that occurrence, on purpose.
   */
  occurrenceAssignees?: (Assignee[] | null)[] | null;
  /** @deprecated Single role/person fields from the first version of the Team feature; rewritten into `assignees` on load by migrateAssignees and never written. */
  assignedRoleId?: string | null;
  /** @deprecated See assignedRoleId. */
  assignedPersonId?: string | null;
  /** @deprecated See assignedRoleId. */
  occurrenceRoleIds?: (string | null)[] | null;
  /** @deprecated See assignedRoleId. */
  occurrencePersonIds?: (string | null)[] | null;
  /**
   * This line's own hourly rate; missing/null = the workstream's rate. Lets a
   * client-specific workstream price consulting, development and support differently.
   */
  hourlyRate?: number | null;
  /**
   * This line's own PM percentage (a fraction, e.g. 0.15); missing/null = the
   * estimation's own pmPercent. Lets a client-specific workstream carry less
   * (or more) PM overhead on one line than the rest - e.g. a Support line
   * that isn't really project-managed. Has no effect on a "Project
   * Management" line itself: those are already excluded from the PM base.
   */
  pmPercent?: number | null;
  /** Which of the workstream's two complexity tables this line's dropdown looks up. */
  complexityTable: "session" | "setup";
  /** Key into that table (e.g. "Standard", "High"). */
  complexity: string;
  /**
   * Optional low/high bound, each a key into the same complexity table as
   * `complexity` (or missing/null = not set - no range shown for this line).
   * Purely a discussion aid shown next to the final effort: it never changes
   * the committed total or budget figure itself, but does surface as its own
   * separate range row - in the editor, and in the client-facing Proposal
   * Summary/PDF - alongside that total.
   */
  rangeLow?: string | null;
  rangeHigh?: string | null;
  /**
   * The Session line this line belongs to (e.g. a Session Prep line's session).
   * Switching that session on/off switches this line with it; this line can still be
   * toggled on its own afterwards. `null` = deliberately unlinked; missing = take the
   * template's link (estimations saved before links existed).
   */
  linkedTo?: string | null;
  comment?: LocalizedString | null;
  /** Unchecked lines are kept (for re-enabling) but excluded from totals. */
  enabled: boolean;
  /**
   * Overrides the workstream's own phase for this one line (e.g. one session
   * of a workstream delivered in phase 1, another in phase 2). Missing =
   * inherit the workstream's phase; `null` = this line explicitly has no
   * phase, regardless of the workstream's.
   */
  phase?: ProjectPhase | null;
}

/**
 * Which delivery phase an onderdeel is planned in. On the state, `null` means
 * "not applicable" (no phase) and a missing value means phase 1 (estimations
 * saved before phases existed).
 */
export type ProjectPhase = 1 | 2 | 3;

/**
 * Sales stage of an onderdeel: still being proposed (counts toward the forecast)
 * or already won. Missing = "proposal" (estimations saved before stages existed).
 */
export type DealStage = "proposal" | "closed_won";

export type CustomWorkstreamType = "support" | "change_requests" | "continuous_improvement" | "other";

/** Present only on workstreams the user created on the Cover page (not from the template). */
export interface CustomWorkstreamSettings {
  type: CustomWorkstreamType;
  /**
   * null = one-off, priced like any other workstream. A number = a monthly
   * retainer for that many months: the line hours are per month, and the
   * workstream's hours and price are the monthly figures times the months.
   */
  retainerMonths: number | null;
}

/**
 * This workstream's own view state in the editor - which lines are shown,
 * not which lines exist. Saved with the estimation (not just this browser's
 * localStorage) so reopening it - on any computer - looks the way it did
 * when it was last saved, same as any other field here.
 */
export interface WorkstreamViewState {
  /**
   * WorkstreamPanel's activity filter - an ActivityBand (see src/lib/style.ts)
   * or "all". Loosely typed as a plain string since the set of valid bands
   * can change (e.g. a later activity-type merge); an unrecognized value
   * just shows no matching lines until the filter is changed, rather than
   * breaking anything. Missing = "all".
   */
  activityFilter?: string;
  /** WorkstreamPanel's "Only active" toggle - hides fully-disabled lines. Missing = false. */
  showOnlyEnabled?: boolean;
}

export interface StandardWorkstream {
  key: string;
  label: LocalizedString;
  phase?: ProjectPhase | null;
  stage?: DealStage;
  /**
   * Display order among the other workstreams sharing this one's phase;
   * missing = fall back to this workstream's position in the saved array
   * (today's only ordering, so nothing changes until someone reorders).
   * Set by dragging a row in the editor's "Overview by phase" tab - see
   * groupByPhase, which sorts each phase's rows by this.
   */
  order?: number | null;
  custom?: CustomWorkstreamSettings;
  /** A disabled workstream contributes 0 hours/price and is collapsed in the UI. */
  enabled: boolean;
  hourlyRate: number;
  /**
   * This workstream's own PM percentage (a fraction); missing/null = the
   * estimation's own pmPercent. Sits between that global default and a
   * line's own override in StandardLineItem.pmPercent: a line resolves as
   * `item.pmPercent ?? workstream.pmPercent ?? estimation.pmPercent`. Lets a
   * client-specific workstream set its own PM overhead once, for every
   * activity in it, still overridable per line where needed.
   */
  pmPercent?: number | null;
  items: StandardLineItem[];
  sessionComplexity: ComplexityTable;
  setupComplexity: ComplexityTable;
  viewState?: WorkstreamViewState;
}

export type ThirdPartyActivityType = "Session" | "Setup";

export interface ThirdPartyLineItem {
  id: string;
  activity: ThirdPartyActivityType;
  topic: LocalizedString;
  from?: string | null;
  to?: string | null;
  complexity: string;
  enabled: boolean;
}

export interface ThirdPartyIntegrationState {
  enabled: boolean;
  phase?: ProjectPhase | null;
  stage?: DealStage;
  hourlyRate: number;
  items: ThirdPartyLineItem[];
  sessionComplexity: ComplexityTable;
  setupComplexity: ComplexityTable;
  subscriptionQty: number;
  subscriptionUnitPrice: number;
}

export interface ElixirSyncLineItem {
  id: string;
  label: string;
  optimistic: number;
  pessimistic: number;
  realistic: number;
}

export interface ElixirSyncStream {
  id: string;
  label: string;
  /** Mirrors the "What do you need?" checkbox column in the source sheet. */
  included: boolean;
  items: ElixirSyncLineItem[];
}

export interface ElixirSyncIntegrationState {
  enabled: boolean;
  phase?: ProjectPhase | null;
  stage?: DealStage;
  hourlyRate: number;
  streams: ElixirSyncStream[];
  subscriptionQty: number;
  subscriptionUnitPrice: number;
}

export type HubSpotEdition = "starter" | "professional" | "enterprise";

/**
 * Whether HubSpot's new EMEA Seats-and-Credits pricing even applies to this
 * deal - the source material calls getting this wrong "the most common
 * mistake". `null` = not yet determined; the panel won't claim an answer
 * either way until the user has actually checked.
 */
export interface HubSpotLicenseApplicability {
  newEmeaCustomerSinceOct2026: boolean | null;
  existingHubSpotCustomer: boolean | null;
  beneluxOrNordicsPilot: boolean | null;
  newPortalUnderExistingMultiPortal: boolean | null;
}

/**
 * HubSpot's own software subscription cost (seats + credits), kept entirely
 * separate from the Elixir implementation-services estimate above - this
 * pricing is maintained by HubSpot, changes on its own schedule, and must
 * never be silently folded into Elixir's hours x rate totals.
 */
export interface HubSpotLicenseState {
  enabled: boolean;
  applicability: HubSpotLicenseApplicability;
  edition: HubSpotEdition;
  gtmSeats: number;
  opsSeats: number;
  /** Price not published in the source material - tracked for completeness, excluded from the total. */
  viewOnlySeats: number;
  expectedRecords: number;
  expectedEmailsPerMonth: number;
  expectedCreditsPerMonth: number;
  notes: string;
}

export interface EstimationState {
  /** Drives both the editor UI language and the Proposal Summary/PDF - a client-facing proposal should read in the client's language. */
  locale: Locale;
  standardWorkstreams: StandardWorkstream[];
  thirdPartyIntegration: ThirdPartyIntegrationState;
  elixirSyncIntegration: ElixirSyncIntegrationState;
  pmRate: number;
  pmPercent: number;
  /**
   * The Cover page's bulk-apply rate for implementation work: typing a new
   * value here updates every standard workstream, Third Party Integration
   * and ElixirSync Integration whose hourlyRate still equals the current
   * serviceRate, so one field can reprice a whole estimation's "everything
   * except PM" in one go. Onderdelen already set to a different (manually
   * overridden) rate are left alone - still editable individually per tab.
   */
  serviceRate: number;
  hubspotLicense: HubSpotLicenseState;
  /**
   * Switches the Planning tab (a monthly calendar for scheduling sessions on
   * a date, plus a per-workstream Gantt chart derived from those dates) on
   * for this estimation. Missing/false = off, same as before this existed.
   * Turning it off again never clears anyone's StandardLineItem.plannedDates
   * - it only hides the tab, same philosophy as src/lib/features.ts.
   */
  planningEnabled?: boolean;
  /**
   * The editor's last-open top-level tab (e.g. "cover", "planning",
   * "proposal_summary") or - when it matches a StandardWorkstream.key -
   * that workstream's own panel. Saved with the estimation so reopening it
   * returns to where it was left, rather than always starting on Cover.
   * Missing = Cover (today's default).
   */
  activeTab?: string;
  /**
   * The Planning tab's Gantt chart - which group/line rows are currently
   * expanded (see PlanningGantt's own RenderRow keys), across every
   * workstream at once, since the chart renders them all in one shared
   * tree. Missing/empty = everything collapsed to its workstream summary
   * row (today's default).
   */
  ganttExpandedKeys?: string[];
  /**
   * The Claude tab: which prompts (SOW, proposal as Google Doc, proposal as
   * slides) are ticked for the next hand-off to Claude, and any edit the user
   * made to a prompt's text. See src/lib/claudePrompts.ts. Missing = nothing
   * ticked, every prompt at its default text.
   */
  claudePrompts?: import("./claudePrompts").ClaudePromptsState;
  /**
   * Who is the project manager on this estimation (role + person from the Team
   * page; a list in case of a hand-over). Project management is charged as a
   * percentage of the hours, so it is not a line with assignees of its own -
   * this is where it gets a name. Planning aid only: never changes hours or
   * price. Missing/empty = nobody named yet.
   */
  projectManagers?: Assignee[];
  /**
   * The project team: who plays each Team role on this estimation (TeamRole id ->
   * TeamMember id, null/missing = not chosen yet). The default roles per activity
   * (src/lib/defaultRoles.ts) are filled with these people. Planning aid only.
   */
  roleCast?: Record<string, string | null>;
}

export type EstimationStatus = "DRAFT" | "FINAL";

/** HubSpot's standard Sales Pipeline deal stages, in order. */
export type OpportunityPhase =
  | "QUALIFIED_TO_BUY"
  | "DEMO_SCHEDULED"
  | "PROPOSAL_SENT"
  | "DECISION_MAKER_BOUGHT_IN"
  | "CONTRACT_SENT"
  | "FORECASTED"
  | "CLOSED_WON"
  | "CLOSED_LOST";

export const OPPORTUNITY_PHASES: OpportunityPhase[] = [
  "QUALIFIED_TO_BUY",
  "DEMO_SCHEDULED",
  "PROPOSAL_SENT",
  "DECISION_MAKER_BOUGHT_IN",
  "CONTRACT_SENT",
  "FORECASTED",
  "CLOSED_WON",
  "CLOSED_LOST",
];

export interface EstimationSummary {
  id: string;
  clientName: string;
  projectName: string | null;
  ownerName: string | null;
  status: EstimationStatus;
  opportunityPhase: OpportunityPhase;
  /**
   * Stored independently of opportunityPhase, not derived from it - a deal
   * can be flagged Closed Won here without opportunityPhase also being set
   * to CLOSED_WON, and vice versa. Set both if you want them to agree.
   */
  closedWon: boolean;
  /** Target/deadline date tied to the Closed Won flag above. */
  closedWonDeadline: string | null;
  totalHours: number;
  totalPrice: number;
  createdAt: string;
  updatedAt: string;
}

export interface EstimationRecord extends EstimationSummary {
  data: EstimationState;
}

/** A read-only snapshot taken every time an estimation is created or saved - see EstimationVersion in prisma/schema.prisma. */
export interface EstimationVersionSummary {
  id: string;
  estimationId: string;
  /** 1, 2, 3... in save order for this estimation - shown as "v1", "v2". */
  versionNumber: number;
  clientName: string;
  projectName: string | null;
  ownerName: string | null;
  status: EstimationStatus;
  opportunityPhase: OpportunityPhase;
  closedWon: boolean;
  closedWonDeadline: string | null;
  totalHours: number;
  totalPrice: number;
  /** Set only when this snapshot was created by restoring an earlier one. */
  note: string | null;
  /** Who made this save; null on versions from before sign-in existed. */
  savedBy: string | null;
  createdAt: string;
}

export interface EstimationVersionRecord extends EstimationVersionSummary {
  data: EstimationState;
}

/** A role Elixir staffs projects with (maintained on the Team page, stored in the database - see TeamRole in prisma/schema.prisma). */
/** One Elixir person on an activity: a role and/or a named person (TeamRole / TeamMember ids). Either can be empty while it's still being filled in. */
export interface Assignee {
  roleId: string | null;
  personId: string | null;
}

export interface TeamRoleRecord {
  id: string;
  name: string;
  sortOrder: number;
  archived: boolean;
}

/** A colleague who can be put on an activity; `roleId` is the role they normally fill. */
/** A period one person is away (vacation, leave); both ends included. Capacity only - never changes hours or price. */
export interface Absence {
  id: string;
  /** "YYYY-MM-DD" */
  from: string;
  /** "YYYY-MM-DD", on or after `from` */
  to: string;
  label?: string;
}

export interface TeamMemberRecord {
  id: string;
  name: string;
  roleId: string | null;
  archived: boolean;
  absences: Absence[];
}

/** A company day / team-wide closure: nobody works. Same shape as a person's Absence, but the label is required (it is the name shown on the calendar). */
export interface TeamDayOff {
  id: string;
  from: string;
  to: string;
  label: string;
}

export interface TeamState {
  roles: TeamRoleRecord[];
  members: TeamMemberRecord[];
  /** Company days for the whole team (absent = none). */
  daysOff?: TeamDayOff[];
}
