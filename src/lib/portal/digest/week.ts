// The digest clock. Vercel Cron runs in UTC (11:00 and 12:00 on Mondays); the
// digest goes only when Toronto reads Monday, 7 AM, so daylight saving picks
// exactly one of the two calls.
import { DAY_MS, localDateString, toLocalMs, torontoMidnight } from "../calendar/zone";

/** Monday (Date.getUTCDay numbering on a Toronto wall-clock reading). */
export const DIGEST_WEEKDAY = 1;
/** 7 AM Toronto. */
export const DIGEST_HOUR = 7;

export type DigestWeek = { weekStart: string; from: Date; to: Date };

/** The Toronto week holding `now`: Monday 00:00 to the next Monday 00:00 (end exclusive). */
export function digestWeek(now: Date): DigestWeek {
  const local = toLocalMs(now);
  const sinceMonday = (new Date(local).getUTCDay() + 6) % 7;
  const weekStart = localDateString(local - sinceMonday * DAY_MS);
  const nextStart = localDateString(Date.parse(`${weekStart}T00:00:00Z`) + 7 * DAY_MS);
  return { weekStart, from: torontoMidnight(weekStart), to: torontoMidnight(nextStart) };
}

/** True during the 7 AM hour on a Monday, Toronto time. */
export function isDigestTime(now: Date): boolean {
  const local = new Date(toLocalMs(now));
  return local.getUTCDay() === DIGEST_WEEKDAY && local.getUTCHours() === DIGEST_HOUR;
}

const WEEK_FORMAT = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** "2027-03-15" -> "March 15, 2027". Read as UTC so it never shifts a day. */
export function formatWeekStart(weekStart: string): string {
  return WEEK_FORMAT.format(new Date(`${weekStart}T00:00:00Z`));
}
