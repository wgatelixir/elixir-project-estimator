// The first version of the Team feature stored ONE role and ONE person per
// line (assignedRoleId/assignedPersonId) and per occurrence
// (occurrenceRoleIds/occurrencePersonIds). A line can need several Elixir
// people (peopleCount), so it now stores a list: `assignees` and
// `occurrenceAssignees`. This rewrites the old fields into the new ones and
// drops them. A no-op on already-migrated data, safe to run on every load.

import type { Assignee, EstimationState, StandardLineItem } from "./types";

function one(roleId: string | null | undefined, personId: string | null | undefined): Assignee[] {
  return roleId || personId ? [{ roleId: roleId ?? null, personId: personId ?? null }] : [];
}

function migrateItem(item: StandardLineItem): StandardLineItem {
  const hasLegacy =
    item.assignedRoleId !== undefined ||
    item.assignedPersonId !== undefined ||
    item.occurrenceRoleIds !== undefined ||
    item.occurrencePersonIds !== undefined;
  if (!hasLegacy) return item;
  const { assignedRoleId, assignedPersonId, occurrenceRoleIds, occurrencePersonIds, ...rest } = item;
  const next: StandardLineItem = { ...rest };
  if (!next.assignees) {
    const list = one(assignedRoleId, assignedPersonId);
    if (list.length > 0) next.assignees = list;
  }
  if (!next.occurrenceAssignees) {
    const length = Math.max(occurrenceRoleIds?.length ?? 0, occurrencePersonIds?.length ?? 0);
    if (length > 0) {
      const overrides = Array.from({ length }, (_, i) => {
        const r = occurrenceRoleIds?.[i] ?? null;
        const p = occurrencePersonIds?.[i] ?? null;
        return r || p ? one(r, p) : null;
      });
      if (overrides.some((o) => o !== null)) next.occurrenceAssignees = overrides;
    }
  }
  return next;
}

export function migrateAssignees(state: EstimationState): EstimationState {
  return {
    ...state,
    standardWorkstreams: state.standardWorkstreams.map((ws) => ({ ...ws, items: ws.items.map(migrateItem) })),
  };
}
