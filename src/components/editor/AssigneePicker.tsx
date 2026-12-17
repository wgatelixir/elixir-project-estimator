"use client";

import type { Assignee, Locale, TeamState } from "@/lib/types";
import { t, UI_STRINGS } from "@/lib/i18n";
import { personName, pickableMembers, pickableRoles, roleName } from "@/lib/teamUtils";
import { Plus, X, iconProps } from "@/components/ui/icons";

/** True when two assignees are "the same person on the job": same named person, or - for an unnamed role slot - the same role. */
function sameAssignee(a: Assignee, b: Assignee): boolean {
  if (a.personId || b.personId) return a.personId === b.personId;
  return a.roleId === b.roleId;
}

function label(team: TeamState, a: Assignee, removed: string): string {
  if (a.personId) return personName(team, a.personId) ?? removed;
  if (a.roleId) return roleName(team, a.roleId) ?? removed;
  return "";
}

/**
 * Who does a piece of work: a list with one row per Elixir person (role +
 * person from the Team page), so an activity that needs two people can name
 * both. Used for a line's default (WorkstreamPanel) and for a single
 * occurrence (PlanningPage). Only ids are stored, so renaming someone on the
 * Team page updates every estimation; an id that no longer resolves shows as
 * "(removed)". Choosing a person with a usual role fills the role in when the
 * row has none yet.
 *
 * `suggestions` is for a Preparation/Wrap-up line: the people on its Session,
 * offered as one-click chips so the choice of who prepares or writes up is a
 * pick from the session's own team (a chip toggles that person on/off) -
 * anyone else can still be added with the row selects.
 */
export function AssigneePicker({
  team,
  value,
  onChange,
  peopleCount,
  suggestions = [],
  locale,
  compact = false,
}: {
  team: TeamState;
  value: Assignee[];
  onChange: (next: Assignee[]) => void;
  /** How many people the line calls for - only used for the "x of n assigned" hint. */
  peopleCount: number;
  suggestions?: Assignee[];
  locale: Locale;
  /** Smaller text, for the dense occurrence cards. */
  compact?: boolean;
}) {
  const s = UI_STRINGS.assignee;
  const removed = t(s.removed, locale);
  const rows: Assignee[] = value.length > 0 ? value : [{ roleId: null, personId: null }];
  const cls = `rounded border border-slate-200 bg-white px-1.5 py-1 ${compact ? "max-w-[150px] text-[11px]" : "max-w-[190px] text-xs"} text-slate-700 hover:border-slate-300 focus:border-brand-indigo focus:outline-none`;
  const assigned = value.filter((a) => a.personId || a.roleId).length;
  const usable = suggestions.filter((a) => a.personId || a.roleId);

  function update(index: number, patch: Partial<Assignee>) {
    onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  return (
    <div className="space-y-1">
      {usable.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
          <span>{t(s.fromSession, locale)}</span>
          {usable.map((sug, i) => {
            const on = value.some((a) => sameAssignee(a, sug));
            return (
              <button
                key={`${sug.personId ?? sug.roleId}-${i}`}
                type="button"
                onClick={() => onChange(on ? value.filter((a) => !sameAssignee(a, sug)) : [...value.filter((a) => a.personId || a.roleId), sug])}
                aria-pressed={on}
                className={`rounded-full border px-2 py-0.5 font-medium transition-colors ${
                  on ? "border-brand-indigo bg-brand-indigo text-white" : "border-slate-300 bg-white text-slate-600 hover:border-brand-indigo hover:text-brand-indigo"
                }`}
              >
                {label(team, sug, removed)}
              </button>
            );
          })}
        </div>
      )}
      {rows.map((row, i) => {
        const roles = pickableRoles(team, row.roleId);
        const members = pickableMembers(team, row.personId);
        const roleMissing = row.roleId && roleName(team, row.roleId) === null;
        const personMissing = row.personId && personName(team, row.personId) === null;
        return (
          <div key={i} className="flex flex-wrap items-center gap-1.5">
            <select
              value={row.roleId ?? ""}
              title={t(s.roleTitle, locale)}
              aria-label={t(s.roleLabel, locale)}
              onChange={(e) => update(i, { roleId: e.target.value || null })}
              className={cls}
            >
              <option value="">{t(s.roleLabel, locale)}: {t(s.unassigned, locale)}</option>
              {roleMissing && <option value={row.roleId!}>{removed}</option>}
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                  {r.archived ? ` ${t(s.archivedSuffix, locale)}` : ""}
                </option>
              ))}
            </select>
            <select
              value={row.personId ?? ""}
              title={t(s.personTitle, locale)}
              aria-label={t(s.personLabel, locale)}
              onChange={(e) => {
                const personId = e.target.value || null;
                const usual = personId ? team.members.find((m) => m.id === personId)?.roleId ?? null : null;
                update(i, { personId, roleId: row.roleId ?? usual });
              }}
              className={cls}
            >
              <option value="">{t(s.personLabel, locale)}: {t(s.unassigned, locale)}</option>
              {personMissing && <option value={row.personId!}>{removed}</option>}
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.archived ? ` ${t(s.archivedSuffix, locale)}` : ""}
                </option>
              ))}
            </select>
            {value.length > 0 && (
              <button
                type="button"
                onClick={() => onChange(value.filter((_, j) => j !== i))}
                title={t(s.removePerson, locale)}
                aria-label={t(s.removePerson, locale)}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-brand-crimson"
              >
                <X {...iconProps} size={12} />
              </button>
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
        <button
          type="button"
          onClick={() => onChange([...value, { roleId: null, personId: null }])}
          disabled={value.length === 0 || (value.length > 0 && !value[value.length - 1].personId && !value[value.length - 1].roleId)}
          className="inline-flex items-center gap-0.5 font-medium text-brand-indigo hover:underline disabled:cursor-not-allowed disabled:opacity-40 disabled:no-underline"
        >
          <Plus {...iconProps} size={11} />
          {t(s.addPerson, locale)}
        </button>
        {peopleCount > 1 && (
          <span className={assigned < peopleCount ? "text-amber-600" : ""}>
            {t(s.assignedOf, locale).replace("{assigned}", String(assigned)).replace("{count}", String(peopleCount))}
          </span>
        )}
      </div>
    </div>
  );
}
