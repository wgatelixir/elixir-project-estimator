// Links between line items within a workstream: a Session Prep line (or a
// session's write-up line) points at the Session it belongs to (`linkedTo`).
// Switching the session on or off, or changing its complexity, takes its linked
// lines with it; a linked line can still be changed on its own afterwards, so
// the link is a convenience, never a lock.

import { STANDARD_WORKSTREAM_TEMPLATES } from "./templates";
import type { EstimationState, LineActivityType, StandardLineItem, StandardWorkstream } from "./types";

const TEMPLATES_BY_KEY = new Map(STANDARD_WORKSTREAM_TEMPLATES.map((ws) => [ws.key, ws]));

/** "Session" and "Interview" are mechanically the same thing - a bookable line other lines can link to. */
export function isSessionLikeParent(activity: LineActivityType): boolean {
  return activity === "Session" || activity === "Interview";
}

export interface LineGroup {
  main: StandardLineItem;
  childItems: StandardLineItem[];
}

/**
 * Groups a list of line items (e.g. a workstream's own `items`, or just its
 * enabled ones) into a "main" line - a Session/Interview, a standalone Setup,
 * or any other unlinked line - and whatever's linked to it (its own
 * Preparation/Wrap-up/Setup). The same grouping the editor's WorkstreamPanel
 * tabs use, factored out here so any other view (e.g. the client-facing
 * Proposal Summary) reads a session/interview as one deliverable rather than
 * reimplementing this. A child whose own `linkedTo` target isn't in the
 * list passed in (e.g. the caller only passed enabled items and the parent
 * is disabled) falls back to being its own standalone group.
 */
export function groupLinkedLines(items: StandardLineItem[]): LineGroup[] {
  const mainIds = new Set(items.map((it) => it.id));
  const childrenByMain = new Map<string, StandardLineItem[]>();
  for (const it of items) {
    if (it.linkedTo && mainIds.has(it.linkedTo)) {
      childrenByMain.set(it.linkedTo, [...(childrenByMain.get(it.linkedTo) ?? []), it]);
    }
  }
  return items
    .filter((it) => !(it.linkedTo && mainIds.has(it.linkedTo)))
    .map((main) => ({ main, childItems: childrenByMain.get(main.id) ?? [] }));
}

const TEMPLATE_LINKS = new Map(
  STANDARD_WORKSTREAM_TEMPLATES.flatMap((ws) =>
    ws.items.filter((item) => item.linkedTo).map((item) => [item.id, item.linkedTo as string] as const)
  )
);

/**
 * Estimations saved before links existed have no `linkedTo` at all. Give their
 * template lines the template's link, as long as the linked session is still in
 * the workstream. An explicit `null` (the user unlinked it) is left alone.
 */
export function backfillTemplateLinks(state: EstimationState): EstimationState {
  return {
    ...state,
    standardWorkstreams: state.standardWorkstreams.map((ws) => {
      const ids = new Set(ws.items.map((item) => item.id));
      return {
        ...ws,
        items: ws.items.map((item) => {
          if (item.linkedTo !== undefined) return item;
          const link = TEMPLATE_LINKS.get(item.id);
          return link && ids.has(link) ? { ...item, linkedTo: link } : item;
        }),
      };
    }),
  };
}

/** Switches a line on/off; for a Session (or Interview), its linked lines follow. */
export function setLineEnabled(ws: StandardWorkstream, id: string, enabled: boolean): StandardWorkstream {
  const isSession = ws.items.some((item) => item.id === id && isSessionLikeParent(item.activity));
  return {
    ...ws,
    items: ws.items.map((item) =>
      item.id === id || (isSession && item.linkedTo === id) ? { ...item, enabled } : item
    ),
  };
}

/**
 * Sets a line's occurrences; for a Session, its linked lines follow - a session
 * that runs N times needs its prep and wrap-up done N times too, not a separate
 * count that has to be kept in sync by hand. A linked line can still be changed
 * on its own afterwards, same as every other link.
 */
export function setLineOccurrences(ws: StandardWorkstream, id: string, occurrences: number): StandardWorkstream {
  const isSession = ws.items.some((item) => item.id === id && isSessionLikeParent(item.activity));
  return {
    ...ws,
    items: ws.items.map((item) =>
      item.id === id || (isSession && item.linkedTo === id) ? { ...item, occurrences } : item
    ),
  };
}

/**
 * Sets a line's complexity; for a Session, its linked lines follow - as long as
 * their own complexity table has that level (session and setup tables share the
 * same Low/Standard/Medium/High levels in every template workstream).
 */
export function setLineComplexity(ws: StandardWorkstream, id: string, complexity: string): StandardWorkstream {
  const isSession = ws.items.some((item) => item.id === id && isSessionLikeParent(item.activity));
  return {
    ...ws,
    items: ws.items.map((item) => {
      if (item.id === id) return { ...item, complexity };
      if (!isSession || item.linkedTo !== id) return item;
      const table = item.complexityTable === "session" ? ws.sessionComplexity : ws.setupComplexity;
      return complexity in table ? { ...item, complexity } : item;
    }),
  };
}

/**
 * Sets a line's low/high range bound; for a Session, its linked lines follow -
 * same propagation as setLineComplexity, and for the same reason: a Session
 * Prep/write-up answers the same "what if this ran light vs. heavy" question
 * as its Session, not a separate one. Clearing a bound (value null) clears it
 * on the linked lines too.
 */
export function setLineRange(
  ws: StandardWorkstream,
  id: string,
  bound: "rangeLow" | "rangeHigh",
  value: string | null
): StandardWorkstream {
  const isSession = ws.items.some((item) => item.id === id && isSessionLikeParent(item.activity));
  return {
    ...ws,
    items: ws.items.map((item) => {
      if (item.id === id) return { ...item, [bound]: value };
      if (!isSession || item.linkedTo !== id) return item;
      if (value === null) return { ...item, [bound]: null };
      const table = item.complexityTable === "session" ? ws.sessionComplexity : ws.setupComplexity;
      return value in table ? { ...item, [bound]: value } : item;
    }),
  };
}

/** Removes a line; lines that were linked to it stay, but unlinked. */
export function removeLine(ws: StandardWorkstream, id: string): StandardWorkstream {
  return {
    ...ws,
    items: ws.items
      .filter((item) => item.id !== id)
      .map((item) => (item.linkedTo === id ? { ...item, linkedTo: null } : item)),
  };
}

/**
 * This workstream's own template lines that aren't currently in it - removed
 * at some point (see removeLine above), in the template's own order. Empty
 * for a custom workstream (no template to compare against) or one that
 * matches its template exactly.
 */
export function missingTemplateLines(ws: StandardWorkstream): StandardLineItem[] {
  const template = TEMPLATES_BY_KEY.get(ws.key);
  if (!template) return [];
  const presentIds = new Set(ws.items.map((item) => item.id));
  return template.items.filter((item) => !presentIds.has(item.id));
}

/**
 * Restores a removed template line with its original id, topic, comment,
 * hours and complexity - back at the position it would sit in if it had
 * never left (relative to whichever of its template neighbors are still
 * present). Also re-links any present-but-unlinked line whose template
 * link pointed at the restored line (the write-up/prep that was left
 * behind, unlinked, when its session was removed - see removeLine) - so
 * restoring the session reconnects it, not just adds it back standalone.
 * A no-op if the line isn't actually missing, or this workstream has no
 * matching template.
 */
export function restoreTemplateLine(ws: StandardWorkstream, lineId: string): StandardWorkstream {
  const template = TEMPLATES_BY_KEY.get(ws.key);
  if (!template) return ws;
  const canonical = template.items.find((item) => item.id === lineId);
  if (!canonical || ws.items.some((item) => item.id === lineId)) return ws;

  const templateOrder = template.items.map((item) => item.id);
  const restoredIndex = templateOrder.indexOf(lineId);
  let insertAt = ws.items.length;
  for (let i = 0; i < ws.items.length; i++) {
    const itemTemplateIndex = templateOrder.indexOf(ws.items[i].id);
    if (itemTemplateIndex >= 0 && itemTemplateIndex > restoredIndex) {
      insertAt = i;
      break;
    }
  }

  const items = [...ws.items];
  items.splice(insertAt, 0, { ...canonical });

  const relinked = items.map((item) => {
    if (item.id === lineId || item.linkedTo) return item;
    const templateItem = template.items.find((t) => t.id === item.id);
    return templateItem?.linkedTo === lineId ? { ...item, linkedTo: lineId } : item;
  });

  return { ...ws, items: relinked };
}
