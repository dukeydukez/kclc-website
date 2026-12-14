// Pure shaping for the public /events page: rows from portal.public_calendar
// become dated occurrences, grouped by Toronto month. No I/O here.
import { z } from "zod";
import { expandOccurrences } from "@/lib/portal/calendar/occurrences";
import type { EventSeries } from "@/lib/portal/calendar/types";
import { DAY_MS, TORONTO, torontoDateString, torontoMidnight } from "@/lib/portal/calendar/zone";

/** One row of portal.public_calendar, camel-cased, timestamps as dates. */
export type PublicCalendarRow = {
  id: string;
  title: string;
  publicSummary: string | null;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  recurrence: "none" | "weekly" | "monthly";
  recurrenceUntil: string | null;
  locationName: string | null;
  ministryName: string | null;
};

/** One dated public event, as the website shows it. */
export type PublicOccurrence = {
  id: string;
  title: string;
  summary: string | null;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  location: string | null;
  ministry: string | null;
};

const timestamp = z.string().transform((value, ctx) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    ctx.addIssue({ code: "custom", message: "not a timestamp" });
    return z.NEVER;
  }
  return d;
});

const rowSchema = z
  .object({
    id: z.string().min(1),
    title: z.string(),
    public_summary: z.string().nullable(),
    starts_at: timestamp,
    ends_at: timestamp,
    all_day: z.boolean(),
    recurrence: z.enum(["none", "weekly", "monthly"]),
    recurrence_until: z.iso.date().nullable(),
    location_name: z.string().nullable(),
    ministry_name: z.string().nullable(),
  })
  .transform(
    (r): PublicCalendarRow => ({
      id: r.id,
      title: r.title,
      publicSummary: r.public_summary,
      startsAt: r.starts_at,
      endsAt: r.ends_at,
      allDay: r.all_day,
      recurrence: r.recurrence,
      recurrenceUntil: r.recurrence_until,
      locationName: r.location_name,
      ministryName: r.ministry_name,
    }),
  );

/** Validates what Supabase returned. Throws on anything that isn't the function's shape. */
export function parsePublicCalendarRows(data: unknown): PublicCalendarRow[] {
  return z.array(rowSchema).parse(data);
}

/** Toronto midnight at the start of `now`'s Toronto day (daylight-saving aware). */
export function startOfTodayToronto(now: Date): Date {
  return torontoMidnight(torontoDateString(now));
}

/**
 * The page's window: from Toronto midnight today, so an event stays listed
 * until the midnight that ends the day it ends, to `days` days after that.
 */
export function publicWindow(now: Date, days: number): { from: Date; to: Date } {
  const from = startOfTodayToronto(now);
  return { from, to: new Date(from.getTime() + days * DAY_MS) };
}

function asSeries(r: PublicCalendarRow): EventSeries {
  return {
    id: r.id,
    title: r.title,
    startsAt: r.startsAt,
    endsAt: r.endsAt,
    allDay: r.allDay,
    recurrence: r.recurrence,
    recurrenceUntil: r.recurrenceUntil,
    locationBookable: false,
    status: "confirmed",
    visibility: "public",
    ministryId: null,
    supportTeams: [],
  };
}

/**
 * Every occurrence that overlaps [from, to), sorted by start. An occurrence
 * ending exactly at `from` is over: an all-day event's end is the midnight
 * after its day, so it drops off at that midnight and not a day later.
 */
export function publicOccurrences(rows: PublicCalendarRow[], from: Date, to: Date): PublicOccurrence[] {
  const out = rows.flatMap((r) =>
    expandOccurrences(asSeries(r), from, to).occurrences.map(
      (o): PublicOccurrence => ({
        id: r.id,
        title: r.title,
        summary: r.publicSummary,
        startsAt: o.startsAt,
        endsAt: o.endsAt,
        allDay: r.allDay,
        location: r.locationName,
        ministry: r.ministryName,
      }),
    ),
  );
  return [...out].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.title.localeCompare(b.title));
}

const MONTH = new Intl.DateTimeFormat("en-US", { timeZone: TORONTO, month: "long", year: "numeric" });

/** Groups sorted occurrences by their Toronto start month: "January 2027". */
export function groupByMonth(items: PublicOccurrence[]): { month: string; items: PublicOccurrence[] }[] {
  return items.reduce<{ month: string; items: PublicOccurrence[] }[]>((groups, item) => {
    const month = MONTH.format(item.startsAt);
    const last = groups.at(-1);
    if (last?.month === month) return [...groups.slice(0, -1), { month, items: [...last.items, item] }];
    return [...groups, { month, items: [item] }];
  }, []);
}
