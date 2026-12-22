import { prisma } from "@/lib/prisma";
import type { Absence, TeamState } from "@/lib/types";

/** The whole team, archived entries included - an old estimation can still point at one, so every consumer needs to be able to resolve it. */
export async function loadTeam(): Promise<TeamState> {
  const [roles, members] = await Promise.all([
    prisma.teamRole.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    prisma.teamMember.findMany({ orderBy: { name: "asc" } }),
  ]);
  return {
    roles: roles.map((r) => ({ id: r.id, name: r.name, sortOrder: r.sortOrder, archived: r.archived })),
    members: members.map((m) => ({ id: m.id, name: m.name, roleId: m.roleId, archived: m.archived, absences: Array.isArray(m.absences) ? (m.absences as unknown as Absence[]) : [] })),
  };
}
