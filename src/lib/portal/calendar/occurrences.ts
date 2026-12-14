// Expands a series into dated occurrences in a window. Repeats keep the
// Toronto wall-clock start and end (so 7 PM stays 7 PM across daylight saving,
// and all-day stays local midnight to local midnight).
import type { EventSeries, Occurrence } from "./types";
import { DAY_MS, fromLocalMs, localDateString, toLocalMs } from "./zone";

/** Safety guard: never return more than this many occurrences. */
export const MAX_OCCURRENCES = 500;

const WEEK_MS = 7 * DAY_MS;
// A month is at most 31 days: dividing by it never overshoots the first index.
const LONGEST_MONTH_MS = 31 * DAY_MS;
// Slack for daylight-saving shifts when skipping ahead.
const SKIP_SLACK = 1;

/**
 * Occurrences of `e` that overlap [from, to): each one ends after `from` and
 * starts before `to`. Stops at `recurrenceUntil` (a Toronto date, inclusive)
 * and at MAX_OCCURRENCES.
 */
export function expandOccurrences(e: EventSeries, from: Date, to: Date): Occurrence[] {
  if (e.recurrence === "none") {
    return overlaps(e.startsAt, e.endsAt, from, to) ? [occurrence(e, e.startsAt, e.endsAt)] : [];
  }

  const startLocal = toLocalMs(e.startsAt);
  const lengthLocal = toLocalMs(e.endsAt) - startLocal;
  const out: Occurrence[] = [];

  for (let k = firstIndex(e, from); out.length < MAX_OCCURRENCES; k++) {
    const local = shiftLocal(startLocal, e.recurrence, k);
    if (local === null) continue; // the month has no such day
    if (e.recurrenceUntil !== null && localDateString(local) > e.recurrenceUntil) break;
    const startsAt = fromLocalMs(local);
    if (startsAt.getTime() >= to.getTime()) break;
    const endsAt = fromLocalMs(local + lengthLocal);
    if (endsAt.getTime() > from.getTime()) out.push(occurrence(e, startsAt, endsAt));
  }
  return out;
}

/** Whether [aStart, aEnd) and [bStart, bEnd) share any time. Touching is not overlap. */
export function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart.getTime() < bEnd.getTime() && bStart.getTime() < aEnd.getTime();
}

function occurrence(e: EventSeries, startsAt: Date, endsAt: Date): Occurrence {
  return {
    eventId: e.id,
    title: e.title,
    startsAt,
    endsAt,
    allDay: e.allDay,
    status: e.status,
    visibility: e.visibility,
    ministryId: e.ministryId,
  };
}

/** A repeat index at or before the first occurrence that can reach `from`. */
function firstIndex(e: EventSeries, from: Date): number {
  const gap = from.getTime() - e.endsAt.getTime();
  const period = e.recurrence === "weekly" ? WEEK_MS : LONGEST_MONTH_MS;
  return Math.max(0, Math.floor(gap / period) - SKIP_SLACK);
}

/** The k-th repeat's local start, or null when that month lacks the day. */
function shiftLocal(startLocal: number, recurrence: "weekly" | "monthly", k: number): number | null {
  if (recurrence === "weekly") return startLocal + k * WEEK_MS;
  const d = new Date(startLocal);
  const day = d.getUTCDate();
  const shifted = Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth() + k,
    day,
    d.getUTCHours(),
    d.getUTCMinutes(),
    d.getUTCSeconds(),
    d.getUTCMilliseconds(),
  );
  return new Date(shifted).getUTCDate() === day ? shifted : null;
}
