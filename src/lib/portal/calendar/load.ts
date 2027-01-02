import "server-only";
import { unstable_rethrow } from "next/navigation";
import {
  type DetailRaw,
  type EventDetail,
  type EventRowWithSummary,
  type FormSetup,
  type LocationOption,
  type MonthScreen,
  type Option,
  type QueueEntry,
  buildDetail,
  buildMonthScreen,
  buildQueue,
  initialFields,
  lookupsOf,
} from "./screen";
import { type CalendarCaller, calendarCaller, logCalendarFailure } from "./session";
import { buildEventIcs, calendarCopyFromRow, icsFilename } from "./add-to-calendar";
import { portalEnv } from "../env";
import { CALENDAR_EVENT_COLUMNS, type CalendarEventRow, type CalendarFilters, gridWindow, seriesWindow } from "./view";
import { seriesReachingFilter } from "./series-filter";
import { readBirthdayPeople } from "../birthdays/people";
import { type MonthExport, buildMonthExport, monthWindow } from "./month-export";

export type CalendarLoad<T> =
  | { kind: "ok"; data: T }
  | { kind: "signed_out" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "error" };

/** Far more series than a church calendar holds; expansion is capped separately. */
const SERIES_LIMIT = 1000;

type Outcome = { error: unknown };

/** Runs the reads as the caller and fails closed on any error. */
async function calendarLoad<T>(
  where: string,
  read: (caller: CalendarCaller) => Promise<CalendarLoad<T> | { results: Outcome[]; build: () => CalendarLoad<T> }>,
): Promise<CalendarLoad<T>> {
  try {
    const caller = await calendarCaller();
    if (!caller) return { kind: "signed_out" };
    const out = await read(caller);
    if ("kind" in out) return out;
    const failed = out.results.find((r) => r.error);
    if (failed) {
      logCalendarFailure(`${where} load`, failed.error);
      return { kind: "error" };
    }
    return out.build();
  } catch (err) {
    unstable_rethrow(err);
    logCalendarFailure(`${where} load`, err);
    return { kind: "error" };
  }
}

const ministriesOf = (c: CalendarCaller) =>
  c.supabase.from("ministries").select("id, name").eq("archived", false).order("sort_order").order("name");
const locationsOf = (c: CalendarCaller) => c.supabase.from("locations").select("id, name, bookable").order("name");

/** Series that can reach [from, to): starts before `to`, and repeats or ends after `from`. */
const seriesIn = (c: CalendarCaller, from: Date, to: Date) =>
  c.supabase
    .from("events")
    .select(CALENDAR_EVENT_COLUMNS)
    .lt("starts_at", to.toISOString())
    .or(seriesReachingFilter(from))
    .order("starts_at")
    .limit(SERIES_LIMIT);

export function loadMonth(month: string, now: Date): Promise<CalendarLoad<MonthScreen>> {
  return calendarLoad("month", async (c) => {
    const { from, to } = gridWindow(month);
    const [events, ministries, locations, keyDates, birthdays] = await Promise.all([
      seriesIn(c, from, to),
      ministriesOf(c),
      locationsOf(c),
      c.supabase.from("key_dates").select("date, label, is_blackout").eq("is_blackout", true),
      // Cosmetic: readBirthdayPeople logs its own failures and returns nobody.
      readBirthdayPeople(c.supabase),
    ]);
    return {
      results: [events, ministries, locations, keyDates],
      build: () => ({
        kind: "ok",
        data: buildMonthScreen(
          {
            events: (events.data ?? []) as CalendarEventRow[],
            ministries: ministries.data ?? [],
            locations: (locations.data ?? []) as LocationOption[],
            keyDates: keyDates.data ?? [],
            birthdays,
            leadership: c.leadership,
          },
          month,
          now,
        ),
      }),
    };
  });
}

/** One calendar month (not the grid) for the .ics download and the printable month, read as the caller. */
export function loadMonthExport(month: string, filters: CalendarFilters, now: Date): Promise<CalendarLoad<MonthExport>> {
  return calendarLoad("month export", async (c) => {
    const { from, to } = monthWindow(month);
    const [events, ministries, locations, birthdays] = await Promise.all([
      seriesIn(c, from, to).neq("status", "declined"),
      ministriesOf(c),
      locationsOf(c),
      // Cosmetic: readBirthdayPeople logs its own failures and returns nobody.
      readBirthdayPeople(c.supabase),
    ]);
    return {
      results: [events, ministries, locations],
      build: () => ({
        kind: "ok",
        data: buildMonthExport(
          {
            events: (events.data ?? []) as CalendarEventRow[],
            ministries: ministries.data ?? [],
            locations: (locations.data ?? []) as LocationOption[],
            birthdays,
            siteUrl: siteUrlOrBlank(),
          },
          month,
          filters,
          now,
        ),
      }),
    };
  });
}

/** The "Waiting for approval" queue. Leadership and admins only. */
export function loadQueue(now: Date): Promise<CalendarLoad<QueueEntry[]>> {
  return calendarLoad("queue", async (c) => {
    if (!c.leadership) return { kind: "forbidden" };
    const [events, ministries, locations] = await Promise.all([
      c.supabase
        .from("events")
        .select(CALENDAR_EVENT_COLUMNS)
        .neq("status", "declined")
        .or(seriesReachingFilter(now))
        .order("starts_at")
        .limit(SERIES_LIMIT),
      ministriesOf(c),
      locationsOf(c),
    ]);
    return {
      results: [events, ministries, locations],
      build: () => ({
        kind: "ok",
        data: buildQueue(
          (events.data ?? []) as CalendarEventRow[],
          lookupsOf(ministries.data ?? [], (locations.data ?? []) as LocationOption[]),
          now,
        ),
      }),
    };
  });
}

const ledBy = (c: CalendarCaller) =>
  c.supabase.from("ministry_members").select("ministry_id, role").eq("profile_id", c.uid);

export function loadDetail(id: string, now: Date): Promise<CalendarLoad<EventDetail>> {
  return calendarLoad("event", async (c) => {
    const found = await c.supabase.from("events").select(`${CALENDAR_EVENT_COLUMNS}, public_summary, created_by`).eq("id", id).maybeSingle();
    if (found.error) return { results: [found], build: () => ({ kind: "error" }) };
    if (!found.data) return { kind: "not_found" };
    const row = found.data as DetailRaw["row"];
    const window = seriesWindow({
      startsAt: new Date(row.starts_at),
      endsAt: new Date(row.ends_at),
      recurrence: row.recurrence,
      recurrenceUntil: row.recurrence_until,
    });
    const [others, ministries, locations, members, owner] = await Promise.all([
      seriesIn(c, window.from, window.to).neq("status", "declined"),
      ministriesOf(c),
      locationsOf(c),
      ledBy(c),
      row.owner_id
        ? c.supabase.from("profiles").select("full_name").eq("id", row.owner_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    return {
      results: [others, ministries, locations, members],
      build: () => ({
        kind: "ok",
        data: buildDetail(
          {
            row,
            others: (others.data ?? []) as CalendarEventRow[],
            ownerName: owner.data?.full_name ?? null,
            ministries: ministries.data ?? [],
            locations: (locations.data ?? []) as LocationOption[],
            siteUrl: siteUrlOrBlank(),
          },
          {
            uid: c.uid,
            leadership: c.leadership,
            admin: c.admin,
            leads: (members.data ?? []).filter((m) => m.role === "lead").map((m) => m.ministry_id),
          },
          now,
        ),
      }),
    };
  });
}

/** The portal's address for links back from calendar copies; blank (no link) if unset. */
function siteUrlOrBlank(): string {
  try {
    return portalEnv().siteUrl;
  } catch {
    return "";
  }
}

export type CalendarFile = { filename: string; body: string };

/** One event as a .ics file, read as the signed-in person (RLS decides who sees it). Declined events have none. */
export function loadCalendarFile(id: string, now: Date): Promise<CalendarLoad<CalendarFile>> {
  return calendarLoad("calendar file", async (c) => {
    const found = await c.supabase.from("events").select(CALENDAR_EVENT_COLUMNS).eq("id", id).maybeSingle();
    if (found.error) return { results: [found], build: () => ({ kind: "error" }) };
    const row = found.data as CalendarEventRow | null;
    if (!row || row.status === "declined") return { kind: "not_found" };
    const place = row.location_id
      ? await c.supabase.from("locations").select("name").eq("id", row.location_id).maybeSingle()
      : { data: null, error: null };
    return {
      results: [place],
      build: () => ({
        kind: "ok",
        data: {
          filename: icsFilename(row.title),
          body: buildEventIcs(calendarCopyFromRow(row, place.data?.name ?? null, siteUrlOrBlank()), now),
        },
      }),
    };
  });
}

/** Ministries this person can propose for: all of them for leadership, otherwise their own. */
function selectable(all: Option[], memberOf: string[], leadership: boolean): Option[] {
  return leadership ? all : all.filter((m) => memberOf.includes(m.id));
}

export function loadForm(eventId: string | null): Promise<CalendarLoad<FormSetup>> {
  return calendarLoad("form", async (c) => {
    const [ministries, locations, members, existing] = await Promise.all([
      ministriesOf(c),
      locationsOf(c),
      ledBy(c),
      eventId
        ? c.supabase.from("events").select(`${CALENDAR_EVENT_COLUMNS}, public_summary`).eq("id", eventId).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (eventId && !existing.error && !existing.data) return { kind: "not_found" };
    return {
      results: [ministries, locations, members, existing],
      build: () => {
        const mine = selectable(ministries.data ?? [], (members.data ?? []).map((m) => m.ministry_id), c.leadership);
        const places = (locations.data ?? []) as LocationOption[];
        const bookable = places.find((l) => l.bookable) ?? places[0];
        const row = (existing.data as EventRowWithSummary | null) ?? null;
        return {
          kind: "ok",
          data: {
            eventId,
            ministries: mine,
            allowChurchWide: c.leadership,
            allowLeadershipVisibility: c.leadership,
            allowPublic: c.leadership,
            currentVisibility: row?.visibility ?? null,
            locations: places.map(({ id, name }) => ({ id, name })),
            initial: initialFields(row, { locationId: bookable?.id ?? "", ministryId: mine[0]?.id ?? "" }),
            resetsApproval: row !== null && row.status === "confirmed" && !c.leadership,
          },
        };
      },
    };
  });
}
