import { oneLine } from "../names";

/** One approved person with a shared birthday. Never carries the year. */
export type BirthdayPerson = {
  id: string;
  fullName: string;
  preferredName: string | null;
  month: number;
  day: number;
};

export type BirthdayOccurrence = { key: string; profileId: string; date: string; title: string };

export const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

export function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

/** A real calendar day. Feb 29 is allowed unless a year is given and it isn't a leap year. */
export function isValidMonthDay(month: number, day: number, year?: number): boolean {
  if (!Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12) return false;
  if (day < 1 || day > DAYS_IN_MONTH[month - 1]) return false;
  return !(month === 2 && day === 29 && year !== undefined && !isLeapYear(year));
}

const pad = (n: number, width: number) => String(n).padStart(width, "0");

/** The YYYY-MM-DD a birthday is celebrated on in a year. Feb 29 becomes Feb 28 in a non-leap year. */
export function celebrationDate(month: number, day: number, year: number): string {
  const d = month === 2 && day === 29 && !isLeapYear(year) ? 28 : day;
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(d, 2)}`;
}

/** One line, with invisible format characters (bidi marks, zero-width) removed. */
export function safeName(value: string): string {
  return oneLine(value).replace(/\p{Cf}/gu, "");
}

/** The name staff see: the preferred name when there is one, else the full name. */
export function displayName(preferred: string | null | undefined, full: string): string {
  const p = preferred ? safeName(preferred) : "";
  return p || safeName(full);
}

const byName = (a: BirthdayPerson, b: BirthdayPerson) =>
  displayName(a.preferredName, a.fullName).localeCompare(displayName(b.preferredName, b.fullName), "en-CA");

/** Everyone whose birthday is celebrated on a Toronto date (YYYY-MM-DD), sorted by display name. */
export function birthdaysOn(todayYmd: string, people: readonly BirthdayPerson[]): BirthdayPerson[] {
  const year = Number(todayYmd.slice(0, 4));
  return people.filter((p) => celebrationDate(p.month, p.day, year) === todayYmd).sort(byName);
}

/** Birthdays that fall in [fromYmd, toYmd], one per person per year, in date order. */
export function birthdayOccurrences(
  people: readonly BirthdayPerson[],
  fromYmd: string,
  toYmd: string,
): BirthdayOccurrence[] {
  const out: BirthdayOccurrence[] = [];
  for (let year = Number(fromYmd.slice(0, 4)); year <= Number(toYmd.slice(0, 4)); year += 1) {
    for (const p of people) {
      const date = celebrationDate(p.month, p.day, year);
      if (date < fromYmd || date > toYmd) continue;
      out.push({
        key: `birthday-${p.id}-${pad(year, 4)}`,
        profileId: p.id,
        date,
        title: `Happy Birthday, ${displayName(p.preferredName, p.fullName)}`,
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "en-CA"));
}

/**
 * "March 4", or "March 4, 1980" with a year. A static table, so no time zone can
 * shift it. Empty for a day that isn't real, so a bad row never shows "undefined 4".
 */
export function formatBirthday(month: number, day: number, year?: number | null): string {
  if (!isValidMonthDay(month, day)) return "";
  const base = `${MONTHS[month - 1]} ${day}`;
  return year ? `${base}, ${year}` : base;
}

export type BirthdayRow = {
  id: string;
  full_name: string;
  preferred_name: string | null;
  birthday_month: number | null;
  birthday_day: number | null;
  status: string;
};

/**
 * Approved rows with a real month and day only. The status check is explicit: a
 * super admin's RLS also returns suspended rows. Birthdays are cosmetic, so a row
 * that isn't a real calendar day (April 31) is skipped, never rendered.
 */
export function toBirthdayPeople(rows: readonly BirthdayRow[]): BirthdayPerson[] {
  const out: BirthdayPerson[] = [];
  for (const r of rows) {
    if (r.status !== "approved" || r.birthday_month == null || r.birthday_day == null) continue;
    if (!isValidMonthDay(r.birthday_month, r.birthday_day)) continue;
    out.push({
      id: r.id,
      fullName: r.full_name,
      preferredName: r.preferred_name,
      month: r.birthday_month,
      day: r.birthday_day,
    });
  }
  return out;
}
