// "Export this month": the pure shaping behind the month .ics download and the
// printable month. Both read the calendar month itself in Toronto (the 1st at
// midnight to the next 1st), not the six-week grid, and apply the same filters
// as the month screen. Declined events are never exported.
import { type BirthdayPerson, birthdayOccurrences } from "../birthdays/dates";
import { type AllDayEntry, buildIcs, type FeedOccurrence } from "./ics";
import { expandOccurrences } from "./occurrences";
import { SUPPORT_TEAMS, SUPPORT_TEAM_LABELS } from "./schema";
import { type CalendarBirthday, type LocationOption, type Option, lookupsOf } from "./screen";
import type { DateWindow, EventStatus, EventVisibility, Occurrence, SupportTeam } from "./types";
import {
  type CalendarEventRow,
  type CalendarFilters,
  type GridDay,
  CHURCH_WIDE,
  CHURCH_WIDE_FILTER,
  buildItems,
  dayLabel,
  filterItems,
  monthGrid,
  monthLabel,
  parseMonth,
  shiftMonth,
  toSeries,
} from "./view";
import { TORONTO, torontoDateString, torontoMidnight } from "./zone";
import { formatTorontoTime } from "./format";

/** Query names shared by the header control, the .ics route and the print page. */
const PARAM = { ministry: "ministry", location: "location", team: "team", status: "status" } as const;
/** Only these statuses can be exported; declined never is. */
const EXPORT_STATUSES: readonly EventStatus[] = ["proposed", "confirmed"];

type Params = Record<string, string | string[] | undefined>;

export type ExportEvent = {
  key: string;
  eventId: string;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  /** The month's days it prints under: every covered day for all-day events, else the start day (the 1st if it began last month). */
  days: string[];
  /** "All day" or "7:00 PM". */
  time: string;
  /** The grid's shorter time: "All day", "6 AM", "7:30 PM", or "From Dec 31" for a timed event that began last month. */
  gridTime: string;
  /** A timed event that started before the month: first in its cell, marked "From Dec 31". */
  carriedIn: boolean;
  /** "7:00 PM – 9:00 PM", or a multi-day event's dates, for the agenda. */
  range: string;
  /**
   * An all-day event covering more than one day. It stays out of the grid's
   * cells (the "Running this month" band lists it) and prints once in the
   * agenda, on its first day inside the month.
   */
  multiDay: boolean;
  /** "January 4 – 10", "January 30 – February 2", "December 1, 2026 – March 31, 2027"; the single date otherwise. */
  span: string;
  status: EventStatus;
  visibility: EventVisibility;
  leadershipOnly: boolean;
  ministryId: string | null;
  ministryName: string;
  locationName: string | null;
  notes: string | null;
  url: string | null;
};

export type MonthExport = {
  month: string;
  label: string;
  weeks: GridDay[][];
  events: ExportEvent[];
  birthdays: CalendarBirthday[];
  /** The filters that narrowed the events, in words ("Youth", "Media support"); empty when none. */
  filterLabels: string[];
};

export type MonthExportRaw = {
  events: CalendarEventRow[];
  ministries: Option[];
  locations: LocationOption[];
  birthdays?: readonly BirthdayPerson[];
  siteUrl: string;
};

export type AgendaDay = { date: string; label: string; events: ExportEvent[]; birthdays: CalendarBirthday[] };

/** Toronto midnight on the 1st to Toronto midnight on the next month's 1st. */
export function monthWindow(month: string): DateWindow {
  return { from: torontoMidnight(`${month}-01`), to: torontoMidnight(`${shiftMonth(month, 1)}-01`) };
}

/** The asked-for month, the current Toronto month when none is given, or null for anything malformed. */
export function parseExportMonth(value: string | string[] | undefined, now: Date): string | null {
  if (value === undefined) return parseMonth(undefined, now);
  if (typeof value !== "string") return null;
  return parseMonth(value, now) === value ? value : null;
}

const one = (v: string | string[] | undefined) => (typeof v === "string" && v ? v : undefined);
// Any hex UUID shape: seeded ids aren't always RFC 4122 versions, which z.uuid() would refuse.
const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: string) => UUID_SHAPE.test(v);

/** The screen's filters from the query. Anything unknown is dropped, and so is status=declined. */
export function parseExportFilters(params: Params): CalendarFilters {
  const ministry = one(params[PARAM.ministry]);
  const location = one(params[PARAM.location]);
  const team = one(params[PARAM.team]);
  const status = one(params[PARAM.status]);
  return {
    ...(ministry && (ministry === CHURCH_WIDE_FILTER || isUuid(ministry)) ? { ministryId: ministry } : {}),
    ...(location && isUuid(location) ? { locationId: location } : {}),
    ...(team && (SUPPORT_TEAMS as readonly string[]).includes(team) ? { supportTeam: team } : {}),
    ...(status && (EXPORT_STATUSES as readonly string[]).includes(status) ? { status } : {}),
  };
}

export type CalendarView = "month" | "agenda";

/** The tab from the query, when it's one the exports can return to. */
export function parseExportView(value: string | string[] | undefined): CalendarView | undefined {
  return value === "month" || value === "agenda" ? value : undefined;
}

/** "view=agenda&month=2027-01&ministry=…": what the export links and the way back carry. */
export function exportQuery(month: string, f: CalendarFilters, view?: CalendarView): string {
  const entries: [string, string | undefined][] = [
    ["view", view],
    ["month", month],
    [PARAM.ministry, f.ministryId],
    [PARAM.location, f.locationId],
    [PARAM.team, f.supportTeam],
    [PARAM.status, f.status],
  ];
  return new URLSearchParams(entries.filter((e): e is [string, string] => Boolean(e[1]))).toString();
}

const SHORT_DATE = new Intl.DateTimeFormat("en-US", { timeZone: TORONTO, month: "long", day: "numeric", year: "numeric" });

/** "7:00 PM – 9:00 PM"; dates appear only where the event leaves its start day or began last month. */
/** The house print time: "6 AM", "12 PM", "7:30 PM". */
export const shortTime = (d: Date) => formatTorontoTime(d).replace(":00 ", " ");

function rangeOf(o: Occurrence, month: string): string {
  const startDay = torontoDateString(o.startsAt);
  const lastDay = torontoDateString(new Date(o.endsAt.getTime() - 1));
  const opening = startDay.startsWith(month) ? shortTime(o.startsAt) : `${SHORT_DATE.format(o.startsAt)}, ${shortTime(o.startsAt)}`;
  const endsSameDay = lastDay === startDay;
  const closing = endsSameDay ? shortTime(o.endsAt) : `${shortTime(o.endsAt)} on ${SHORT_DATE.format(o.endsAt)}`;
  return `${opening} – ${closing}`;
}

const FULL_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", day: "numeric", year: "numeric" });
const MONTH_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", day: "numeric" });
const SHORT_MONTH_DAY = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const utc = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

/** Two YYYY-MM-DD dates as one short range; the year shows only when the range leaves its year. */
export function spanLabel(first: string, last: string): string {
  if (first === last) return FULL_DAY.format(utc(first));
  if (first.slice(0, 4) !== last.slice(0, 4)) return `${FULL_DAY.format(utc(first))} – ${FULL_DAY.format(utc(last))}`;
  if (first.slice(0, 7) === last.slice(0, 7)) return `${MONTH_DAY.format(utc(first))} – ${Number(last.slice(8))}`;
  return `${MONTH_DAY.format(utc(first))} – ${MONTH_DAY.format(utc(last))}`;
}

function daysIn(dayKeys: readonly string[], month: string): string[] {
  const inside = dayKeys.filter((d) => d.startsWith(month));
  return inside.length > 0 ? inside : [`${month}-01`];
}

/** The month's events (filtered like the screen, never declined) and birthdays, ready to print or download. */
export function buildMonthExport(raw: MonthExportRaw, month: string, filters: CalendarFilters, now: Date): MonthExport {
  const window = monthWindow(month);
  const lookups = lookupsOf(raw.ministries, raw.locations);
  const safe: CalendarFilters = { ...filters, status: filters.status && EXPORT_STATUSES.includes(filters.status as EventStatus) ? filters.status : undefined };
  const rows = new Map(raw.events.map((r) => [r.id, r]));
  // Keyed as buildItems keys its items, to find each item's end and all-day flag.
  const occurrences = new Map<string, Occurrence>(
    raw.events.flatMap((r) =>
      expandOccurrences(toSeries(r, lookups), window.from, window.to).occurrences.map((o): [string, Occurrence] => [`${o.eventId}:${o.startsAt.toISOString()}`, o]),
    ),
  );
  const site = raw.siteUrl.replace(/\/+$/, "");
  const events = filterItems(buildItems(raw.events, window, lookups, now), safe).flatMap((item): ExportEvent[] => {
    const o = occurrences.get(item.key);
    const r = rows.get(item.eventId);
    if (!o || !r) return [];
    const first = torontoDateString(o.startsAt);
    const last = torontoDateString(new Date(o.endsAt.getTime() - 1));
    const multiDay = o.allDay && last > first;
    const carriedIn = !o.allDay && first < `${month}-01`;
    const span = spanLabel(first, last);
    return [
      {
        key: item.key,
        eventId: item.eventId,
        title: item.title,
        startsAt: item.startsAt,
        endsAt: o.endsAt.toISOString(),
        allDay: o.allDay,
        days: multiDay ? daysIn(item.dayKeys, month).slice(0, 1) : daysIn(item.dayKeys, month),
        time: item.time,
        gridTime: o.allDay ? "All day" : carriedIn ? `From ${SHORT_MONTH_DAY.format(utc(first))}` : item.time.replace(":00 ", " "),
        carriedIn,
        range: multiDay ? span : o.allDay ? "All day" : rangeOf(o, month),
        multiDay,
        span,
        status: item.status,
        visibility: o.visibility,
        leadershipOnly: item.leadershipOnly,
        ministryId: item.ministryId,
        ministryName: item.ministryName,
        locationName: item.locationName,
        notes: r.notes?.trim() ? r.notes : null,
        url: site ? `${site}/portal/calendar/${item.eventId}` : null,
      },
    ];
  });
  const lastDay = torontoDateString(new Date(window.to.getTime() - 1));
  return {
    month,
    label: monthLabel(month),
    weeks: monthGrid(month, now),
    events,
    birthdays: birthdayOccurrences(raw.birthdays ?? [], `${month}-01`, lastDay).map(({ key, date, title }) => ({ key, date, title })),
    filterLabels: filterLabels(safe, raw),
  };
}

const STATUS_LABELS: Readonly<Record<string, string>> = { proposed: "Proposed only", confirmed: "Confirmed only" };

function filterLabels(f: CalendarFilters, raw: MonthExportRaw): string[] {
  const ministry = f.ministryId === CHURCH_WIDE_FILTER ? CHURCH_WIDE : raw.ministries.find((m) => m.id === f.ministryId)?.name;
  const location = raw.locations.find((l) => l.id === f.locationId)?.name;
  const team = f.supportTeam ? `${SUPPORT_TEAM_LABELS[f.supportTeam as SupportTeam]} support` : undefined;
  return [f.ministryId ? (ministry ?? "One ministry") : undefined, f.locationId ? (location ?? "One location") : undefined, team, f.status ? STATUS_LABELS[f.status] : undefined].filter(
    (l): l is string => Boolean(l),
  );
}

// Carried in from last month, then all-day, then by start time.
const byDayOrder = (a: ExportEvent, b: ExportEvent) =>
  Number(b.carriedIn) - Number(a.carriedIn) ||
  Number(b.allDay) - Number(a.allDay) || a.startsAt.localeCompare(b.startsAt) || a.title.localeCompare(b.title);

const onDay = (events: readonly ExportEvent[], date: string) => events.filter((e) => e.days.includes(date)).sort(byDayOrder);

/** One day's cell in the grid: all-day first, then by start time. Multi-day events live in the band instead. */
export function gridDayEvents(events: readonly ExportEvent[], date: string): ExportEvent[] {
  return onDay(events.filter((e) => !e.multiDay), date);
}

/** Multi-day all-day events for the "Running this month" band, in start order. */
export function runningEvents(exp: MonthExport): ExportEvent[] {
  return exp.events.filter((e) => e.multiDay);
}

/** Every day of the month with an event or a birthday, in date order. */
export function agendaDays(exp: MonthExport): AgendaDay[] {
  const dates = [...new Set([...exp.events.flatMap((e) => e.days), ...exp.birthdays.map((b) => b.date)])].sort();
  return dates.map((date) => ({
    date,
    label: dayLabel(date),
    events: onDay(exp.events, date),
    birthdays: exp.birthdays.filter((b) => b.date === date),
  }));
}

/** kclc-calendar-2027-01.ics */
export function monthIcsFilename(month: string): string {
  return `kclc-calendar-${month}.ics`;
}

/**
 * The month as one .ics file to import once. UIDs match the private feed's, so
 * re-importing doesn't duplicate unchanged events. Leadership-only events are
 * marked in the title and CLASS:CONFIDENTIAL, since a file can be forwarded.
 */
export function monthIcs(exp: MonthExport, now: Date): string {
  const events: FeedOccurrence[] = exp.events.map((e) => ({
    eventId: e.eventId,
    title: e.title,
    startsAt: new Date(e.startsAt),
    endsAt: new Date(e.endsAt),
    allDay: e.allDay,
    status: e.status,
    visibility: e.visibility,
    ministryId: e.ministryId,
    description: e.notes,
    location: e.locationName,
    url: e.url,
    confidential: e.leadershipOnly,
  }));
  // A phone calendar has no legend or cake mark, so the entry says what it is (as the feed does).
  const birthdays: AllDayEntry[] = exp.birthdays.map((b) => ({ uid: b.key, date: b.date, title: `Happy Birthday, ${b.title}` }));
  return buildIcs(events, "", now, birthdays, { subscription: false });
}
