"use client";

import type { Locale, TeamState } from "@/lib/types";
import { t, UI_STRINGS } from "@/lib/i18n";
import { personName, pickableMembers, pickableRoles, roleName } from "@/lib/teamUtils";

/**
 * Role + person for a piece of work, picked from the Team page's lists
 * (see TeamManager). Used for a line's default (WorkstreamPanel) and for a
 * single occurrence (PlanningPage). Only ids are stored, so renaming someone
 * on the Team page updates every estimation; an id that no longer resolves
 * (shouldn't happen - the Team page archives, never deletes) shows as
 * "(removed)" instead of silently vanishing. Choosing a person with a usual
 * role fills the role in when none is set yet.
 */
export function AssigneePicker({
  team,
  roleId,
  personId,
  onChange,
  locale,
  disabled = false,
  compact = false,
}: {
  team: TeamState;
  roleId: string | null;
  personId: string | null;
  onChange: (roleId: string | null, personId: string | null) => void;
  locale: Locale;
  disabled?: boolean;
  /** Smaller text, for the dense occurrence cards. */
  compact?: boolean;
}) {
  const s = UI_STRINGS.assignee;
  const roles = pickableRoles(team, roleId);
  const members = pickableMembers(team, personId);
  const cls = `rounded border border-slate-200 bg-white px-1.5 py-1 ${compact ? "max-w-[150px] text-[11px]" : "max-w-[190px] text-xs"} text-slate-700 hover:border-slate-300 focus:border-brand-indigo focus:outline-none disabled:cursor-not-allowed disabled:opacity-50`;
  const roleMissing = roleId && roleName(team, roleId) === null;
  const personMissing = personId && personName(team, personId) === null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <select
        value={roleId ?? ""}
        disabled={disabled}
        title={t(s.roleTitle, locale)}
        aria-label={t(s.roleLabel, locale)}
        onChange={(e) => onChange(e.target.value || null, personId)}
        className={cls}
      >
        <option value="">{t(s.roleLabel, locale)}: {t(s.unassigned, locale)}</option>
        {roleMissing && <option value={roleId}>{t(s.removed, locale)}</option>}
        {roles.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
            {r.archived ? ` ${t(s.archivedSuffix, locale)}` : ""}
          </option>
        ))}
      </select>
      <select
        value={personId ?? ""}
        disabled={disabled}
        title={t(s.personTitle, locale)}
        aria-label={t(s.personLabel, locale)}
        onChange={(e) => {
          const nextPerson = e.target.value || null;
          const usual = nextPerson ? team.members.find((m) => m.id === nextPerson)?.roleId ?? null : null;
          onChange(roleId ?? usual, nextPerson);
        }}
        className={cls}
      >
        <option value="">{t(s.personLabel, locale)}: {t(s.unassigned, locale)}</option>
        {personMissing && <option value={personId}>{t(s.removed, locale)}</option>}
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
            {m.archived ? ` ${t(s.archivedSuffix, locale)}` : ""}
          </option>
        ))}
      </select>
    </span>
  );
}
