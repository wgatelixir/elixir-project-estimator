"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, iconProps } from "@/components/ui/icons";

const STORAGE_PREFIX = "groupCard:collapsed:";

/**
 * This card's last collapsed/expanded state, if it was ever toggled on this
 * browser - null when there's nothing stored yet (private browsing, a fresh
 * browser, or no `id` given). Exported so another collapsible block that
 * isn't itself a GroupCard (e.g. SummarySidebar's own header) can remember
 * its state the same way, under the same key scheme.
 */
export function readStoredCollapsed(id: string): boolean | null {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + id);
    return raw === null ? null : raw === "1";
  } catch {
    return null;
  }
}

export function writeStoredCollapsed(id: string, collapsed: boolean) {
  try {
    localStorage.setItem(STORAGE_PREFIX + id, collapsed ? "1" : "0");
  } catch {
    // Private browsing or storage disabled - the toggle still works for this page view, it just won't be remembered.
  }
}

/** One block kind's own accent - a thin top bar plus a soft tint behind its own header, so a page of several stacked blocks reads apart at a glance instead of as one long white column. */
const GROUP_CARD_TONES = {
  /** Default - the brand primary, for ordinary sections. */
  indigo: { bar: "bg-brand-indigo", header: "bg-brand-indigo/[0.035]" },
  /** The brand secondary - reserve for something that deserves to stand out (e.g. a risk/attention area). */
  crimson: { bar: "bg-brand-crimson", header: "bg-brand-crimson/[0.035]" },
  /** HubSpot hub implementations - warm, distinct from Foundation's indigo. */
  amber: { bar: "bg-amber-400", header: "bg-amber-50/70" },
  /** Integrations/sync. */
  teal: { bar: "bg-teal-500", header: "bg-teal-50/70" },
  /** Client-specific/custom work - matches WorkstreamPanel's own violet strip for custom workstreams. */
  violet: { bar: "bg-violet-400", header: "bg-violet-50/70" },
  /** Planning. */
  rose: { bar: "bg-rose-400", header: "bg-rose-50/70" },
  /** No accent at all - plain white header, no top bar. For a block that shouldn't compete for attention. */
  neutral: { bar: "bg-slate-200", header: "" },
} as const;

export type GroupCardTone = keyof typeof GROUP_CARD_TONES;

/** A titled white card wrapping a group of rows (Cover's workstream groups, Rates' tables). */
export function GroupCard({
  title,
  description,
  right,
  collapsible = false,
  defaultCollapsed = false,
  id,
  tone = "indigo",
  children,
}: {
  title: string;
  description?: string;
  /** Optional content pinned to the header's right side, e.g. this group's own total. */
  right?: React.ReactNode;
  /** When true, the header becomes a toggle that shows/hides `children` - off by default, so every existing caller keeps its current (always-open) behavior. */
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  /**
   * A stable, untranslated key (e.g. "planning.gantt") that remembers this
   * card's own collapsed/expanded state in this browser's localStorage, so
   * reopening the page keeps the last state instead of resetting to
   * `defaultCollapsed` every time. Only meaningful alongside `collapsible`;
   * omit it to keep the old reset-on-reload behavior (e.g. for a card
   * rendered many times over with no single stable identity, like one per
   * list item).
   */
  id?: string;
  /** This block's own accent color (see GROUP_CARD_TONES) - lets a page of several stacked cards read apart, not just by title. Defaults to the brand primary. */
  tone?: GroupCardTone;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  // Reads localStorage only after mount (never during SSR/the first client
  // render), so the server-rendered markup always matches `defaultCollapsed`
  // and React never warns about a hydration mismatch - this browser's own
  // last state, if any, applies a moment later instead.
  useEffect(() => {
    if (!collapsible || !id) return;
    const stored = readStoredCollapsed(id);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- deliberately deferred past the first render so SSR/hydration output always matches `defaultCollapsed`; this browser's own last state, if different, applies right after mount.
    if (stored !== null) setCollapsed(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function toggle() {
    setCollapsed((c) => {
      const next = !c;
      if (id) writeStoredCollapsed(id, next);
      return next;
    });
  }

  const open = !collapsible || !collapsed;
  const toneStyle = GROUP_CARD_TONES[tone];

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className={`h-1 ${toneStyle.bar}`} />
      <div
        onClick={collapsible ? toggle : undefined}
        className={`flex items-start justify-between gap-3 px-4 py-3 ${toneStyle.header} ${open ? "border-b border-slate-100" : ""} ${
          collapsible ? "cursor-pointer select-none" : ""
        }`}
      >
        <div className="flex items-start gap-2">
          {collapsible && (
            <span className="mt-0.5 flex-shrink-0 text-slate-400">
              {open ? <ChevronDown {...iconProps} size={16} /> : <ChevronRight {...iconProps} size={16} />}
            </span>
          )}
          <div>
            <h3 className="text-sm font-bold text-brand-indigo">{title}</h3>
            {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
          </div>
        </div>
        {right && (
          <div className="flex-shrink-0" onClick={(e) => e.stopPropagation()}>
            {right}
          </div>
        )}
      </div>
      {open && children}
    </div>
  );
}
