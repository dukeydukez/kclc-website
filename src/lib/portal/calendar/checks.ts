import "server-only";
import { findBlackoutHits, type BlackoutCheck } from "./blackouts";
import { findClashes, type ClashCheck } from "./clashes";
import { needsLeadTimeFlag } from "./lead-time";
import type { EventValues } from "./schema";
import type { CalendarCaller } from "./session";
import type { EventSeries } from "./types";
import { CALENDAR_EVENT_COLUMNS, type CalendarEventRow, seriesWindow, toSeries } from "./view";
import { seriesReachingFilter } from "./series-filter";

/** More rows than this means the read may be partial: the clash check is then incomplete. */
const EXISTING_LIMIT = 1000;

export type EventChecks = { clashCheck: ClashCheck; blackout: BlackoutCheck; leadTime: boolean };

/**
 * Clashes, blackout hits and the lead-time flag for a candidate, read as the
 * caller (RLS applies: staff can't see leadership-only bookings). Throws on a
 * read failure so the caller can fail closed.
 */
export async function runEventChecks(caller: CalendarCaller, v: EventValues, eventId: string | null): Promise<EventChecks> {
  const window = seriesWindow(v);
  const [locations, keyDates] = await Promise.all([
    caller.supabase.from("locations").select("id, name, bookable"),
    caller.supabase.from("key_dates").select("date, label, is_blackout").eq("is_blackout", true),
  ]);
  if (locations.error) throw locations.error;
  if (keyDates.error) throw keyDates.error;

  const lookups = {
    ministries: new Map<string, string>(),
    locations: new Map((locations.data ?? []).map((l) => [l.id, { name: l.name, bookable: l.bookable }])),
  };
  const bookableIds = (locations.data ?? []).filter((l) => l.bookable).map((l) => l.id);
  const candidate: EventSeries = {
    id: eventId ?? "candidate",
    title: v.title,
    startsAt: v.startsAt,
    endsAt: v.endsAt,
    allDay: v.allDay,
    recurrence: v.recurrence,
    recurrenceUntil: v.recurrenceUntil,
    locationBookable: bookableIds.includes(v.locationId),
    status: "proposed",
    visibility: v.visibility,
    ministryId: v.ministryId,
    supportTeams: v.supportTeams,
  };

  let clashCheck: ClashCheck = { clashes: [], truncated: false };
  if (candidate.locationBookable) {
    const existing = await caller.supabase
      .from("events")
      .select(CALENDAR_EVENT_COLUMNS)
      .neq("status", "declined")
      .in("location_id", bookableIds)
      .lt("starts_at", window.to.toISOString())
      .or(seriesReachingFilter(window.from))
      .limit(EXISTING_LIMIT);
    if (existing.error) throw existing.error;
    const rows = (existing.data ?? []) as CalendarEventRow[];
    const found = findClashes(candidate, rows.map((r) => toSeries(r, lookups)), window);
    clashCheck = { ...found, truncated: found.truncated || rows.length >= EXISTING_LIMIT };
  }

  const blackout = findBlackoutHits(
    candidate,
    (keyDates.data ?? []).map((k) => ({ date: k.date, label: k.label, isBlackout: k.is_blackout })),
  );
  return { clashCheck, blackout, leadTime: needsLeadTimeFlag(candidate, new Date()) };
}
