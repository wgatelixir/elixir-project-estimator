import type { TeamState } from "@/lib/types";

// Pure helpers (no database access), so client components can import them.

/** Roles to offer for picking (not archived) - plus `keepId`, so a line that already has an archived role still shows it. */
export function pickableRoles(team: TeamState, keepId?: string | null) {
  return team.roles.filter((r) => !r.archived || r.id === keepId);
}

export function pickableMembers(team: TeamState, keepId?: string | null) {
  return team.members.filter((m) => !m.archived || m.id === keepId);
}

/** Display name for a role id; "" for none, the localized "(removed)" fallback is the caller's job when this returns null for a non-null id. */
export function roleName(team: TeamState, id: string | null | undefined): string | null {
  if (!id) return null;
  return team.roles.find((r) => r.id === id)?.name ?? null;
}

export function personName(team: TeamState, id: string | null | undefined): string | null {
  if (!id) return null;
  return team.members.find((m) => m.id === id)?.name ?? null;
}
