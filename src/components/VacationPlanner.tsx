"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Absence, Locale, TeamDayOff, TeamState } from "@/lib/types";
import { addAbsenceRange, addDayOffRange, removeAbsenceRange, removeDayOffRange } from "@/lib/absences";
import { companyDayOn, hasAbsenceOn } from "@/lib/availability";
import { formatPlannedDate } from "@/lib/planning";

const TEXT = {
  button: { en: "Plan vacation", nl: "Vakantie inplannen" },
  stop: { en: "Done", nl: "Klaar" },
  person: { en: "Person", nl: "Persoon" },
  choose: { en: "- choose a person -", nl: "- kies een persoon -" },
  wholeTeam: { en: "Whole team (company day)", nl: "Hele team (bedrijfsdag)" },
  teamLabel: { en: "Name of the day", nl: "Naam van de dag" },
  teamLabelDefault: { en: "Company day", nl: "Bedrijfsdag" },
  hintPick: { en: "Choose a person, then click the first and the last day of the vacation (the same day twice = one day).", nl: "Kies een persoon en klik op de eerste en de laatste vakantiedag (twee keer dezelfde dag = één dag)." },
  hintFirst: { en: "Click the first day.", nl: "Klik op de eerste dag." },
  hintLast: { en: "Now click the last day ({day} is the first). Escape cancels.", nl: "Klik nu op de laatste dag ({day} is de eerste). Escape annuleert." },
  hintLastClear: { en: "Now click the last day to clear ({day} is the first). Escape cancels.", nl: "Klik nu op de laatste dag om te wissen ({day} is de eerste). Escape annuleert." },
  clearNote: { en: "Starting on a day that is already marked clears those days instead.", nl: "Begin je op een dag die al gemarkeerd is, dan worden die dagen juist gewist." },
  error: { en: "Could not save the vacation.", nl: "Vakantie opslaan is niet gelukt." },
  vacation: { en: "Vacation", nl: "Vakantie" },
};
/** The value of the person select that stands for the whole team (a company day instead of one person's vacation). */
export const WHOLE_TEAM = "__team__";
const tx = (k: keyof typeof TEXT, locale: Locale) => TEXT[k][locale];

export interface VacationPlanner {
  active: boolean;
  personId: string;
  /** First clicked day while waiting for the last one. */
  startDay: string | null;
  /** The chosen person is off on this day (vacation entered; weekends and holidays inside a period count). */
  isMarked: (day: string) => boolean;
  clickDay: (day: string) => void;
  toolbar: React.ReactNode;
}

/**
 * Plans vacation straight on a calendar: switch the mode on, choose a person, click the first and the last day.
 * Days already marked for that person are cleared instead when the first click is on one. Saved on the Team
 * member (the same data as the Team page), so every calendar and the occupancy view pick it up. Capacity only.
 */
export function useVacationPlanner(team: TeamState, setTeam: (next: TeamState) => void, locale: Locale): VacationPlanner {
  const [active, setActive] = useState(false);
  const [personId, setPersonId] = useState("");
  const [startDay, setStartDay] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState(false);
  const [teamLabel, setTeamLabel] = useState("");
  const teamRef = useRef(team);
  useEffect(() => {
    teamRef.current = team;
  }, [team]);

  useEffect(() => {
    if (!startDay) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setStartDay(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [startDay]);

  const save = useCallback(
    async (id: string, absences: Absence[]) => {
      const before = teamRef.current;
      setTeam({ ...before, members: before.members.map((m) => (m.id === id ? { ...m, absences } : m)) });
      try {
        const res = await fetch(`/api/team/members/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ absences }) });
        if (!res.ok) throw new Error(String(res.status));
        setError(false);
      } catch {
        setTeam(before);
        setError(true);
      }
    },
    [setTeam]
  );

  const saveDaysOff = useCallback(
    async (daysOff: TeamDayOff[]) => {
      const before = teamRef.current;
      setTeam({ ...before, daysOff });
      try {
        const res = await fetch("/api/team/days-off", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ daysOff }) });
        if (!res.ok) throw new Error(String(res.status));
        setError(false);
      } catch {
        setTeam(before);
        setError(true);
      }
    },
    [setTeam]
  );

  const isMarked = (day: string) => !!personId && (personId === WHOLE_TEAM ? companyDayOn(day, team) !== null : hasAbsenceOn(day, personId, team));

  function clickDay(day: string) {
    if (!active || !personId) return;
    if (!startDay) {
      setStartDay(day);
      setClearing(isMarked(day));
      return;
    }
    if (personId === WHOLE_TEAM) {
      const newId = () => crypto.randomUUID();
      const days = team.daysOff ?? [];
      const name = teamLabel.trim() || tx("teamLabelDefault", locale);
      void saveDaysOff(clearing ? removeDayOffRange(days, startDay, day, newId) : addDayOffRange(days, startDay, day, name, newId));
      setStartDay(null);
      return;
    }
    const member = team.members.find((m) => m.id === personId);
    if (member) {
      const newId = () => crypto.randomUUID();
      void save(personId, clearing ? removeAbsenceRange(member.absences, startDay, day, newId) : addAbsenceRange(member.absences, startDay, day, newId));
    }
    setStartDay(null);
  }

  const people = team.members.filter((m) => !m.archived);
  const toolbar = (
    <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="vacation-toolbar">
      <button
        type="button"
        onClick={() => {
          setActive((a) => !a);
          setStartDay(null);
        }}
        data-testid="vacation-toggle"
        className={`rounded border px-2 py-0.5 font-medium ${active ? "border-sky-500 bg-sky-500 text-white" : "border-slate-300 bg-white text-slate-600 hover:border-sky-400 hover:text-sky-700"}`}
      >
        {active ? tx("stop", locale) : tx("button", locale)}
      </button>
      {active && (
        <>
          <select
            value={personId}
            onChange={(e) => {
              setPersonId(e.target.value);
              setStartDay(null);
            }}
            aria-label={tx("person", locale)}
            data-testid="vacation-person"
            className="rounded border border-slate-300 bg-white px-1 py-0.5 text-xs"
          >
            <option value="">{tx("choose", locale)}</option>
            <option value={WHOLE_TEAM}>{tx("wholeTeam", locale)}</option>
            {people.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
          {personId === WHOLE_TEAM && (
            <input
              value={teamLabel}
              onChange={(e) => setTeamLabel(e.target.value)}
              placeholder={tx("teamLabelDefault", locale)}
              aria-label={tx("teamLabel", locale)}
              maxLength={80}
              data-testid="vacation-team-label"
              className="w-36 rounded border border-slate-300 bg-white px-1 py-0.5 text-xs"
            />
          )}
          <span className="text-sky-700" data-testid="vacation-hint">
            {!personId
              ? tx("hintPick", locale)
              : !startDay
                ? tx("hintFirst", locale)
                : tx(clearing ? "hintLastClear" : "hintLast", locale).replace("{day}", formatPlannedDate(startDay, locale))}
          </span>
          {personId && !startDay && <span className="text-slate-400">{tx("clearNote", locale)}</span>}
        </>
      )}
      {error && <span className="text-red-600">{tx("error", locale)}</span>}
    </div>
  );

  return { active, personId, startDay, isMarked, clickDay, toolbar };
}

/** Class and note for a calendar cell while planning vacation. */
export function vacationCellClass(vp: VacationPlanner, day: string): string {
  if (!vp.active || !vp.personId) return "";
  // Trailing "!" = important, so the tint wins over the cell's own background.
  if (vp.startDay === day) return "cursor-pointer ring-2! ring-inset! ring-sky-500! bg-sky-100!";
  return `cursor-pointer ${vp.isMarked(day) ? "bg-sky-100!" : "hover:bg-sky-50!"}`;
}

/** Cell background for a day on which someone has vacation: light sky with a sky bar on the left, easy to spot in a month grid. */
export const OFF_CELL_CLASS = "bg-sky-50 shadow-[inset_3px_0_0_#38bdf8]";

/** One sky pill per person on vacation that day (name, with the label in the tooltip). */
export function OffPills({ names, locale }: { names: string[]; locale: Locale }) {
  if (names.length === 0) return null;
  const label = locale === "nl" ? "Vakantie" : "Vacation";
  return (
    <>
      {names.map((n) => (
        <div key={n} className="truncate rounded bg-sky-200 px-1 py-px text-[10px] font-semibold leading-tight text-sky-900" title={`${label}: ${n}`} data-testid="day-off">
          {n}
        </div>
      ))}
    </>
  );
}

export { tx as vacationText };
