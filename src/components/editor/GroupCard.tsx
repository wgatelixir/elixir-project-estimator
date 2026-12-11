"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, iconProps } from "@/components/ui/icons";

/** A titled white card wrapping a group of rows (Cover's workstream groups, Rates' tables). */
export function GroupCard({
  title,
  description,
  right,
  collapsible = false,
  defaultCollapsed = false,
  children,
}: {
  title: string;
  description?: string;
  /** Optional content pinned to the header's right side, e.g. this group's own total. */
  right?: React.ReactNode;
  /** When true, the header becomes a toggle that shows/hides `children` - off by default, so every existing caller keeps its current (always-open) behavior. */
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  children: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const open = !collapsible || !collapsed;

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <div
        onClick={collapsible ? () => setCollapsed((c) => !c) : undefined}
        className={`flex items-start justify-between gap-3 px-4 py-3 ${open ? "border-b border-slate-100" : ""} ${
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
