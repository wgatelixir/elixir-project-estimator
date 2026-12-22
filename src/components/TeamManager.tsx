"use client";

import { useState } from "react";
import { Plus, Trash2, RefreshCw, iconProps } from "@/components/ui/icons";
import type { TeamMemberRecord, TeamRoleRecord, TeamState } from "@/lib/types";

// One-click starting points for an empty list - not seeded into the database, so nobody is stuck with roles they never asked for.
// The default roles per activity (src/lib/defaultRoles.ts) find their role by these names: "Consultant" or "Solution consultant", "Technical consultant", "Project manager", "Account manager".
const SUGGESTED_ROLES = ["Account manager", "Project manager", "Consultant", "Technical consultant", "Data migration specialist", "Developer"];

const field = "rounded border border-slate-300 bg-white px-2 py-1 text-sm focus:border-brand-indigo focus:outline-none";

async function send<T>(url: string, method: "POST" | "PATCH", body: unknown): Promise<T | null> {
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

  async function addMember() {
    const name = newMember.trim();
    if (!name) return;
    setError(null);
    const member = await send<TeamMemberRecord>("/api/team/members", "POST", { name, roleId: newMemberRole || null });
    if (!member) return;
    setMembers((prev) => [...prev, member].sort((a, b) => a.name.localeCompare(b.name)));
    setNewMember("");
  }

  async function patchMember(id: string, patch: Partial<Pick<TeamMemberRecord, "name" | "roleId" | "archived">>) {
    const member = await send<TeamMemberRecord>(`/api/team/members/${id}`, "PATCH", patch);
    if (member) setMembers((prev) => prev.map((m) => (m.id === id ? member : m)));
  }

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
    </div>
  );
}
