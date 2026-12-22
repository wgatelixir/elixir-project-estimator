import { prisma } from "@/lib/prisma";
import type { Absence, TeamDayOff, TeamState } from "@/lib/types";

export const TEAM_SETTINGS_ID = "team";

/** The whole team, archived entries included - an old estimation can still point at one, so every consumer needs to be able to resolve it. */
export async function loadTeam(): Promise<TeamState> {
  const [roles, members, settings] = await Promise.all([
    prisma.teamRole.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.teamMember.findMany({ orderBy: { name: "asc" } }),
    prisma.teamSettings.findUnique({ where: { id: TEAM_SETTINGS_ID } }),
  ]);
  return {
    daysOff: Array.isArray(settings?.daysOff) ? (settings.daysOff as unknown as TeamDayOff[]) : [],
    roles: roles.map((r) => ({ id: r.id, name: r.name, sortOrder: r.sortOrder, archived: r.archived })),
    members: members.map((m) => ({ id: m.id, name: m.name, roleId: m.roleId, archived: m.archived, absences: Array.isArray(m.absences) ? (m.absences as unknown as Absence[]) : [] })),
  };
}
