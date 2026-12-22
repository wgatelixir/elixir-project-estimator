"use client";

import type { Locale, TeamState } from "@/lib/types";
import { t, UI_STRINGS } from "@/lib/i18n";
import { pickableMembers, pickableRoles } from "@/lib/teamUtils";
import { GroupCard } from "./GroupCard";

/**
 * The project team of this estimation: for every role on the Team page, who plays
 * it on this project. The default roles per activity (src/lib/defaultRoles.ts) are
 * filled with these names, so picking "consultant = Anna" once puts Anna on every
 * activity the consultant does. Planning aid only - never changes hours or price.
 */
export function ProjectTeamCard({
  team,
  roleCast,
  onChange,
  locale,
}: {
  team: TeamState;
  roleCast: Record<string, string | null>;
  onChange: (next: Record<string, string | null>) => void;
  locale: Locale;
}) {
  const s = UI_STRINGS.coverPage;
  const roles = pickableRoles(team).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const select = "rounded border border-slate-300 bg-white px-2 py-1 text-sm focus:border-brand-indigo focus:outline-none";

  return (
    <GroupCard title={t(s.projectTeamTitle, locale)} description={t(s.projectTeamIntro, locale)} tone="indigo">
      {roles.length === 0 ? (
        <p className="p-3 text-sm text-slate-500">
          {t(s.projectTeamNoRoles, locale)}{" "}
          <a href="/team" className="font-medium text-brand-indigo hover:underline">
            {t(s.projectTeamGoToTeam, locale)}
          </a>
        </p>
      ) : (
        <div className="grid gap-x-6 gap-y-2 p-3 sm:grid-cols-2">
          {roles.map((role) => {
            const chosen = roleCast[role.id] ?? null;
            // People whose usual role this is first, then everyone else - anyone can play any role on a project.
            const members = pickableMembers(team, chosen).sort(
              (a, b) => Number(b.roleId === role.id) - Number(a.roleId === role.id) || a.name.localeCompare(b.name)
            );
            return (
              <label key={role.id} className="flex items-center justify-between gap-3 text-sm">
                <span className="text-slate-600">{role.name}</span>
                <select
                  value={chosen ?? ""}
                  onChange={(e) => onChange({ ...roleCast, [role.id]: e.target.value || null })}
                  className={`${select} min-w-[12rem]`}
                >
                  <option value="">{t(s.projectTeamNobody, locale)}</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                      {m.archived ? ` ${t(s.projectTeamArchived, locale)}` : ""}
                    </option>
                  ))}
                </select>
              </label>
            );
          })}
        </div>
      )}
    </GroupCard>
  );
}
