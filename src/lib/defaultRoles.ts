// Default roles per activity, and the "project team" (role -> person) that fills them in.
//
// Who does an activity is planning information only (see Assignee in types.ts):
// nothing here changes hours or price.
//
// How it works:
//  1. Per estimation the user picks, for every role on the Team page, who plays
//     that role on this project (`EstimationState.roleCast`: roleId -> personId).
//  2. The rules below say which role does which activity (by line id). A rule names
//     a role *type* ("consultant", "technical consultant", ...), not a Team role id,
//     because the Team page is free text: the type is matched to a Team role by name
//     (see ROLE_NAMES). No role with that name on the Team page = the rule is skipped.
//  3. `applyDefaultRoles` writes the result into each line's own `assignees`, with the
//     person from the project team filled in. A line is only touched while it was never
//     assigned by hand (`assignees` missing) or still carries these defaults
//     (`assigneesAuto`); editing the line's people by hand clears that flag for good.
//     Per-occurrence overrides (`occurrenceAssignees`) are never touched.
//
// Every template workstream has rules (Assessment & Scoping and Sales as stated; the others
// follow the same pattern and are proposals). To change who does what, edit DEFAULT_ROLE_RULES below.

import type { Assignee, EstimationState, StandardLineItem, StandardWorkstream, TeamRoleRecord, TeamState } from "./types";

export type RoleKey = "consultant" | "technical_consultant" | "project_manager" | "account_manager";

/** Team role names (lower case, without spaces/hyphens) that count as each role type. Exact match - "technical consultant" must not count as "consultant". */
const ROLE_NAMES: Record<RoleKey, string[]> = {
  consultant: ["consultant", "solutionconsultant", "functionalconsultant", "businessconsultant"],
  technical_consultant: ["technicalconsultant", "technischconsultant"],
  project_manager: ["projectmanager"],
  account_manager: ["accountmanager"],
};

const normalizeName = (name: string) => name.toLowerCase().replace(/[\s\-_]/g, "");

/** The Team role that plays `key` (first one by sort order, archived roles ignored), or null while the Team page has no such role. */
export function findTeamRole(team: TeamState, key: RoleKey): TeamRoleRecord | null {
  const names = ROLE_NAMES[key];
  return (
    team.roles
      .filter((r) => !r.archived && names.includes(normalizeName(r.name)))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))[0] ?? null
  );
}

interface RoleRule {
  wsKey: string;
  /** The session/interview (or standalone line) the rule is for. */
  rootId: string;
  roles: RoleKey[];
  /** "all" = the line and every line linked to it (preparation, wrap-up, write-up); "prepWrapup" = only its linked preparation and wrap-up lines. */
  scope: "all" | "prepWrapup";
}

const C: RoleKey = "consultant";
const T: RoleKey = "technical_consultant";
const PM: RoleKey = "project_manager";

/** One rule; the workstream key is the part of the id before its line number. */
const rule = (rootId: string, roles: RoleKey[], scope: RoleRule["scope"] = "all"): RoleRule => ({
  wsKey: rootId.split(/-\d+-/)[0],
  rootId,
  roles,
  scope,
});

export const DEFAULT_ROLE_RULES: RoleRule[] = [
  // ---- Assessment & Scoping. Interviews: consultant (preparation and wrap-up as stated; the interview itself too - a proposal).
  rule("business_assessment-1-strategy-interview", [C]),
  rule("business_assessment-2-marketing-interview", [C]),
  rule("business_assessment-3-sales-interview", [C]),
  rule("business_assessment-4-service-interview", [C]),
  rule("business_assessment-5-datait-interview-reverse-demo", [T]),
  rule("business_assessment-6-fit-gap-analysis-solution-design", [C, T]), // solution design: always both

  // ---- Technical Assessment. Proposal, same pattern: all technical consultant.
  rule("technical_assessment-1-understanding-situation-processes", [T]),
  rule("technical_assessment-2-best-practice-integration-flow", [T]),
  rule("technical_assessment-3-adapted-integration-flow", [T]),
  rule("technical_assessment-4-data-mapping-i", [T]),
  rule("technical_assessment-5-data-mapping-ii", [T]),
  rule("technical_assessment-6-functional-requirements", [T]),

  // ---- Data Migration. Proposal: technical consultant (the Setup lines follow the Setup rule below).
  rule("data_migration-1-best-practices-customer-input", [T]),
  rule("data_migration-2-data-mapping-i", [T]),
  rule("data_migration-3-migration-checkin-i", [T]),
  rule("data_migration-4-migration-checkin-ii", [T]),
  rule("data_migration-5-test-load-alignment-validation", [T]),
  rule("data_migration-6-prod-load-alignment-validation", [T]),

  // ---- Sales / Service / Marketing Implementation: same pattern.
  // Kick-off: only the preparation is the project manager's (the workshop itself is not set).
  rule("sales_implementation-1-sales-kick-off-workshop", [PM], "prepWrapup"),
  rule("service_implementation-1-service-kick-off-workshop", [PM], "prepWrapup"),
  rule("marketing_implementation-1-marketing-kick-off-session", [PM], "prepWrapup"),
  // Process / permission / dashboard workshops: technical consultant.
  rule("sales_implementation-2-sales-workshop-1", [T]),
  rule("sales_implementation-3-sales-workshop-2", [T]),
  rule("sales_implementation-4-sales-workshop-3", [T]),
  rule("sales_implementation-5-sales-workshop-4", [T]),
  rule("service_implementation-2-service-workshop-1", [T]),
  rule("service_implementation-3-service-workshop-2", [T]),
  rule("service_implementation-4-service-workshop-3", [T]),
  rule("service_implementation-5-service-workshop-4", [T]),
  rule("marketing_implementation-2-marketing-workshop-1", [T]),
  rule("marketing_implementation-3-marketing-workshop-2", [T]),
  rule("marketing_implementation-4-marketing-workshop-3", [T]),
  rule("marketing_implementation-5-marketing-workshop-4", [T]),
  rule("marketing_implementation-6-marketing-workshop-5", [T]),
  rule("marketing_implementation-7-marketing-workshop-6", [T]),
  rule("marketing_implementation-8-marketing-workshop-7", [T]),
  // Validation sessions: two people, consultant and technical consultant.
  rule("sales_implementation-6-sales-validation-session-1", [C, T]),
  rule("sales_implementation-7-sales-validation-session-2", [C, T]),
  rule("service_implementation-6-service-validation-session-1", [C, T]),
  rule("service_implementation-7-service-validation-session-2", [C, T]),
  rule("marketing_implementation-9-marketing-validation-session-1", [C, T]),
  // Key user training: consultant (Admin user training is not set).
  rule("sales_implementation-8-key-user-training", [C]),
  rule("service_implementation-8-key-user-training", [C]),
  rule("marketing_implementation-19-key-user-training", [C]), // a preparation line without a session of its own
  // Final check-in: technical consultant.
  rule("sales_implementation-10-final-checkin-session-before-go-live", [T]),
  rule("service_implementation-10-final-checkin-session-before-go-live", [T]),
  rule("marketing_implementation-10-marketing-validation-session-2", [T]), // "Overall & Campaign Check-in Session"

  // ---- CMS Implementation. Proposal: training by the consultant, everything else technical (the kick-off is not set).
  rule("cms_implementation-2-setup-future-branding", [T]),
  rule("cms_implementation-3-page-template-review", [T]),
  rule("cms_implementation-4-cms-training-i", [C]),
  rule("cms_implementation-5-cms-training-ii", [C]),
  rule("cms_implementation-6-migration-session-i", [T]),
  rule("cms_implementation-7-migration-session-ii", [T]),
  rule("cms_implementation-8-setup-checkin-fine-tuning-alignment-i", [T]),
  rule("cms_implementation-9-setup-checkin-fine-tuning-alignment-ii", [T]),

  // ---- DealHub Implementation. Proposal: all technical consultant (the kick-off is not set).
  rule("dealhub_implementation-2-setup-analysis-reverse-demo", [T]),
  rule("dealhub_implementation-3-playbook-setup", [T]),
  rule("dealhub_implementation-4-product-setup", [T]),
  rule("dealhub_implementation-5-pricing-discount-setup", [T]),
  rule("dealhub_implementation-6-pricing-discount-rule-setup", [T]),
  rule("dealhub_implementation-7-data-migration-alignment", [T]),
  rule("dealhub_implementation-8-dealroom-setup", [T]),
  rule("dealhub_implementation-9-setup-checkin-session-i", [T]),
  rule("dealhub_implementation-10-setup-checkin-session-ii", [T]),
  rule("dealhub_implementation-11-final-wrap-up-before-training", [T]),
];

/** Setup: always the technical consultant - every standalone Setup line in the template workstreams (a Setup line linked to a session follows that session's rule). */
const SETUP_WORKSTREAMS = [
  "business_assessment",
  "technical_assessment",
  "data_migration",
  "sales_implementation",
  "service_implementation",
  "marketing_implementation",
  "cms_implementation",
  "dealhub_implementation",
];

/** The role types that should do `item`, or null when no rule covers it. */
export function defaultRoleKeys(ws: StandardWorkstream, item: StandardLineItem): RoleKey[] | null {
  for (const rule of DEFAULT_ROLE_RULES) {
    if (rule.wsKey !== ws.key) continue;
    if (item.id === rule.rootId) return rule.scope === "all" ? rule.roles : null;
    if (item.linkedTo === rule.rootId) {
      if (rule.scope === "all" || item.activity === "Preparation" || item.activity === "Wrap-up") return rule.roles;
    }
  }
  if (SETUP_WORKSTREAMS.includes(ws.key) && item.activity === "Setup" && !item.linkedTo) return ["technical_consultant"];
  return null;
}

function sameAssignees(a: Assignee[] | undefined, b: Assignee[]): boolean {
  const x = a ?? [];
  return x.length === b.length && x.every((e, i) => e.roleId === b[i].roleId && e.personId === b[i].personId);
}

/**
 * Fills in each rule line's default people (role + the person who plays that role
 * on this project) - see the file comment. Returns `data` itself when nothing changes.
 */
export function applyDefaultRoles(data: EstimationState, team: TeamState): EstimationState {
  const cast = data.roleCast ?? {};
  let changed = false;
  const standardWorkstreams = data.standardWorkstreams.map((ws) => {
    let wsChanged = false;
    const items = ws.items.map((item) => {
      if (item.assignees !== undefined && !item.assigneesAuto) return item;
      const keys = defaultRoleKeys(ws, item);
      if (!keys) return item;
      const wanted: Assignee[] = [];
      for (const key of keys) {
        const role = findTeamRole(team, key);
        if (!role) continue;
        const personId = cast[role.id] ?? null;
        wanted.push({ roleId: role.id, personId: team.members.some((m) => m.id === personId) ? personId : null });
      }
      if (wanted.length === 0 && item.assignees === undefined) return item;
      if (sameAssignees(item.assignees, wanted) && item.assigneesAuto) return item;
      wsChanged = true;
      return { ...item, assignees: wanted, assigneesAuto: true };
    });
    if (!wsChanged) return ws;
    changed = true;
    return { ...ws, items };
  });
  return changed ? { ...data, standardWorkstreams } : data;
}

/** Who is named as project manager: the person(s) picked on the Rates card, else whoever plays the "Project manager" role in the project team. */
export function effectiveProjectManagers(data: EstimationState, team: TeamState): Assignee[] {
  const picked = (data.projectManagers ?? []).filter((a) => a.personId || a.roleId);
  if (picked.length > 0) return picked;
  const role = findTeamRole(team, "project_manager");
  const personId = role ? (data.roleCast?.[role.id] ?? null) : null;
  return role && personId ? [{ roleId: role.id, personId }] : [];
}
