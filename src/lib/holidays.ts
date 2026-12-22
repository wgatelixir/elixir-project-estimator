// Dutch public holidays, worked out per year (no table to keep up to date), and the plain
// "is this a working day" question. Pure date logic - no team, no planning - so planning.ts can use it.

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

/** Easter Sunday of a year (Gregorian; the "Anonymous" / Meeus-Jones-Butcher algorithm). */
export function easterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

export interface PublicHoliday {
  date: string;
  name: { en: string; nl: string };
}

const cache = new Map<number, PublicHoliday[]>();

/**
 * The Dutch public holidays of a year: Nieuwjaarsdag, Eerste and Tweede Paasdag, Koningsdag (27 April, 26 April
 * when the 27th is a Sunday), Hemelvaartsdag, Eerste and Tweede Pinksterdag, Eerste and Tweede Kerstdag - and
 * Bevrijdingsdag (5 May) only in years divisible by 5, because most employers give that day off only then.
 * Goede Vrijdag is not an official public holiday and is left out. Days that fall on a weekend are included too.
 */
export function dutchPublicHolidays(year: number): PublicHoliday[] {
  const hit = cache.get(year);
  if (hit) return hit;
  const easter = easterSunday(year);
  const koningsdag = new Date(Date.UTC(year, 3, 27));
  const list: PublicHoliday[] = [
    { date: `${year}-01-01`, name: { en: "New Year's Day", nl: "Nieuwjaarsdag" } },
    { date: iso(easter), name: { en: "Easter Sunday", nl: "Eerste Paasdag" } },
    { date: iso(addDays(easter, 1)), name: { en: "Easter Monday", nl: "Tweede Paasdag" } },
    { date: iso(koningsdag.getUTCDay() === 0 ? addDays(koningsdag, -1) : koningsdag), name: { en: "King's Day", nl: "Koningsdag" } },
    ...(year % 5 === 0 ? [{ date: `${year}-05-05`, name: { en: "Liberation Day", nl: "Bevrijdingsdag" } }] : []),
    { date: iso(addDays(easter, 39)), name: { en: "Ascension Day", nl: "Hemelvaartsdag" } },
    { date: iso(addDays(easter, 49)), name: { en: "Whit Sunday", nl: "Eerste Pinksterdag" } },
    { date: iso(addDays(easter, 50)), name: { en: "Whit Monday", nl: "Tweede Pinksterdag" } },
    { date: `${year}-12-25`, name: { en: "Christmas Day", nl: "Eerste Kerstdag" } },
    { date: `${year}-12-26`, name: { en: "Boxing Day", nl: "Tweede Kerstdag" } },
  ].sort((x, y) => x.date.localeCompare(y.date));
  cache.set(year, list);
  return list;
}

/** The public holiday on this "YYYY-MM-DD" day, or null. */
export function publicHolidayOn(day: string): PublicHoliday | null {
  return dutchPublicHolidays(Number(day.slice(0, 4))).find((h) => h.date === day) ?? null;
}

export function isWeekend(day: string): boolean {
  const wd = new Date(`${day}T00:00:00Z`).getUTCDay();
  return wd === 0 || wd === 6;
}

/** Monday-Friday and not a public holiday: a day anybody works by default. */
export function isWorkingDay(day: string): boolean {
  return !isWeekend(day) && publicHolidayOn(day) === null;
}
