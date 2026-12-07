/**
 * Announcement scheduling rules, shared by the form and the API.
 *
 * Rule: a request must arrive by Wednesday 11:59 PM (Toronto time) to start
 * on the following Sunday, four days later. Anything later rolls to the
 * next week. Dates are Toronto calendar dates in YYYY-MM-DD form.
 */

export type IsoDate = string;

export const TIME_ZONE = "America/Toronto";
export const MAX_RUN_SUNDAYS = 8;
export const DEFAULT_SUNDAY_OPTIONS = 12;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

const torontoParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The Toronto calendar date for an instant. */
export function torontoDate(now: Date): IsoDate {
  const parts = torontoParts.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Noon UTC on the date: safe for whole-day arithmetic. */
function toUtcNoon(date: IsoDate): Date {
  return new Date(`${date}T12:00:00Z`);
}

function fromUtcNoon(d: Date): IsoDate {
  return d.toISOString().slice(0, 10);
}

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const d = toUtcNoon(value);
  return !Number.isNaN(d.getTime()) && fromUtcNoon(d) === value;
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return fromUtcNoon(new Date(toUtcNoon(date).getTime() + days * DAY_MS));
}

export function addWeeks(date: IsoDate, weeks: number): IsoDate {
  return addDays(date, weeks * 7);
}

export function weeksBetween(start: IsoDate, end: IsoDate): number {
  return Math.round((toUtcNoon(end).getTime() - toUtcNoon(start).getTime()) / (7 * DAY_MS));
}

function isSunday(date: IsoDate): boolean {
  return toUtcNoon(date).getUTCDay() === 0;
}

/**
 * Earliest Sunday a request made at `now` can start on. The Wednesday cutoff
 * is end of day, so a Toronto date of Wednesday or earlier still makes the
 * Sunday four or more days away.
 */
export function earliestEligibleSunday(now: Date): IsoDate {
  const today = torontoDate(now);
  // First Sunday at least four days after today.
  const minDate = addDays(today, 4);
  const offset = (7 - toUtcNoon(minDate).getUTCDay()) % 7;
  return addDays(minDate, offset);
}

export function eligibleSundays(now: Date, count: number = DEFAULT_SUNDAY_OPTIONS): IsoDate[] {
  const first = earliestEligibleSunday(now);
  return Array.from({ length: count }, (_, i) => addWeeks(first, i));
}

export function isEligible(sunday: IsoDate, now: Date): boolean {
  if (!isIsoDate(sunday) || !isSunday(sunday)) return false;
  return sunday >= earliestEligibleSunday(now);
}

export function isValidSunday(date: IsoDate): boolean {
  return isIsoDate(date) && isSunday(date);
}

const longFormat = new Intl.DateTimeFormat("en-CA", {
  weekday: "long",
  month: "long",
  day: "numeric",
  timeZone: "UTC",
});

const shortFormat = new Intl.DateTimeFormat("en-CA", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

/** "Sunday, December 20" */
export function formatSunday(date: IsoDate): string {
  return longFormat.format(toUtcNoon(date));
}

/** "Sun 20 Dec" for email subjects. */
export function formatSundayShort(date: IsoDate): string {
  const parts = shortFormat.formatToParts(toUtcNoon(date));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("weekday").replace(".", "")} ${get("day")} ${get("month").replace(".", "")}`;
}

const offsetFormat = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, timeZoneName: "longOffset" });

/** Toronto's UTC offset in minutes at an instant, e.g. -300 for EST. */
function torontoOffsetMinutes(at: Date): number {
  const name = offsetFormat.formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const match = name.match(/GMT([+-])(\d{2}):(\d{2})/);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === "-" ? -minutes : minutes;
}

/** The UTC instant of midnight at the start of a Toronto calendar date. */
function torontoMidnight(date: IsoDate): Date {
  const guess = new Date(`${date}T05:00:00Z`);
  return new Date(guess.getTime() - 5 * 60 * 60 * 1000 - torontoOffsetMinutes(guess) * 60 * 1000);
}

/** Requests for `sunday` close when the Thursday before it begins (Wednesday 11:59:59 PM). */
export function deadlineFor(sunday: IsoDate): Date {
  return torontoMidnight(addDays(sunday, -3));
}

/** "Wednesday, December 9": the last day to submit for `sunday`. */
export function formatDeadlineDay(sunday: IsoDate): string {
  return longFormat.format(toUtcNoon(addDays(sunday, -4)));
}
