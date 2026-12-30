// Checks the automatic planner (src/lib/autoPlan.ts) against its own promises, on many random estimations:
// nobody overbooked or planned on a day off, order respected, client limit kept, firm dates untouched, hours and
// price unchanged. The rules are re-checked here from the resulting dates, not with the planner's own bookkeeping.
// Run: npx tsx scripts/verify-auto-plan.ts [number of runs]

import { confirmProposal, countTentative, discardProposal, proposePlanning } from "../src/lib/autoPlan";
import { dayCapacity } from "../src/lib/availability";
import { computeEstimationTotals } from "../src/lib/calculations";
import { applyDefaultRoles } from "../src/lib/defaultRoles";
import type { OtherOccurrence } from "../src/lib/otherPlanning";
import { addDaysISO, allOccurrences, mondayOnOrBeforeISO, setOccurrenceDate, setOccurrenceMonth, shiftOccurrence, type PlannedOccurrence } from "../src/lib/planning";
import { createDefaultEstimationState } from "../src/lib/templates";
import type { EstimationState, ProjectPhase, TeamState } from "../src/lib/types";
import { estimationStateSchema } from "../src/lib/validation";

let seed = 1;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const pick = <T>(list: T[]) => list[Math.floor(rnd() * list.length)];
const START = "2027-01-04";

const team: TeamState = {
  roles: [
    { id: "rc", name: "Consultant", sortOrder: 0, archived: false },
    { id: "rt", name: "Technical Consultant", sortOrder: 1, archived: false },
    { id: "rp", name: "Project Manager", sortOrder: 2, archived: false },
  ],
  members: [
    { id: "anna", name: "Anna", roleId: "rc", archived: false, absences: [{ id: "a", from: "2027-01-18", to: "2027-01-29" }] },
    { id: "bob", name: "Bob", roleId: "rt", archived: false, absences: [{ id: "b", from: "2027-02-22", to: "2027-02-26" }] },
    { id: "cem", name: "Cem", roleId: "rp", archived: false, absences: [] },
  ],
  daysOff: [{ id: "d", from: "2027-01-08", to: "2027-01-08", label: "Kick-off" }],
};

let checks = 0;
const problems = new Map<string, number>();
function check(ok: boolean, what: string) {
  checks += 1;
  if (!ok) problems.set(what, (problems.get(what) ?? 0) + 1);
}

function randomEstimation(): EstimationState {
  let data = createDefaultEstimationState();
  data.planningEnabled = true;
  data.standardWorkstreams = data.standardWorkstreams.map((ws) => ({
    ...ws,
    enabled: rnd() < 0.4,
    phase: pick([undefined, 1, 2, 3, null]) as ProjectPhase | null | undefined,
    items: ws.items.map((it) => ({ ...it, enabled: rnd() < 0.85, occurrences: !it.linkedTo && rnd() < 0.05 ? 3 : it.occurrences })),
  }));
  if (!data.standardWorkstreams.some((w) => w.enabled)) data.standardWorkstreams[3].enabled = true;
  data.roleCast = { rc: rnd() < 0.8 ? "anna" : null, rt: rnd() < 0.8 ? "bob" : null, rp: "cem" };
  data = applyDefaultRoles(data, team);
  // Some firm dates and some months picked by hand.
  data.standardWorkstreams = data.standardWorkstreams.map((ws) => {
    let next = ws;
    for (const it of ws.items) {
      if (rnd() < 0.04) next = setOccurrenceDate(next, it.id, 0, addDaysISO(START, 7 * Math.floor(rnd() * 12) + Math.floor(rnd() * 5)));
      else if (rnd() < 0.04) next = setOccurrenceMonth(next, it.id, 0, pick(["2027-02", "2027-03"]));
    }
    return next;
  });
  return data;
}

const others: OtherOccurrence[] = Array.from({ length: 60 }, (_, i) => {
  const day = addDaysISO(START, i * 2);
  return {
    estimationId: "x", clientName: "Other", projectName: null, opportunityPhase: "CLOSED_WON" as const, closedWon: true, wsKey: "w", wsLabel: { en: "", nl: "" },
    itemId: `i${i}`, occurrenceIndex: 0, topic: { en: "", nl: "" }, activity: "Session" as const, date: day, endDate: null, month: day.slice(0, 7), tentative: false,
    assignees: [{ roleId: null, personId: i % 2 ? "anna" : "bob" }], peopleCount: 1, slotHours: 5, parts: [], dayHours: [{ day, hours: 5 }],
  };
});

const id = (o: PlannedOccurrence) => `${o.wsKey}|${o.itemId}|${o.occurrenceIndex}`;
const isClient = (o: PlannedOccurrence) => o.activity === "Session" || o.activity === "Interview";

const runs = Number(process.argv[2] ?? 150);
let planned = 0;
let slowest = 0;
for (let run = 0; run < runs; run++) {
  const before = randomEstimation();
  const options = { startDate: START, sessionsPerWeek: 1 + Math.floor(rnd() * 5), hoursPerDay: pick([3, 4, 6, 8]) };
  const t0 = performance.now();
  const result = proposePlanning(before, others, team, options);
  slowest = Math.max(slowest, performance.now() - t0);
  planned += result.placed;
  const firm = new Map(allOccurrences(before).map((o) => [id(o), o]));
  const after = allOccurrences(result.data);
  const lastDay = (o: PlannedOccurrence) => o.dayHours.map((d) => d.day).sort().at(-1)!;

  check(estimationStateSchema.safeParse(result.data).success, "saved shape is valid");
  check(computeEstimationTotals(before).grandTotalPrice === computeEstimationTotals(result.data).grandTotalPrice, "price unchanged");
  check(after.filter((o) => o.tentative).length === result.placed && countTentative(result.data) === result.placed, "every placed date is tentative");

  const load = new Map<string, { own: number; other: number; tentative: boolean; largest: number }>();
  const weeks = new Map<string, Set<string>>();
  const sessionsOnDay = new Map<string, PlannedOccurrence[]>();
  for (const o of others) for (const d of o.dayHours) load.set(`${o.assignees[0].personId}|${d.day}`, { own: 0, other: (load.get(`${o.assignees[0].personId}|${d.day}`)?.other ?? 0) + d.hours, tentative: false, largest: 0 });
  for (const o of after) {
    const was = firm.get(id(o))!;
    if (was.date) check(o.date === was.date && o.endDate === was.endDate && !o.tentative, "firm dates untouched");
    if (o.tentative) {
      check(o.date! >= START, "not before the start date");
      check(Math.abs(o.dayHours.reduce((s, d) => s + d.hours, 0) - o.slotHours) < 0.11, "all hours on the calendar");
      if (was.month) check(o.date!.slice(0, 7) >= was.month, "not before the chosen month");
    }
    for (const d of o.dayHours) {
      for (const p of new Set(o.assignees.map((a) => a.personId).filter((x): x is string => !!x))) {
        const e = load.get(`${p}|${d.day}`) ?? { own: 0, other: 0, tentative: false, largest: 0 };
        load.set(`${p}|${d.day}`, { ...e, own: e.own + d.hours, tentative: e.tentative || o.tentative, largest: Math.max(e.largest, d.hours) });
      }
      if (isClient(o)) {
        const week = mondayOnOrBeforeISO(d.day);
        weeks.set(week, (weeks.get(week) ?? new Set()).add(d.day));
        sessionsOnDay.set(d.day, [...(sessionsOnDay.get(d.day) ?? []), o]);
      }
    }
  }
  for (const [key, e] of load) {
    if (!e.tentative) continue;
    const [person, day] = key.split("|");
    check(e.own + e.other <= dayCapacity(day, person, team) + 0.01, "nobody overbooked or planned on a day off");
    check(e.own <= Math.max(options.hoursPerDay, e.largest) + 0.01, "hours per day on this project");
  }
  for (const [, list] of sessionsOnDay) if (list.some((o) => o.tentative)) check(list.length === 1, "one client session a day");
  for (const [week, days] of weeks) {
    const firmDays = new Set(after.filter((o) => isClient(o) && !o.tentative).flatMap((o) => o.dayHours.map((d) => d.day)).filter((d) => mondayOnOrBeforeISO(d) === week));
    check(days.size <= Math.max(options.sessionsPerWeek, firmDays.size), "client sessions per week");
  }

  const phaseOf = (o: PlannedOccurrence) => {
    const ws = before.standardWorkstreams.find((w) => w.key === o.wsKey)!;
    return ws.phase === undefined ? 1 : ws.phase;
  };
  const dated = after.filter((o) => o.tentative);
  for (const o of dated) {
    if (o.linkedTo) {
      const parent = after.find((p) => p.itemId === o.linkedTo && p.occurrenceIndex === o.parentOccurrenceIndex && p.date);
      if (parent?.tentative) check(o.activity === "Preparation" ? lastDay(o) < parent.date! : o.date! >= lastDay(parent), "preparation before, write-up after the session");
    }
    // The preparation and write-up of a session with a firm date follow that session, whatever its phase.
    if (o.linkedTo && after.some((p) => p.itemId === o.linkedTo && p.occurrenceIndex === o.parentOccurrenceIndex && p.date && !p.tentative)) continue;
    for (const p of dated) {
      const a = phaseOf(p);
      const b = phaseOf(o);
      if (a !== null && b !== null && a < b) check(lastDay(p) < o.date!, "phases in order");
      if (a === b && p.wsKey.endsWith("assessment") && !o.wsKey.endsWith("assessment")) check(lastDay(p) < o.date!, "assessments first");
    }
  }
  const undone = discardProposal(result.data);
  check(JSON.stringify(allOccurrences(undone)) === JSON.stringify(allOccurrences(before)), "discarding restores the planning");
  check(JSON.stringify(proposePlanning(result.data, others, team, options).data) === JSON.stringify(proposePlanning(undone, others, team, options).data), "a second proposal replaces the first");
  const confirmed = confirmProposal(result.data);
  check(countTentative(confirmed) === 0 && allOccurrences(confirmed).every((o, i) => o.date === after[i].date), "confirming keeps the dates");
  check(discardProposal(confirmed) !== null && JSON.stringify(allOccurrences(discardProposal(confirmed))) === JSON.stringify(allOccurrences(confirmed)), "confirmed dates survive discarding");
  const one = dated[0];
  if (one) {
    const ws = result.data.standardWorkstreams.find((w) => w.key === one.wsKey)!;
    const moved = shiftOccurrence(ws, one.itemId, one.occurrenceIndex, 7);
    check(moved.items.find((i) => i.id === one.itemId)!.occurrenceTentative![one.occurrenceIndex] === null, "moving by hand makes it firm");
  }
}

console.log(`${runs} estimations, ${planned} activities planned, ${checks} checks, slowest ${Math.round(slowest)} ms`);
for (const [what, n] of problems) console.log(`FAIL (${n}x): ${what}`);
if (problems.size > 0) process.exit(1);
console.log("All rules hold.");
