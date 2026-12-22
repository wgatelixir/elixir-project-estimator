"use client";

import { useSyncExternalStore } from "react";
import type { Locale } from "@/lib/types";
import { SCHOOL_REGIONS, SCHOOL_REGION_LABEL, schoolHolidayOn, type SchoolHoliday, type SchoolRegion } from "@/lib/schoolHolidays";

const KEY = "estimator.schoolRegion";
type Choice = SchoolRegion | "off";
const TEXT = {
  label: { en: "School holidays", nl: "Schoolvakanties" },
  off: { en: "Off", nl: "Uit" },
  title: {
    en: "Dutch school holidays of this region, shown on the calendar for information only (no effect on capacity, hours or price). Voorjaars- and herfstvakantie are advice dates.",
    nl: "Nederlandse schoolvakanties van deze regio, alleen ter informatie op de kalender (geen invloed op capaciteit, uren of prijs). Voorjaars- en herfstvakantie zijn adviesdata.",
  },
};

export interface SchoolHolidayView {
  region: Choice;
  /** The school holiday on this day for the chosen region, or null (also when switched off). */
  on: (day: string) => SchoolHoliday | null;
  control: React.ReactNode;
}

/** Region choice (kept in this browser), the lookup for a day and the select to change it. Information only. */
const listeners = new Set<() => void>();
function readChoice(): Choice {
  try {
    const v = window.localStorage.getItem(KEY);
    if (v === "off" || (SCHOOL_REGIONS as string[]).includes(v ?? "")) return v as Choice;
  } catch {
    /* storage can be blocked: keep the default */
  }
  return "midden";
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function useSchoolHolidays(locale: Locale): SchoolHolidayView {
  const region = useSyncExternalStore(subscribe, readChoice, () => "midden" as Choice);
  function choose(v: Choice) {
    try {
      window.localStorage.setItem(KEY, v);
    } catch {
      /* ignore */
    }
    listeners.forEach((l) => l());
  }
  const control = (
    <label className="flex items-center gap-1.5 text-xs" title={TEXT.title[locale]}>
      <span className="text-slate-500">{TEXT.label[locale]}</span>
      <select value={region} onChange={(e) => choose(e.target.value as Choice)} className="rounded border border-slate-300 bg-white px-1 py-0.5 text-xs" data-testid="school-region">
        <option value="off">{TEXT.off[locale]}</option>
        {SCHOOL_REGIONS.map((r) => (
          <option key={r} value={r}>
            {SCHOOL_REGION_LABEL[r]}
          </option>
        ))}
      </select>
    </label>
  );
  return { region, on: (day) => (region === "off" ? null : schoolHolidayOn(day, region)), control };
}

/** The label inside a calendar cell. */
export function SchoolHolidayTag({ holiday, locale }: { holiday: SchoolHoliday | null; locale: Locale }) {
  if (!holiday) return null;
  return (
    <div className="truncate text-[10px] font-medium text-violet-600" title={`${holiday.name[locale]}${holiday.advice ? ` (${locale === "nl" ? "advies" : "advice"})` : ""}`} data-testid="day-school-holiday">
      {holiday.name[locale]}
    </div>
  );
}
