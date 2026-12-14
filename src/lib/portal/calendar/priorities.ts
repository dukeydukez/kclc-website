import { MANIFEST_PRIORITIES } from "./themes";
import type { CalendarItem } from "./view";

export type PriorityCount = { priority: (typeof MANIFEST_PRIORITIES)[number]; count: number };

/**
 * How many events in the month carry each Manifest priority, in the year's
 * order. Each occurrence of a repeating event counts once, so a weekly course
 * counts once per week it meets. An occurrence counts if a day it shows on is
 * in the month (every day for all-day events, the start day otherwise), so the
 * grid's days from the months either side don't count.
 * Declined events are left out, as the calendar hides them by default.
 */
export function countPriorities(items: readonly Pick<CalendarItem, "priority" | "dayKeys" | "status">[], month: string): PriorityCount[] {
  const inMonth = items.filter((i) => i.status !== "declined" && i.dayKeys.some((d) => d.startsWith(`${month}-`)));
  return MANIFEST_PRIORITIES.map((priority) => ({ priority, count: inMonth.filter((i) => i.priority === priority).length }));
}
