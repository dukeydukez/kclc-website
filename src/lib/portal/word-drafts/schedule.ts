// The Tuesday reminder clock. Vercel Cron runs in UTC (13:00 and 14:00 on
// Tuesdays); the reminder goes only when Toronto reads Tuesday, 9 AM, so
// daylight saving picks exactly one of the two calls.
import { toLocalMs } from "../calendar/zone";

/** Tuesday (Date.getUTCDay numbering on a Toronto wall-clock reading). */
export const REMINDER_WEEKDAY = 2;
/** 9 AM Toronto. */
export const REMINDER_HOUR = 9;

/** True during the 9 AM hour on a Tuesday, Toronto time. */
export function isReminderTime(now: Date): boolean {
  const local = new Date(toLocalMs(now));
  return local.getUTCDay() === REMINDER_WEEKDAY && local.getUTCHours() === REMINDER_HOUR;
}
