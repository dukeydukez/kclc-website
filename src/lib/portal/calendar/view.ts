// Pure shaping for the calendar screens: month grid, occurrence items and
// filters. Items are plain JSON so a client component can filter them.
import type { ManifestPriority, Tables } from "../database.aliases";
import { formatTorontoRange, formatTorontoTime } from "./format";
import { needsLeadTimeFlag } from "./lead-time";
import { expandOccurrences } from "./occurrences";
import type { DateWindow, EventSeries, EventStatus, SupportTeam } from "./types";
import { DAY_MS, localDateString, torontoDateString, torontoMidnight } from "./zone";

export type CalendarEventRow = Pick<
  Tables<"events">,
  | "id"
  | "title"
  | "notes"
  | "starts_at"
  | "ends_at"
  | "all_day"
  | "recurrence"
  | "recurrence_until"
  | "status"
  | "visibility"
  | "ministry_id"
  | "location_id"
  | "support_teams"
  | "priority"
  | "owner_id"
>;

export const CALENDAR_EVENT_COLUMNS =
  "id, title, notes, starts_at, ends_at, all_day, recurrence, recurrence_until, status, visibility, ministry_id, location_id, support_teams, priority, owner_id";

export const CHURCH_WIDE = "Church-wide";
/** Filter value for events with no ministry. */
export const CHURCH_WIDE_FILTER = "church-wide";

export const PRIORITY_LABELS: Readonly<Record<ManifestPriority, string>> = {
  growth: "Manifest Growth",
  provision: "Manifest Provision",
  impact: "Manifest Impact",
};

export type Lookups = {
  ministries: ReadonlyMap<string, string>;
  locations: ReadonlyMap<string, { name: string; bookable: boolean }>;
};

export type CalendarItem = {
  key: string;
  eventId: string;
  title: string;
  startsAt: string;
  /** Toronto days the item shows on: every day for all-day events, the start day otherwise. */
  dayKeys: string[];
  time: string;
  when: string;
  status: EventStatus;
  leadershipOnly: boolean;
  ministryId: string | null;
  ministryName: string;
  locationId: string | null;
  locationName: string | null;
  supportTeams: SupportTeam[];
  priority: string | null;
  leadTime: boolean;
};

export type CalendarFilters = {
  ministryId?: string;
  locationId?: string;
  supportTeam?: string;
  status?: string;
};

export type GridDay = { date: string; day: number; inMonth: boolean; isToday: boolean; label: string };

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const MIN_YEAR = 2020;
const MAX_YEAR = 2100;

const DAY_LABEL = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const MONTH_DAY_YEAR = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const MONTH_LABEL = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

const utcDate = (date: string) => new Date(`${date}T00:00:00Z`);
const addDays = (date: string, days: number) => localDateString(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS);

/** "2027-03" from the query, or the current Toronto month. */
export function parseMonth(value: string | undefined, now: Date): string {
  const m = value ? MONTH.exec(value) : null;
  const year = m ? Number(m[1]) : 0;
  if (m && year >= MIN_YEAR && year <= MAX_YEAR) return value as string;
  return torontoDateString(now).slice(0, 7);
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  return localDateString(Date.UTC(y, m - 1 + by, 1)).slice(0, 7);
}

export function monthLabel(month: string): string {
  return MONTH_LABEL.format(utcDate(`${month}-01`));
}

/** "Sunday, March 14, 2027" for a YYYY-MM-DD date. */
export function dayLabel(date: string): string {
  return DAY_LABEL.format(utcDate(date));
}

function gridBounds(month: string): { first: string; last: string } {
  const start = `${month}-01`;
  const first = addDays(start, -utcDate(start).getUTCDay());
  const endOfMonth = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const last = addDays(endOfMonth, 6 - utcDate(endOfMonth).getUTCDay());
  return { first, last };
}

/** Whole Sunday-first weeks covering the month. */
export function monthGrid(month: string, now: Date): GridDay[][] {
  const { first, last } = gridBounds(month);
  const today = torontoDateString(now);
  const days: GridDay[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) {
    days.push({ date: d, day: utcDate(d).getUTCDate(), inMonth: d.startsWith(month), isToday: d === today, label: dayLabel(d) });
  }
  return Array.from({ length: days.length / 7 }, (_, w) => days.slice(w * 7, w * 7 + 7));
}

/** Toronto midnight before the grid's first day to Toronto midnight after its last. */
export function gridWindow(month: string): DateWindow {
  const { first, last } = gridBounds(month);
  return { from: torontoMidnight(first), to: torontoMidnight(addDays(last, 1)) };
}

export function toSeries(e: CalendarEventRow, lookups: Lookups): EventSeries {
  return {
    id: e.id,
    title: e.title,
    startsAt: new Date(e.starts_at),
    endsAt: new Date(e.ends_at),
    allDay: e.all_day,
    recurrence: e.recurrence,
    recurrenceUntil: e.recurrence_until,
    locationBookable: (e.location_id && lookups.locations.get(e.location_id)?.bookable) || false,
    status: e.status,
    visibility: e.visibility,
    ministryId: e.ministry_id,
    supportTeams: e.support_teams,
  };
}

function coveredDays(startsAt: Date, endsAt: Date, allDay: boolean): string[] {
  const first = torontoDateString(startsAt);
  if (!allDay) return [first];
  const last = torontoDateString(new Date(endsAt.getTime() - 1));
  const days: string[] = [];
  for (let d = first; d <= last && days.length < 62; d = addDays(d, 1)) days.push(d);
  return days;
}

/** Every occurrence in the window as a display item, in start order. */
export function buildItems(rows: readonly CalendarEventRow[], window: DateWindow, lookups: Lookups, now: Date): CalendarItem[] {
  return rows
    .flatMap((row) =>
      expandOccurrences(toSeries(row, lookups), window.from, window.to).occurrences.map((o): CalendarItem => {
        const location = row.location_id ? lookups.locations.get(row.location_id) : undefined;
        return {
          key: `${o.eventId}:${o.startsAt.toISOString()}`,
          eventId: o.eventId,
          title: o.title,
          startsAt: o.startsAt.toISOString(),
          dayKeys: coveredDays(o.startsAt, o.endsAt, o.allDay),
          time: o.allDay ? "All day" : formatTorontoTime(o.startsAt),
          when: formatTorontoRange(o.startsAt, o.endsAt, o.allDay),
          status: o.status,
          leadershipOnly: o.visibility === "leadership",
          ministryId: row.ministry_id,
          ministryName: (row.ministry_id && lookups.ministries.get(row.ministry_id)) || CHURCH_WIDE,
          locationId: row.location_id,
          locationName: location?.name ?? null,
          supportTeams: row.support_teams,
          priority: row.priority ? PRIORITY_LABELS[row.priority] : null,
          leadTime: o.status !== "declined" && needsLeadTimeFlag({ startsAt: o.startsAt, supportTeams: row.support_teams }, now),
        };
      }),
    )
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.title.localeCompare(b.title));
}

/** Applies the screen's filters. Declined events show only when that status is chosen. */
export function filterItems(items: readonly CalendarItem[], f: CalendarFilters): CalendarItem[] {
  return items.filter((i) => {
    if (f.status ? i.status !== f.status : i.status === "declined") return false;
    if (f.ministryId && (f.ministryId === CHURCH_WIDE_FILTER ? i.ministryId !== null : i.ministryId !== f.ministryId)) return false;
    if (f.locationId && i.locationId !== f.locationId) return false;
    if (f.supportTeam && !i.supportTeams.includes(f.supportTeam as SupportTeam)) return false;
    return true;
  });
}

type Schedule = { startsAt: Date; endsAt: Date; recurrence: "none" | "weekly" | "monthly"; recurrenceUntil: string | null };

/** From the first start to the end of the last repeat (or the event's own end). */
export function seriesWindow(v: Schedule): DateWindow {
  if (v.recurrence === "none" || !v.recurrenceUntil) return { from: v.startsAt, to: v.endsAt };
  const lastEnd = torontoMidnight(addDays(v.recurrenceUntil, 1)).getTime() + (v.endsAt.getTime() - v.startsAt.getTime());
  return { from: v.startsAt, to: new Date(lastEnd) };
}

/** "Repeats weekly until June 30, 2027", or null for a one-off. */
export function describeRepeat(recurrence: "none" | "weekly" | "monthly", until: string | null): string | null {
  if (recurrence === "none") return null;
  const end = until ? ` until ${MONTH_DAY_YEAR.format(utcDate(until))}` : "";
  return `Repeats ${recurrence}${end}`;
}
