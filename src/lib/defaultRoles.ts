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
// Only Assessment & Scoping and Sales Implementation have rules so far; the other
// workstreams follow. To change who does what, edit DEFAULT_ROLE_RULES below.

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

const interview = (n: number, slug: string, roles: RoleKey[]): RoleRule => ({
  wsKey: "business_assessment",
  rootId: `business_assessment-${n}-${slug}`,
  roles,
  scope: "all",
});
const sales = (n: number, slug: string, roles: RoleKey[], scope: RoleRule["scope"] = "all"): RoleRule => ({
  wsKey: "sales_implementation",
  rootId: `sales_implementation-${n}-${slug}`,
  roles,
  scope,
});

export const DEFAULT_ROLE_RULES: RoleRule[] = [
  // 1. Interviews: preparation and wrap-up by the consultant (the interview itself too - a proposal, not stated).
  interview(1, "strategy-interview", ["consultant"]),
  interview(2, "marketing-interview", ["consultant"]),
  interview(3, "sales-interview", ["consultant"]),
  interview(4, "service-interview", ["consultant"]),
  // 2. Data/IT interview: technical consultant.
  interview(5, "datait-interview-reverse-demo", ["technical_consultant"]),
  // 3. Solution design: always consultant and technical consultant.
  interview(6, "fit-gap-analysis-solution-design", ["consultant", "technical_consultant"]),
  // 4. Sales kick-off: the preparation is always the project manager's (the workshop itself is not set).
  sales(1, "sales-kick-off-workshop", ["project_manager"], "prepWrapup"),
  // 5. Lead management workshop; 6. deal management, account & activity, permissions & dashboards workshops.
  sales(2, "sales-workshop-1", ["technical_consultant"]),
  sales(3, "sales-workshop-2", ["technical_consultant"]),
  sales(4, "sales-workshop-3", ["technical_consultant"]),
  sales(5, "sales-workshop-4", ["technical_consultant"]),
  // 7. Sales validation: two people, consultant and technical consultant.
  sales(6, "sales-validation-session-1", ["consultant", "technical_consultant"]),
  sales(7, "sales-validation-session-2", ["consultant", "technical_consultant"]),
  // 8. Key user training: consultant (Admin user training is not set).
  sales(8, "key-user-training", ["consultant"]),
  // 9. Final check-in: technical consultant.
  sales(10, "final-checkin-session-before-go-live", ["technical_consultant"]),
];

/** 10. Setup: always the technical consultant - every standalone Setup line in these workstreams (a Setup line linked to a session follows that session's rule). */
const SETUP_WORKSTREAMS = ["sales_implementation"];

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
