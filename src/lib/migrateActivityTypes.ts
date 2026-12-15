// Estimations saved before the activity-type simplification (2026-12) carry
// the old, booking-specific prep/wrap-up literals: "Session Prep" and
// "Interview Setup" (both prep/write-up work, just worded differently for
// a Session vs. an Interview booking), and "Recap" and "Interview Recap"
// (both the mirroring wrap-up work). These are rewritten here to the new
// generic "Preparation" and "Wrap-up" literals, which apply regardless of
// whether the line is linked to a Session or an Interview.
//
// Safe to run unconditionally on every load - a no-op on already-migrated
// data. Kept as its own file (rather than inline in EstimationEditor) to
// match migrateLegacyLocaleFields/backfillTemplateLinks.

import type { EstimationState, LineActivityType, StandardLineItem, StandardWorkstream } from "./types";

const ACTIVITY_REWRITES: Partial<Record<string, LineActivityType>> = {
  "Session Prep": "Preparation",
  "Interview Setup": "Preparation",
  Recap: "Wrap-up",
  "Interview Recap": "Wrap-up",
};

function migrateItem(item: StandardLineItem): StandardLineItem {
  const rewritten = ACTIVITY_REWRITES[item.activity];
  return rewritten ? { ...item, activity: rewritten } : item;
}

function migrateWorkstream(ws: StandardWorkstream): StandardWorkstream {
  return { ...ws, items: ws.items.map(migrateItem) };
}

export function migrateActivityTypes(state: EstimationState): EstimationState {
  return {
    ...state,
    standardWorkstreams: state.standardWorkstreams.map(migrateWorkstream),
  };
}
