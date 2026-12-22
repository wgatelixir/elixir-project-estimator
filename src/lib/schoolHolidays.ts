// Dutch school holidays (schoolvakanties), per region. Information only: a school holiday does not mean
// someone is off, so it never changes capacity, hours or price.
//
// Unlike Easter these cannot be calculated: the government fixes them per year and region (Regeling
// vaststelling schoolvakanties 2025-2030), so the published dates are listed here. Source: rijksoverheid.nl,
// "Overzicht schoolvakanties" (read via search results, 2026-12-22). Only years from the current year on are
// listed; extend the list when a new year is published. Of the Voorjaars- and Herfstvakantie schools may
// deviate (advice dates), the Mei-, Zomer- and Kerstvakantie dates are fixed (the first week of the
// Meivakantie, when schools extend it by a week, may be earlier or later).

export type SchoolRegion = "noord" | "midden" | "zuid";
export const SCHOOL_REGIONS: SchoolRegion[] = ["noord", "midden", "zuid"];
export const SCHOOL_REGION_LABEL: Record<SchoolRegion, string> = { noord: "Noord", midden: "Midden", zuid: "Zuid" };

export interface SchoolHoliday {
  key: "voorjaar" | "mei" | "zomer" | "herfst" | "kerst";
  name: { en: string; nl: string };
  from: string; // YYYY-MM-DD, both ends included
  to: string;
  /** The dates are advice (schools may deviate) rather than fixed. */
  advice: boolean;
}

const NAME = {
  voorjaar: { en: "Spring break", nl: "Voorjaarsvakantie" },
  mei: { en: "May break", nl: "Meivakantie" },
  zomer: { en: "Summer break", nl: "Zomervakantie" },
  herfst: { en: "Autumn break", nl: "Herfstvakantie" },
  kerst: { en: "Christmas break", nl: "Kerstvakantie" },
} as const;

type Range = [string, string];
function h(key: SchoolHoliday["key"], advice: boolean, noord: Range, midden: Range, zuid: Range): Record<SchoolRegion, SchoolHoliday> {
  const mk = (r: Range): SchoolHoliday => ({ key, name: NAME[key], from: r[0], to: r[1], advice });
  return { noord: mk(noord), midden: mk(midden), zuid: mk(zuid) };
}
const all = (r: Range): [Range, Range, Range] => [r, r, r];

const HOLIDAYS: Record<SchoolRegion, SchoolHoliday>[] = [
  // 2026-2027
  h("herfst", true, ["2026-10-10", "2026-10-18"], ["2026-10-17", "2026-10-25"], ["2026-10-17", "2026-10-25"]),
  h("kerst", false, ...all(["2026-12-19", "2027-01-03"])),
  h("voorjaar", true, ["2027-02-20", "2027-02-28"], ["2027-02-20", "2027-02-28"], ["2027-02-13", "2027-02-21"]),
  h("mei", false, ...all(["2027-04-24", "2027-05-02"])),
  h("zomer", false, ["2027-07-10", "2027-08-22"], ["2027-07-17", "2027-08-29"], ["2027-07-24", "2027-09-05"]),
  // 2027-2028
  h("herfst", true, ["2027-10-16", "2027-10-24"], ["2027-10-16", "2027-10-24"], ["2027-10-23", "2027-10-31"]),
  h("kerst", false, ...all(["2027-12-25", "2028-01-09"])),
  h("voorjaar", true, ["2028-02-19", "2028-02-27"], ["2028-02-26", "2028-03-05"], ["2028-02-26", "2028-03-05"]),
  h("mei", false, ...all(["2028-04-29", "2028-05-07"])),
  h("zomer", false, ["2028-07-15", "2028-08-27"], ["2028-07-08", "2028-08-20"], ["2028-07-22", "2028-09-03"]),
  // 2028-2029
  h("herfst", true, ["2028-10-14", "2028-10-22"], ["2028-10-21", "2028-10-29"], ["2028-10-21", "2028-10-29"]),
  h("kerst", false, ...all(["2028-12-23", "2029-01-07"])),
  h("zomer", false, ["2029-07-21", "2029-09-02"], ["2029-07-07", "2029-08-19"], ["2029-07-14", "2029-08-26"]),
];

/** The school holiday a region has on this day (YYYY-MM-DD), or null. */
export function schoolHolidayOn(day: string, region: SchoolRegion): SchoolHoliday | null {
  for (const set of HOLIDAYS) {
    const hol = set[region];
    if (day >= hol.from && day <= hol.to) return hol;
  }
  return null;
}

/** All holidays of a region, in date order (for lists). */
export function schoolHolidaysFor(region: SchoolRegion): SchoolHoliday[] {
  return HOLIDAYS.map((set) => set[region]).sort((a, b) => a.from.localeCompare(b.from));
}

/** Last day the list covers; after it the calendars have no school-holiday data. */
export const SCHOOL_HOLIDAYS_COVERED_UNTIL = "2029-09-02";
