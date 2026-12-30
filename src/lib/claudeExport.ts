// Builds the estimation-data block that goes under the Claude prompts (see
// ClaudePromptsPanel): everything Claude needs to write a SOW or proposal
// from THIS estimation, as markdown it can read without guessing. Numbers
// come straight from buildEstimationExport, so they reconcile with the
// editor, the Proposal Summary and the Excel/JSON exports - Claude is told to
// copy them, never recompute them.
//
// Session/Interview lines are folded the same way as the Proposal Summary
// (their linked Preparation/Wrap-up/Setup lines add into the parent's row,
// see groupLinkedLines): "one all-inclusive session", not its internals.

import { effectiveProjectManagers } from "./defaultRoles";
import { allOccurrences, chipDays, formatPlannedDate, formatMonthLabel, nextWorkday } from "./planning";
import { buildEstimationExport, type ExportLine, type ExportMeta } from "./export/model";
import { formatCurrency, formatHours, formatPercent } from "./format";
import { personName, roleName } from "./teamUtils";
import { computeCapacity } from "./capacity";
import type { EstimationState, StandardLineItem, TeamState } from "./types";

function lineItemsById(data: EstimationState): Map<string, StandardLineItem> {
  const map = new Map<string, StandardLineItem>();
  for (const ws of data.standardWorkstreams) for (const it of ws.items) map.set(it.id, it);
  return map;
}

interface FoldedLine {
  main: ExportLine;
  hours: number;
  price: number;
  descriptions: string[];
  hasFolded: boolean;
}

/** One entry per client-visible deliverable: a line with its linked prep/wrap-up/setup lines added into it. */
function foldLines(lines: ExportLine[], items: Map<string, StandardLineItem>): FoldedLine[] {
  const present = new Set(lines.map((l) => l.lineId));
  const folded = new Map<string, FoldedLine>();
  const order: string[] = [];
  const isChild = (l: ExportLine) => {
    const parent = items.get(l.lineId)?.linkedTo;
    return parent && present.has(parent) ? parent : null;
  };
  for (const l of lines) {
    if (isChild(l)) continue;
    folded.set(l.lineId, { main: l, hours: l.finalEffortHours, price: l.price, descriptions: l.description ? [l.description] : [], hasFolded: false });
    order.push(l.lineId);
  }
  for (const l of lines) {
    const parent = isChild(l);
    if (!parent) continue;
    const target = folded.get(parent);
    if (!target) continue;
    target.hours += l.finalEffortHours;
    target.price += l.price;
    target.hasFolded = true;
    if (l.description && !target.descriptions.includes(l.description)) target.descriptions.push(l.description);
  }
  return order.map((id) => folded.get(id)!);
}

/** The estimation as markdown for Claude. Always Dutch headings; names, topics and descriptions are in the estimation's own language. */
export function buildClaudeContext(meta: ExportMeta, data: EstimationState, team: TeamState, now = new Date()): string {
  const locale = data.locale;
  const model = buildEstimationExport(meta, data, now);
  const items = lineItemsById(data);
  const eur = (n: number) => formatCurrency(n, locale);
  const hrs = (n: number) => formatHours(n, locale);
  const out: string[] = [];

  // The project manager(s): PM is a percentage of the hours, not a line, so it's named on the estimation itself.
  const pmNames = effectiveProjectManagers(data, team)
    .map((a) => {
      const p = personName(team, a.personId);
      const r = roleName(team, a.roleId) ?? roleName(team, team.members.find((m) => m.id === a.personId)?.roleId);
      return [p ?? (a.personId ? "(verwijderd)" : null), r ? `(${r})` : null].filter(Boolean).join(" ");
    })
    .filter(Boolean);

  out.push("## Estimation-gegevens");
  out.push("");
  out.push(`- Klant: ${meta.clientName || "(nog niet ingevuld)"}`);
  out.push(`- Project: ${meta.projectName || "(nog niet ingevuld)"}`);
  out.push(`- Opgesteld door (Elixir): ${meta.ownerName || "(nog niet ingevuld)"}`);
  out.push(`- Status: ${meta.status === "FINAL" ? "definitief" : "concept"}`);
  out.push(`- Taal van de estimation: ${locale === "nl" ? "Nederlands" : "Engels"}`);
  out.push(`- Datum van deze export: ${now.toISOString().slice(0, 10)}`);
  out.push("");

  out.push("### Totaaloverzicht");
  out.push("");
  out.push(`- Uren (excl. projectmanagement): ${hrs(model.totals.hours)} - ${eur(model.totals.price)}`);
  out.push(`- Projectmanagement: ${hrs(model.totals.pmHours)} - ${eur(model.totals.pmPrice)} (${formatPercent(model.projectManagement.percent)} tegen ${eur(model.projectManagement.hourlyRate)} per uur)${pmNames.length > 0 ? ` - projectmanager: ${pmNames.join(", ")}` : ""}`);
  out.push(`- Totaal uren en inspanning: ${hrs(model.totals.totalHours)} - ${eur(model.totals.totalPrice)}`);
  if (model.subscriptions.length > 0) {
    out.push(`- Abonnementen/licenties (terugkerend, apart van de inspanning): ${eur(model.totals.subscriptionsPrice)}`);
  }
  out.push(`- **Totaal investering: ${eur(model.totals.grandTotalPrice)}**`);
  if (data.standardWorkstreams.some((ws) => ws.enabled && ws.items.some((i) => i.enabled && (i.rangeLow || i.rangeHigh)))) {
    out.push("- Let op: een of meer regels hebben een bandbreedte (laag/hoog) ingesteld; de bedragen hierboven zijn het uitgangspunt (budget), niet de bandbreedte.");
  }
  out.push("");
  out.push("Noot bij de uren: de uren per sessie/interview zijn all-inclusive: voorbereiding, de sessie zelf en de uitwerking/wrap-up zitten erin. Het aantal personen (Elixir) en het aantal keer (occurrences) dat een onderdeel plaatsvindt zijn al in de uren meegenomen.");
  out.push("");

  out.push("### Workstreams en onderdelen");
  out.push("");
  for (const ws of model.workstreams) {
    const phase = ws.phase ? ` - fase: ${ws.phase}` : "";
    const retainer = ws.billing === "retainer" && ws.retainerMonths ? ` - doorlopend, ${ws.retainerMonths} maanden` : "";
    out.push(`#### ${ws.name}${phase}${retainer}`);
    out.push("");
    out.push(`Subtotaal: ${hrs(ws.hours)} - ${eur(ws.price)}; projectmanagement ${hrs(ws.pmHours)} - ${eur(ws.pmPrice)}; totaal ${eur(ws.totalPrice)}.`);
    out.push("");
    const nonPm = ws.lines.filter((l) => l.activity !== "Project management");
    for (const f of foldLines(nonPm, items)) {
      const l = f.main;
      const bits = [
        l.occurrences && l.occurrences > 1 ? `${l.occurrences}x` : null,
        l.peopleCount && l.peopleCount > 1 ? `${l.peopleCount} personen` : null,
        l.complexity && l.complexity !== "Standard" ? `complexiteit ${l.complexity}` : null,
        hrs(f.hours),
        eur(f.price),
        f.hasFolded ? "incl. voorbereiding en wrap-up" : null,
      ].filter(Boolean);
      out.push(`- [${l.activity}] ${l.topic} - ${bits.join(" · ")}`);
      for (const d of f.descriptions) out.push(`  - ${d}`);
    }
    out.push("");
  }

  if (model.subscriptions.length > 0) {
    out.push("### Abonnementen");
    out.push("");
    for (const sub of model.subscriptions) out.push(`- ${sub.name}: ${sub.quantity} x ${eur(sub.unitPrice)} = ${eur(sub.price)}`);
    out.push("");
  }

  // Planning: only the client-visible occurrences (a linked prep/wrap-up never shows on its own).
  const occs = allOccurrences(data).filter((o) => !o.linkedTo);
  const scheduled = occs.filter((o) => o.date).sort((a, b) => (a.date! < b.date! ? -1 : a.date! > b.date! ? 1 : 0));
  const unscheduled = occs.length - scheduled.length;
  const hasPeople = occs.some((o) => o.assignees.some((a) => a.personId || a.roleId));
  if (scheduled.length > 0 || hasPeople || pmNames.length > 0) {
    out.push("### Planning en team");
    out.push("");
    const who = (o: (typeof occs)[number]) =>
      o.assignees
        .map((a) => {
          const p = personName(team, a.personId);
          const r = roleName(team, a.roleId);
          return [p, r ? `(${r})` : null].filter(Boolean).join(" ");
        })
        .filter(Boolean)
        .join(", ");
    for (const o of scheduled) {
      // The days the occurrence occupies: its range, or - for a block of more than 8 hours per person - the days of its parts.
      const days = chipDays(o).map((c) => c.day).sort();
      const start = days[0] ?? o.date!;
      const end = days[days.length - 1] ?? o.date!;
      // "t/m" only when the days are one working day after the other; once a part was moved away the separate days are named.
      const consecutive = days.length > 2 && days.every((d, i) => i === 0 || d === nextWorkday(days[i - 1]));
      const when =
        start === end
          ? formatPlannedDate(start, locale)
          : consecutive
            ? `${formatPlannedDate(start, locale)} t/m ${formatPlannedDate(end, locale)}`
            : // split block: name the separate days, which need not be consecutive once a part was moved
              days.map((d) => formatPlannedDate(d, locale)).join(" + ");
      const w = who(o);
      out.push(`- ${when}${o.tentative ? " (voorlopig, nog niet bevestigd)" : ""}: ${o.topic[locale] || o.topic.en} (${o.wsLabel[locale] || o.wsLabel.en})${w ? ` - ${w}` : ""}`);
    }
    // Month-only occurrences: the month (and year) is known, the day is not.
    const monthOnly = occs.filter((o) => !o.date && o.month).sort((a, b) => (a.month! < b.month! ? -1 : a.month! > b.month! ? 1 : 0));
    for (const o of monthOnly) {
      const w = who(o);
      out.push(`- ${formatMonthLabel(`${o.month}-01`, locale)} (exacte datum nog niet bepaald): ${o.topic[locale] || o.topic.en} (${o.wsLabel[locale] || o.wsLabel.en})${w ? ` - ${w}` : ""}`);
    }
    const withoutAnyDate = unscheduled - monthOnly.length;
    if (withoutAnyDate > 0) out.push(`- Nog niet ingepland: ${withoutAnyDate} onderdeel/onderdelen zonder datum of maand.`);
    out.push("");

    // Counted over every occurrence including linked prep/wrap-up, so the load per person is real; a person is counted once per occurrence.
    const perPerson = new Map<string, { name: string; roles: Set<string>; count: number }>();
    const rolesOnly = new Map<string, number>();
    const allOccs = allOccurrences(data);
    for (const o of allOccs) {
      for (const a of o.assignees) {
        const p = personName(team, a.personId);
        const r = roleName(team, a.roleId);
        if (p && a.personId) {
          const entry = perPerson.get(a.personId) ?? { name: p, roles: new Set<string>(), count: 0 };
          if (r) entry.roles.add(r);
          entry.count += 1;
          perPerson.set(a.personId, entry);
        } else if (r) {
          rolesOnly.set(r, (rolesOnly.get(r) ?? 0) + 1);
        }
      }
    }
    if (perPerson.size > 0 || rolesOnly.size > 0 || pmNames.length > 0) {
      out.push("Team (op basis van de toewijzing per onderdeel, inclusief voorbereiding en wrap-up):");
      if (pmNames.length > 0) out.push(`- Projectmanager voor het hele project: ${pmNames.join(", ")} (projectmanagement is een percentage over de uren en staat daarom niet per onderdeel)`);
      for (const e of perPerson.values()) out.push(`- ${e.name}${e.roles.size ? ` - ${[...e.roles].join(", ")}` : ""}: betrokken bij ${e.count} onderdeel/onderdelen`);
      for (const [r, n] of rolesOnly) out.push(`- Rol ${r} (nog zonder naam): ${n} onderdeel/onderdelen`);
      out.push("");
    } else {
      out.push("Er zijn nog geen rollen of personen toegewezen aan de onderdelen.");
      out.push("");
    }
  }

  // Bezetting: hours per role/person, from the same calculation as the Staffing tab.
  const capacity = computeCapacity(data, team);
  if (capacity.persons.some((r) => r.kind === "entry") || capacity.roles.some((r) => r.kind === "entry")) {
    out.push("### Bezetting (uren per rol en per persoon)");
    out.push("");
    const row = (name: string, r: (typeof capacity.roles)[number]) => {
      const months = capacity.months.filter((m) => r.byMonth[m]).map((m) => `${m}: ${hrs(r.byMonth[m])}`);
      const extra = [...months, r.unscheduledHours ? `zonder datum: ${hrs(r.unscheduledHours)}` : null].filter(Boolean).join("; ");
      return `- ${name}: ${hrs(r.hours)}${extra ? ` (${extra})` : ""}`;
    };
    for (const r of capacity.roles) {
      const name = r.kind === "unassigned" ? "Niet toegewezen" : r.kind === "incomplete" ? "Persoon zonder rol" : (roleName(team, r.id) ?? "(verwijderd)");
      out.push(row(`Rol ${name}`, r));
    }
    for (const r of capacity.persons) {
      if (r.kind === "unassigned") continue;
      const name = r.kind === "incomplete" ? "Rol zonder persoon" : (personName(team, r.id) ?? "(verwijderd)");
      out.push(row(name, r));
    }
    if (capacity.unassignedHours > 0) out.push(`- Nog niet toegewezen: ${hrs(capacity.unassignedHours)} van ${hrs(capacity.lineHours)} aan activiteiten.`);
    if (capacity.pmPercentHours > 0) {
      out.push(
        pmNames.length > 0
          ? `- Projectmanagement als percentage (${hrs(capacity.pmPercentHours)}) staat hier niet in; projectmanager: ${pmNames.join(", ")}.`
          : `- Projectmanagement als percentage (${hrs(capacity.pmPercentHours)}) is hierin niet aan personen toegerekend (nog geen projectmanager benoemd).`
      );
    }
    out.push("");
  }

  return out.join("\n").trimEnd() + "\n";
}
