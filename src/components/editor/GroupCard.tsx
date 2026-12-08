/** A titled white card wrapping a group of rows (Cover's workstream groups, Rates' tables). */
export function GroupCard({
  title,
  description,
  right,
  children,
}: {
  title: string;
  description?: string;
  /** Optional content pinned to the header's right side, e.g. this group's own total. */
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
        <div>
          <h3 className="text-sm font-bold text-brand-indigo">{title}</h3>
          {description && <p className="mt-0.5 text-xs text-slate-500">{description}</p>}
        </div>
        {right && <div className="flex-shrink-0">{right}</div>}
      </div>
      {children}
    </div>
  );
}
