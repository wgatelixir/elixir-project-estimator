"use client";

import { useState } from "react";
import { Plus, Trash2, RefreshCw, iconProps } from "@/components/ui/icons";
import type { Absence, TeamDayOff, TeamMemberRecord, TeamRoleRecord, TeamState } from "@/lib/types";
import { dutchPublicHolidays } from "@/lib/holidays";
import { formatPlannedDate } from "@/lib/planning";
import { addDayOffRange } from "@/lib/absences";

// One-click starting points for an empty list - not seeded into the database, so nobody is stuck with roles they never asked for.
// The default roles per activity (src/lib/defaultRoles.ts) find their role by these names: "Consultant" or "Solution consultant", "Technical consultant", "Project manager", "Account manager".
const SUGGESTED_ROLES = ["Account manager", "Project manager", "Consultant", "Technical consultant", "Data migration specialist", "Developer"];

const field = "rounded border border-slate-300 bg-white px-2 py-1 text-sm focus:border-brand-indigo focus:outline-none";

async function send<T>(url: string, method: "POST" | "PATCH" | "PUT", body: unknown): Promise<T | null> {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) return null;
  return (await res.json()) as T;
}

export function TeamManager({ initial }: { initial: TeamState }) {
  const [roles, setRoles] = useState<TeamRoleRecord[]>(initial.roles);
  const [members, setMembers] = useState<TeamMemberRecord[]>(initial.members);
  const [showArchived, setShowArchived] = useState(false);
  const [newRole, setNewRole] = useState("");
  const [newMember, setNewMember] = useState("");
  const [newMemberRole, setNewMemberRole] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [daysOff, setDaysOff] = useState<TeamDayOff[]>(initial.daysOff ?? []);
  const [dayOffDraft, setDayOffDraft] = useState({ from: "", to: "", label: "" });
  const [openAbsence, setOpenAbsence] = useState<string | null>(null);
  const [draft, setDraft] = useState({ from: "", to: "", label: "" });

  const visibleRoles = roles.filter((r) => showArchived || !r.archived);
  const visibleMembers = members.filter((m) => showArchived || !m.archived);
  const activeRoles = roles.filter((r) => !r.archived);

  async function addRole(name: string) {
    const clean = name.trim();
    if (!clean) return;
    setError(null);
    const role = await send<TeamRoleRecord>("/api/team/roles", "POST", { name: clean });
    if (!role) {
      setError(`"${clean}" already exists.`);
      return;
    }
    setRoles((prev) => (prev.some((r) => r.id === role.id) ? prev.map((r) => (r.id === role.id ? role : r)) : [...prev, role]));
    setNewRole("");
  }

  async function patchRole(id: string, patch: Partial<Pick<TeamRoleRecord, "name" | "archived">>) {
    setError(null);
    const role = await send<TeamRoleRecord>(`/api/team/roles/${id}`, "PATCH", patch);
    if (!role) {
      setError("That role name is already taken.");
      return false;
    }
    setRoles((prev) => prev.map((r) => (r.id === id ? role : r)));
    return true;
  }

  async function saveDaysOff(next: TeamDayOff[]) {
    const res = await send<{ daysOff: TeamDayOff[] }>("/api/team/days-off", "PUT", { daysOff: next });
    if (res) setDaysOff(res.daysOff);
  }

  function addDayOff() {
    if (!dayOffDraft.from) return;
    const to = dayOffDraft.to && dayOffDraft.to >= dayOffDraft.from ? dayOffDraft.to : dayOffDraft.from;
    void saveDaysOff(addDayOffRange(daysOff, dayOffDraft.from, to, dayOffDraft.label.trim() || "Company day", () => crypto.randomUUID()));
    setDayOffDraft({ from: "", to: "", label: "" });
  }

  async function addMember() {
    const name = newMember.trim();
    if (!name) return;
    setError(null);
    const member = await send<TeamMemberRecord>("/api/team/members", "POST", { name, roleId: newMemberRole || null });
    if (!member) return;
    setMembers((prev) => [...prev, member].sort((a, b) => a.name.localeCompare(b.name)));
    setNewMember("");
  }

  async function patchMember(id: string, patch: Partial<Pick<TeamMemberRecord, "name" | "roleId" | "archived" | "absences">>) {
    const member = await send<TeamMemberRecord>(`/api/team/members/${id}`, "PATCH", patch);
    if (member) setMembers((prev) => prev.map((m) => (m.id === id ? member : m)));
  }

  function addAbsence(m: TeamMemberRecord) {
    if (!draft.from) return;
    const to = draft.to && draft.to >= draft.from ? draft.to : draft.from;
    const entry: Absence = { id: crypto.randomUUID(), from: draft.from, to, ...(draft.label.trim() ? { label: draft.label.trim() } : {}) };
    void patchMember(m.id, { absences: [...m.absences, entry] });
    setDraft({ from: "", to: "", label: "" });
  }

  const thisYear = new Date().getFullYear();
  const holidayYears = [thisYear, thisYear + 1];

  const missingSuggestions = SUGGESTED_ROLES.filter((s) => !roles.some((r) => r.name.toLowerCase() === s.toLowerCase()));

  return (
    <div className="mt-6 space-y-6">
      {error && <p className="rounded border border-brand-crimson/30 bg-brand-crimson/5 px-3 py-2 text-sm text-brand-crimson">{error}</p>}

      <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
        <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-bold text-brand-indigo">Roles</h2>
          <label className="flex items-center gap-1.5 text-xs text-slate-500">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            Show archived
          </label>
        </header>
        <ul className="divide-y divide-slate-100">
          {visibleRoles.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-2">
              <input
                key={r.name}
                defaultValue={r.name}
                disabled={r.archived}
                aria-label="Role name"
                onBlur={(e) => {
                  const next = e.target.value.trim();
                  if (!next) e.target.value = r.name;
                  else if (next !== r.name) void patchRole(r.id, { name: next }).then((ok) => { if (!ok) e.target.value = r.name; });
                }}
                className={`${field} min-w-0 flex-1 ${r.archived ? "text-slate-400 line-through" : ""}`}
              />
              <span className="text-xs text-slate-400">{members.filter((m) => m.roleId === r.id && !m.archived).length} people</span>
              <button
                onClick={() => patchRole(r.id, { archived: !r.archived })}
                title={r.archived ? "Restore" : "Archive"}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-brand-indigo"
              >
                {r.archived ? <RefreshCw {...iconProps} /> : <Trash2 {...iconProps} />}
              </button>
            </li>
          ))}
          {visibleRoles.length === 0 && <li className="px-4 py-3 text-sm text-slate-400">No roles yet.</li>}
        </ul>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-3">
          <input value={newRole} onChange={(e) => setNewRole(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addRole(newRole)} placeholder="New role, e.g. Technical consultant" className={`${field} min-w-[240px] flex-1`} />
          <button onClick={() => addRole(newRole)} className="btn btn-primary btn-sm">
            <Plus {...iconProps} /> Add role
          </button>
        </div>
        {missingSuggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 bg-slate-50/60 px-4 py-2 text-xs text-slate-500">
            Suggestions:
            {missingSuggestions.map((s) => (
              <button key={s} onClick={() => addRole(s)} className="rounded-full border border-slate-200 bg-white px-2 py-0.5 hover:border-brand-indigo hover:text-brand-indigo">
                + {s}
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-bold text-brand-indigo">People</h2>
        </header>
        <ul className="divide-y divide-slate-100">
          {visibleMembers.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 px-4 py-2">
              <input
                key={m.name}
                defaultValue={m.name}
                disabled={m.archived}
                aria-label="Person name"
                onBlur={(e) => {
                  const next = e.target.value.trim();
                  if (!next) e.target.value = m.name;
                  else if (next !== m.name) void patchMember(m.id, { name: next });
                }}
                className={`${field} min-w-[160px] flex-1 ${m.archived ? "text-slate-400 line-through" : ""}`}
              />
              <select
                value={m.roleId ?? ""}
                disabled={m.archived}
                aria-label="Usual role"
                onChange={(e) => patchMember(m.id, { roleId: e.target.value || null })}
                className={field}
              >
                <option value="">No usual role</option>
                {roles.filter((r) => !r.archived || r.id === m.roleId).map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
              <button
                onClick={() => patchMember(m.id, { archived: !m.archived })}
                title={m.archived ? "Restore" : "Archive"}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-brand-indigo"
              >
                {m.archived ? <RefreshCw {...iconProps} /> : <Trash2 {...iconProps} />}
              </button>
              {!m.archived && (
                <div className="w-full text-xs">
                  <button
                    onClick={() => setOpenAbsence(openAbsence === m.id ? null : m.id)}
                    data-testid="absence-toggle"
                    className="font-medium text-brand-indigo hover:underline"
                  >
                    Vacation / leave ({m.absences.length}) {openAbsence === m.id ? "▾" : "▸"}
                  </button>
                  {openAbsence === m.id && (
                    <div className="mt-1.5 space-y-1.5 rounded border border-slate-100 bg-slate-50/60 p-2">
                      {[...m.absences]
                        .sort((a, b) => a.from.localeCompare(b.from))
                        .map((a) => (
                          <div key={a.id} className="flex flex-wrap items-center gap-2" data-testid="absence-row">
                            <span className="tabular-nums text-slate-700">
                              {formatPlannedDate(a.from, "en")}
                              {a.to !== a.from ? ` – ${formatPlannedDate(a.to, "en")}` : ""}
                            </span>
                            {a.label && <span className="text-slate-500">{a.label}</span>}
                            <button
                              onClick={() => patchMember(m.id, { absences: m.absences.filter((x) => x.id !== a.id) })}
                              title="Remove"
                              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-brand-crimson"
                            >
                              <Trash2 {...iconProps} />
                            </button>
                          </div>
                        ))}
                      {m.absences.length === 0 && <p className="text-slate-400">No vacation entered.</p>}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value, to: draft.to && draft.to < e.target.value ? "" : draft.to })} aria-label="From" className={field} />
                        <span className="text-slate-400">to</span>
                        <input type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => setDraft({ ...draft, to: e.target.value })} aria-label="Until and including" className={field} />
                        <input value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} placeholder="Note (optional)" className={`${field} min-w-[140px]`} />
                        <button onClick={() => addAbsence(m)} disabled={!draft.from} className="btn btn-primary btn-sm disabled:opacity-50" data-testid="absence-add">
                          <Plus {...iconProps} /> Add
                        </button>
                      </div>
                      <p className="text-slate-400">Both days are included. Weekends and public holidays inside the period do not need to be excluded - they have no capacity anyway. Capacity only: hours and price never change.</p>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
          {visibleMembers.length === 0 && <li className="px-4 py-3 text-sm text-slate-400">No people yet.</li>}
        </ul>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-3">
          <input value={newMember} onChange={(e) => setNewMember(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addMember()} placeholder="Name" className={`${field} min-w-[200px] flex-1`} />
          <select value={newMemberRole} onChange={(e) => setNewMemberRole(e.target.value)} className={field} aria-label="Usual role for new person">
            <option value="">No usual role</option>
            {activeRoles.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
          <button onClick={addMember} className="btn btn-primary btn-sm">
            <Plus {...iconProps} /> Add person
          </button>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white shadow-sm" data-testid="company-days">
        <header className="border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-bold text-brand-indigo">Company days (whole team)</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Days off for everyone at once, such as a company day or a closure between the holidays. Like public holidays they have no capacity (occupancy view and 8-hour warnings skip them) and show with their name on both calendars. They can also be planned straight on a calendar with &quot;Plan vacation&quot; - Whole team. Capacity only: hours and price never change.
          </p>
        </header>
        <ul className="divide-y divide-slate-100 text-xs">
          {daysOff.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2 px-4 py-2" data-testid="company-day-row">
              <span className="tabular-nums text-slate-700">
                {formatPlannedDate(d.from, "en")}
                {d.to !== d.from ? ` – ${formatPlannedDate(d.to, "en")}` : ""}
              </span>
              <span className="font-medium text-slate-600">{d.label}</span>
              <button onClick={() => saveDaysOff(daysOff.filter((x) => x.id !== d.id))} title="Remove" className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-brand-crimson">
                <Trash2 {...iconProps} />
              </button>
            </li>
          ))}
          {daysOff.length === 0 && <li className="px-4 py-2 text-slate-400">No company days entered.</li>}
        </ul>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-4 py-3 text-xs">
          <input type="date" value={dayOffDraft.from} onChange={(e) => setDayOffDraft({ ...dayOffDraft, from: e.target.value, to: dayOffDraft.to && dayOffDraft.to < e.target.value ? "" : dayOffDraft.to })} aria-label="From" className={field} data-testid="company-day-from" />
          <span className="text-slate-400">to</span>
          <input type="date" value={dayOffDraft.to} min={dayOffDraft.from || undefined} onChange={(e) => setDayOffDraft({ ...dayOffDraft, to: e.target.value })} aria-label="Until and including" className={field} />
          <input value={dayOffDraft.label} onChange={(e) => setDayOffDraft({ ...dayOffDraft, label: e.target.value })} placeholder="Name, e.g. Company day" className={`${field} min-w-[180px]`} data-testid="company-day-label" />
          <button onClick={addDayOff} disabled={!dayOffDraft.from} className="btn btn-primary btn-sm disabled:opacity-50" data-testid="company-day-add">
            <Plus {...iconProps} /> Add
          </button>
        </div>
      </section>

      <section className="rounded-lg border border-slate-200 bg-white shadow-sm">
        <header className="border-b border-slate-100 px-4 py-3">
          <h2 className="text-sm font-bold text-brand-indigo">Public holidays (Netherlands)</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Worked out per year, not typed in. These days (and weekends) have no capacity: the occupancy view and the 8-hour warnings skip them, and a block of more than 8 hours moves on to the next working day. Bevrijdingsdag is included only in years divisible by 5; Goede Vrijdag is not an official public holiday and is left out.
          </p>
        </header>
        <div className="grid gap-x-6 gap-y-3 px-4 py-3 text-xs sm:grid-cols-2" data-testid="holiday-list">
          {holidayYears.map((y) => (
            <div key={y}>
              <div className="mb-1 font-semibold text-slate-600">{y}</div>
              <ul className="space-y-0.5 text-slate-600">
                {dutchPublicHolidays(y).map((h) => (
                  <li key={h.date} className="flex justify-between gap-3">
                    <span>{h.name.nl}</span>
                    <span className="tabular-nums text-slate-400">{formatPlannedDate(h.date, "en")}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
