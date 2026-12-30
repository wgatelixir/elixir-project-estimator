// Automatic planning: proposes a date for every activity that has none yet, and writes it on the calendar as
// TENTATIVE (occurrenceTentative on StandardLineItem) for someone to check, move or confirm.
//
// Planning aid only: hours, price and people never change, and a date somebody set or confirmed is never moved.
//
// The method is a priority-rule schedule: activities are placed one by one, each on the earliest days that fit,
// and when several can start the one with the longest chain of work behind it goes first. That gives a short,
// feasible schedule - not a mathematically proven shortest one.
//
// What it respects:
//  - Order: phase 1 before 2 before 3; assessments before the implementations; inside a workstream the steps of
//    STAGES below; sessions one after the other; preparation before its session, write-up on or after it.
//  - People: at most 8 hours a day over ALL proposals, and at most `hoursPerDay` on this project; no weekends,
//    public holidays, company days or the person's own vacation. An activity with two people needs both free.
//  - Client: at most `sessionsPerWeek` session days a week, never two on one day.
//
// What it cannot know: the client's own availability, part-time schedules, and Google/Outlook calendars.

import { companyDayOn, dayCapacity } from "./availability";
import { lineItemOccurrences, resolveLinePhase, resolvePhase, workstreamMonths } from "./calculations";
import { isWorkingDay } from "./holidays";
import type { OtherOccurrence } from "./otherPlanning";
import {
  HOURS_PER_DAY,
  addDaysISO,
  isOccurrenceTentative,
  mondayOnOrBeforeISO,
  nextWorkday,
  occurrenceAssignees,
  occurrenceDate,
  occurrenceDayHours,
  occurrenceFootprint,
  occurrenceParentLink,
  occurrencePlannedMonth,
  occurrenceSlotHours,
  occurrenceTopic,
  type OccurrenceRef,
} from "./planning";
import { createDefaultEstimationState } from "./templates";
import type { EstimationState, LocalizedString, StandardLineItem, StandardWorkstream, TeamState } from "./types";

export interface AutoPlanOptions {
  /** First day anything may be planned ("YYYY-MM-DD"). */
  startDate: string;
  /** Most session/interview days with the client per week (1-5). */
  sessionsPerWeek: number;
  /** Most hours one person spends on this project per day (1-8). A session longer than this may still fill its own day. */
  hoursPerDay: number;
}

export interface AutoPlanIssue {
  ref: OccurrenceRef;
  wsLabel: LocalizedString;
  topic: LocalizedString;
}

export interface AutoPlanResult {
  data: EstimationState;
  /** Number of occurrences that got a proposed date, and the first and last day they occupy. */
  placed: number;
  start: string | null;
  end: string | null;
  /** Proposed without a named person: planned as if one person per role is available, but nobody's calendar was checked. */
  withoutPerson: number;
  /** Risk buffers: contingency hours, not an activity with a date. */
  riskBufferHours: number;
  /** Lines left out because their hours are spread over the project: monthly retainers and project management. */
  spreadLines: number;
  /** No room found within a year. */
  unplaced: AutoPlanIssue[];
  /** Firm dates that come too early: something that should be finished before them is planned on or after that day. */
  tooEarly: AutoPlanIssue[];
  /** Occurrences that had been given a month, but only fit after it. */
  afterMonth: AutoPlanIssue[];
}

/**
 * The step of each unlinked template line, by the number in its id. A step starts when the steps before it (with
 * their write-ups) are done; build work inside one step runs side by side. Linked lines follow their session.
 * These are Elixir's default way of working as read from the template - change them here.
 */
const H = { kickOff: 0, workshop: 1, build: 2, validate: 3, train: 4, final: 5, goLive: 6 };
const range = (from: number, to: number, stage: number): Record<number, number> =>
  Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [from + i, stage]));
const STAGES: Record<string, Record<number, number>> = {
  business_assessment: { ...range(1, 5, 0), 6: 1 },
  technical_assessment: { ...range(1, 6, 0), 11: 1 },
  // best practices > mapping > data check I > check-in I > data check II > check-in II > transform > test load > validate > prod load > validate
  data_migration: { 1: 0, 2: 1, 8: 2, 9: 2, 3: 3, 10: 4, 4: 5, 11: 6, 12: 7, 5: 8, 13: 9, 6: 10 },
  sales_implementation: { 1: H.kickOff, ...range(2, 5, H.workshop), ...range(18, 24, H.build), 6: H.validate, 7: H.validate, 8: H.train, 9: H.train, 10: H.final, 25: H.goLive },
  service_implementation: { 1: H.kickOff, ...range(2, 5, H.workshop), ...range(18, 25, H.build), 6: H.validate, 7: H.validate, 8: H.train, 9: H.train, 10: H.final, 26: H.goLive },
  marketing_implementation: { 1: H.kickOff, ...range(2, 8, H.workshop), ...range(21, 26, H.build), 9: H.validate, 10: H.validate, 19: H.train, 20: H.train, 27: H.goLive },
  // kick-off > branding session > branding > templates > review + check-in I > fine-tuning > check-in II > training > migration > redirects
  cms_implementation: { 1: 0, 2: 1, 10: 2, 11: 3, 3: 4, 8: 4, 12: 5, 9: 6, 15: 6, 4: 7, 5: 7, 6: 8, 7: 8, 14: 9, 13: 10 },
  // kick-off > analysis > design sessions > build > check-ins > rework > final session
  dealhub_implementation: { 1: 0, 2: 1, ...range(3, 8, 2), ...range(12, 17, 3), 9: 4, 10: 4, 18: 5, 11: 6 },
};
const ASSESSMENTS = ["business_assessment", "technical_assessment"];
const HUBS = ["sales_implementation", "service_implementation", "marketing_implementation"];
/** The go-live steps of a hub wait for the data migration; the test load waits for the hubs to be built. */
const TEST_LOAD_STAGE = STAGES.data_migration[12];

let templateIds: Set<string> | null = null;

/** The step of an unlinked line: from STAGES for a current template line, else read from its activity and name. */
function stageOf(ws: StandardWorkstream, item: StandardLineItem): number {
  templateIds ??= new Set(createDefaultEstimationState().standardWorkstreams.flatMap((w) => w.items.map((i) => i.id)));
  if (templateIds.has(item.id)) {
    const stage = STAGES[ws.key]?.[Number(item.id.slice(ws.key.length + 1).split("-")[0])];
    if (stage !== undefined) return stage;
  }
  const name = item.topic.en.toLowerCase();
  if (isClientActivity(item) || item.activity === "Preparation") {
    if (/kick.?off/.test(name)) return H.kickOff;
    if (/final|go.?live/.test(name)) return H.final;
    if (/training/.test(name)) return H.train;
    if (/validation|check.?in|review/.test(name)) return H.validate;
    return H.workshop;
  }
  if (item.activity === "Wrap-up" || /go.?live|hypercare/.test(name)) return H.goLive;
  return H.build;
}

const isClientActivity = (item: StandardLineItem) => item.activity === "Session" || item.activity === "Interview";

interface Dependency {
  task: Task;
  /** May start on the day the other one ends (a write-up right after its session); otherwise the next day at the earliest. */
  sameDay: boolean;
}

interface Task {
  ws: StandardWorkstream;
  item: StandardLineItem;
  index: number;
  order: number;
  hours: number;
  client: boolean;
  /** Whose day it fills: person ids, or "role:<id>" / "nobody" when no person is named. */
  who: string[];
  phase: number | null;
  stage: number;
  /** The session occurrence this one prepares or writes up. */
  parent: Task | null;
  deps: Dependency[];
  /** Working days of the longest chain of work that starts with this task. */
  tail: number;
  fixed: boolean;
  start: string | null;
  end: string | null;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Takes every proposed (not confirmed) date off the calendar; months somebody had picked come back. */
export function discardProposal(data: EstimationState): EstimationState {
  return mapTentative(data, (item, i) => ({
    plannedDates: put(item.plannedDates, i, null),
    occurrenceEndDates: put(item.occurrenceEndDates, i, null),
    occurrencePartDates: put(item.occurrencePartDates, i, null),
    plannedMonths: put(item.plannedMonths, i, item.occurrenceTentative?.[i]?.month ?? null),
    occurrenceTentative: put(item.occurrenceTentative, i, null),
  }));
}

/** Makes every proposed date firm, exactly where it is. */
export function confirmProposal(data: EstimationState): EstimationState {
  return mapTentative(data, (item, i) => ({ occurrenceTentative: put(item.occurrenceTentative, i, null) }));
}

function put<T>(list: (T | null)[] | null | undefined, index: number, value: T | null): (T | null)[] {
  const next = [...(list ?? [])];
  while (next.length <= index) next.push(null);
  next[index] = value;
  return next;
}

function mapTentative(data: EstimationState, change: (item: StandardLineItem, index: number) => Partial<StandardLineItem>): EstimationState {
  return {
    ...data,
    standardWorkstreams: data.standardWorkstreams.map((ws) => ({
      ...ws,
      items: ws.items.map((original) => {
        let item = original;
        for (let i = 0; i < (original.occurrenceTentative?.length ?? 0); i++) {
          if (original.occurrenceTentative?.[i]) item = { ...item, ...change(item, i) };
        }
        return item;
      }),
    })),
  };
}

/** Hours per day when `hours` are spread over `n` days - the same rounding as occurrenceParts, so the calendar shows what was checked here. */
function spread(hours: number, n: number): number[] {
  const each = round1(hours / n);
  return Array.from({ length: n }, (_, k) => (k < n - 1 ? each : round1(Math.max(0, hours - each * (n - 1)))));
}

/** Everything that can get a date, with its order rules. */
function buildTasks(data: EstimationState): { tasks: Task[]; riskBufferHours: number; spreadLines: number } {
  const tasks: Task[] = [];
  let riskBufferHours = 0;
  let spreadLines = 0;

  for (const ws of data.standardWorkstreams) {
    if (!ws.enabled) continue;
    const enabled = ws.items.filter((it) => it.enabled);
    const retainer = !!ws.custom?.retainerMonths;
    const own = new Map<string, Task>();
    const linked: Task[] = [];
    for (const item of enabled) {
      const count = lineItemOccurrences(item);
      if (item.activity === "Risk Buffer") {
        riskBufferHours += occurrenceSlotHours(item, ws) * count * Math.max(1, item.peopleCount ?? 1);
        continue;
      }
      if (retainer || workstreamMonths(ws) !== 1 || item.activity === "Project Management") {
        spreadLines += 1;
        continue;
      }
      for (let index = 0; index < count; index++) {
        const who = new Set(
          occurrenceAssignees(item, index)
            .filter((a) => a.personId || a.roleId)
            .map((a) => a.personId ?? `role:${a.roleId}`)
        );
        const task: Task = {
          ws,
          item,
          index,
          order: tasks.length,
          hours: Math.max(0, occurrenceSlotHours(item, ws)),
          client: isClientActivity(item),
          who: who.size > 0 ? [...who] : ["nobody"],
          phase: resolveLinePhase(item.phase, resolvePhase(ws.phase)),
          stage: stageOf(ws, item),
          parent: null,
          deps: [],
          tail: 0,
          fixed: occurrenceDate(item, index) !== null,
          start: null,
          end: null,
        };
        if (task.fixed) {
          const days = occurrenceFootprint(item, ws, index)!;
          task.start = days.start;
          task.end = days.end;
        }
        tasks.push(task);
        own.set(`${item.id}|${index}`, task);
        if (item.linkedTo) linked.push(task);
      }
    }
    for (const task of linked) {
      const parent = own.get(`${task.item.linkedTo}|${occurrenceParentLink(task.item, task.index)}`);
      if (!parent || parent.item.linkedTo || parent === task) continue; // no session to follow: planned as a line of its own
      task.parent = parent;
      task.phase = parent.phase;
      task.stage = parent.stage;
    }
  }

  const after = (task: Task, other: Task, sameDay = false) => {
    if (other !== task) task.deps.push({ task: other, sameDay });
  };
  for (const task of tasks) {
    const root = task.parent ?? task;
    const isPrep = task.parent !== null && task.item.activity === "Preparation";
    if (task.parent && !isPrep) {
      after(task, task.parent, true); // write-up: on or after its session, which already waits for the rest
      continue;
    }
    for (const other of tasks) {
      const otherRoot = other.parent ?? other;
      if (otherRoot === root) {
        if (!isPrep && other !== task && other.item.activity === "Preparation") after(task, other);
        continue;
      }
      const sameWs = other.ws === task.ws;
      if (task.phase !== null && other.phase !== null && other.phase < task.phase) after(task, other);
      if (other.phase !== task.phase) continue;
      if (sameWs) {
        if (other.stage < task.stage) after(task, other);
        // Sessions of one step follow each other; the next one is prepared once the previous one is done.
        else if (other.stage === task.stage && root.client && other.client && other.order < root.order) after(task, other, isPrep);
        continue;
      }
      if (ASSESSMENTS.includes(other.ws.key) && !ASSESSMENTS.includes(task.ws.key)) after(task, other);
      else if (other.ws.key === "data_migration" && HUBS.includes(task.ws.key) && task.stage >= H.final) after(task, other);
      else if (HUBS.includes(other.ws.key) && task.ws.key === "data_migration" && other.stage <= H.build && task.stage >= TEST_LOAD_STAGE) after(task, other);
    }
  }
  return { tasks, riskBufferHours, spreadLines };
}

/** Length of the longest chain behind each task, in working days: the longest chain decides the end date, so it goes first. */
function computeTails(tasks: Task[], hoursPerDay: number) {
  const followers = new Map<Task, Task[]>();
  for (const t of tasks) for (const d of t.deps) followers.set(d.task, [...(followers.get(d.task) ?? []), t]);
  const done = new Set<Task>();
  const visit = (t: Task): number => {
    if (done.has(t)) return t.tail;
    done.add(t);
    const longest = (followers.get(t) ?? []).reduce((max, f) => Math.max(max, visit(f)), 0);
    t.tail = longest + Math.max(1, Math.ceil(t.hours / hoursPerDay));
    return t.tail;
  };
  for (const t of tasks) visit(t);
}

/** Days of searching before an activity is reported as "no room". */
const HORIZON_DAYS = 370;
/** Longest block one activity is spread over (a range longer than this is not drawn, see MAX_SPAN_DAYS in planning.ts). */
const MAX_BLOCK_DAYS = 60;

export function proposePlanning(input: EstimationState, others: OtherOccurrence[], team: TeamState, options: AutoPlanOptions): AutoPlanResult {
  const hoursPerDay = Math.min(HOURS_PER_DAY, Math.max(1, options.hoursPerDay));
  const sessionsPerWeek = Math.min(5, Math.max(1, Math.round(options.sessionsPerWeek)));
  const data = discardProposal(input); // the previous proposal makes room for the new one
  const { tasks, riskBufferHours, spreadLines } = buildTasks(data);
  computeTails(tasks, hoursPerDay);

  const otherLoad = new Map<string, number>();
  const ownLoad = new Map<string, number>();
  const sessionDays = new Set<string>();
  const sessionsInWeek = new Map<string, number>();
  const add = (map: Map<string, number>, key: string, n: number) => map.set(key, (map.get(key) ?? 0) + n);
  for (const o of others) {
    const people = new Set(o.assignees.map((a) => a.personId).filter((p): p is string => !!p));
    for (const p of people) for (const { day, hours } of o.dayHours) add(otherLoad, `${p}|${day}`, hours);
  }
  const occupy = (task: Task, dayHours: { day: string; hours: number }[]) => {
    for (const { day, hours } of dayHours) {
      for (const p of task.who) add(ownLoad, `${p}|${day}`, hours);
      if (task.client && !sessionDays.has(day)) {
        sessionDays.add(day);
        add(sessionsInWeek, mondayOnOrBeforeISO(day), 1);
      }
    }
  };
  for (const task of tasks) if (task.fixed) occupy(task, occurrenceDayHours(task.item, task.ws, task.index));

  const capacityOf = (who: string, day: string) =>
    who === "nobody" || who.startsWith("role:") ? (isWorkingDay(day) && !companyDayOn(day, team) ? HOURS_PER_DAY : 0) : dayCapacity(day, who, team);
  const fits = (task: Task, day: string, hours: number) =>
    task.who.every((p) => {
      const capacity = capacityOf(p, day);
      const own = ownLoad.get(`${p}|${day}`) ?? 0;
      const other = otherLoad.get(`${p}|${day}`) ?? 0;
      return capacity > 0 && own + other + hours <= capacity + 1e-9 && own + hours <= Math.max(hoursPerDay, hours) + 1e-9;
    });

  /** The working days of a block of `parts.length` days from `start`, or null when it does not fit there. */
  function windowFrom(task: Task, start: string, parts: number[]): string[] | null {
    const days: string[] = [];
    const newSessions = new Map<string, number>();
    for (let k = 0, day = start; k < parts.length; k++, day = nextWorkday(day)) {
      if (!fits(task, day, parts[k])) return null;
      if (task.client) {
        const week = mondayOnOrBeforeISO(day);
        newSessions.set(week, (newSessions.get(week) ?? 0) + 1);
        if (sessionDays.has(day) || (sessionsInWeek.get(week) ?? 0) + newSessions.get(week)! > sessionsPerWeek) return null;
      }
      days.push(day);
    }
    return days;
  }

  /** The block that finishes first from `earliest` on: as few days as possible, or thinner over more days when that is done sooner. */
  function findRoom(task: Task, earliest: string): string[] | null {
    const minDays = Math.max(1, Math.ceil(task.hours / (task.client ? HOURS_PER_DAY : hoursPerDay) - 1e-9));
    const maxDays = task.client ? minDays : Math.max(minDays, Math.min(MAX_BLOCK_DAYS, minDays * 3, Math.floor(task.hours / 2)));
    let best: string[] | null = null;
    for (let n = minDays; n <= maxDays; n++) {
      const parts = spread(task.hours, n);
      for (let i = 0, day = earliest; i < HORIZON_DAYS; i++, day = addDaysISO(day, 1)) {
        if (best && day > best[best.length - 1]) break;
        if (!isWorkingDay(day)) continue;
        const days = windowFrom(task, day, parts);
        if (!days) continue;
        if (!best || days[days.length - 1] < best[best.length - 1]) best = days;
        break;
      }
    }
    return best;
  }

  /** Preparation of a session whose date is already fixed: as close before it as possible. */
  function findRoomBefore(task: Task, deadline: string): string[] | null {
    const parts = spread(task.hours, Math.max(1, Math.ceil(task.hours / hoursPerDay - 1e-9)));
    const month = occurrencePlannedMonth(task.item, task.index);
    const earliest = month && `${month}-01` > options.startDate ? `${month}-01` : options.startDate;
    for (let day = addDaysISO(deadline, -1); day >= earliest; day = addDaysISO(day, -1)) {
      if (!isWorkingDay(day)) continue;
      const days = windowFrom(task, day, parts);
      if (days && days[days.length - 1] < deadline) return days;
    }
    return null;
  }

  const chosen = new Map<Task, string[]>();
  const unplaced: Task[] = [];
  const place = (task: Task, days: string[]) => {
    chosen.set(task, days);
    task.start = days[0];
    task.end = days[days.length - 1];
    const parts = spread(task.hours, days.length);
    occupy(task, days.map((day, k) => ({ day, hours: parts[k] })));
  };

  // Preparations of fixed sessions have a deadline, so they get their place first.
  for (const task of tasks) {
    if (task.fixed || !task.parent?.fixed || task.item.activity !== "Preparation") continue;
    const days = findRoomBefore(task, task.parent.start!);
    if (days) place(task, days);
  }

  let open = tasks.filter((t) => !t.fixed && !chosen.has(t));
  while (open.length > 0) {
    const waiting = new Set(open);
    const ready = open.filter((t) => !t.deps.some((d) => waiting.has(d.task)));
    let next: Task | null = null;
    let nextFrom = "";
    // `ready` is never empty (the order rules have no loop); falling back to `open` only keeps the loop finite.
    for (const task of ready.length > 0 ? ready : open) {
      let from = options.startDate;
      for (const d of task.deps) {
        if (!d.task.end) continue;
        const earliest = d.sameDay ? d.task.end : addDaysISO(d.task.end, 1);
        if (earliest > from) from = earliest;
      }
      const month = occurrencePlannedMonth(task.item, task.index);
      if (month && `${month}-01` > from) from = `${month}-01`;
      if (!next || from < nextFrom || (from === nextFrom && (task.tail > next.tail || (task.tail === next.tail && task.order < next.order)))) {
        next = task;
        nextFrom = from;
      }
    }
    const task: Task = next!;
    const days = findRoom(task, nextFrom);
    if (days) place(task, days);
    else unplaced.push(task);
    open = open.filter((t) => t !== task);
  }

  const issue = (t: Task): AutoPlanIssue => ({
    ref: { wsKey: t.ws.key, itemId: t.item.id, occurrenceIndex: t.index },
    wsLabel: t.ws.label,
    topic: occurrenceTopic(t.item, t.index),
  });
  const monthOf = (t: Task) => occurrencePlannedMonth(t.item, t.index);
  const placed = [...chosen.keys()];
  const byItem = new Map<StandardLineItem, Task[]>();
  for (const t of placed) byItem.set(t.item, [...(byItem.get(t.item) ?? []), t]);

  const planned: EstimationState = {
    ...data,
    standardWorkstreams: data.standardWorkstreams.map((ws) => ({
      ...ws,
      items: ws.items.map((original) => {
        let item = original;
        for (const t of byItem.get(original) ?? []) {
          const days = chosen.get(t)!;
          item = {
            ...item,
            plannedDates: put(item.plannedDates, t.index, days[0]),
            occurrenceEndDates: put(item.occurrenceEndDates, t.index, days.length > 1 ? days[days.length - 1] : null),
            occurrencePartDates: put(item.occurrencePartDates, t.index, null),
            plannedMonths: put(item.plannedMonths, t.index, null),
            occurrenceTentative: put(item.occurrenceTentative, t.index, { month: monthOf(t) }),
          };
        }
        return item;
      }),
    })),
  };

  return {
    data: planned,
    placed: placed.length,
    start: placed.length ? placed.map((t) => t.start!).sort()[0] : null,
    end: placed.length ? placed.map((t) => t.end!).sort()[placed.length - 1] : null,
    withoutPerson: placed.filter((t) => t.who.some((w) => w === "nobody" || w.startsWith("role:"))).length,
    riskBufferHours,
    spreadLines,
    unplaced: unplaced.map(issue),
    tooEarly: tasks.filter((t) => t.fixed && t.deps.some((d) => chosen.has(d.task) && (d.sameDay ? d.task.end! > t.start! : d.task.end! >= t.start!))).map(issue),
    afterMonth: placed.filter((t) => monthOf(t) !== null && t.start!.slice(0, 7) > monthOf(t)!).map(issue),
  };
}

/** How many dates on the calendar are still a proposal. */
export function countTentative(data: EstimationState): number {
  return data.standardWorkstreams.reduce(
    (sum, ws) =>
      ws.enabled
        ? sum + ws.items.reduce((n, item) => (item.enabled ? n + Array.from({ length: lineItemOccurrences(item) }, (_, i) => i).filter((i) => isOccurrenceTentative(item, i)).length : n), 0)
        : sum,
    0
  );
}
