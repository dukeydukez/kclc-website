// The private .ics feed, without I/O: the route passes in reads made with the
// service role, so every access rule the database would apply is applied here.
//   * The token must exist and its owner must be approved right now.
//   * Leadership events only when the owner is admin or leadership right now.
//   * Declined events never; proposed ones get a "(Proposed)" prefix in ics.ts.
//   * The feed's ministry filter, when set, keeps church-wide events too.
// Ministry membership doesn't narrow what an approved person reads (events_select
// is "approved, and leadership-only for leadership"), so the feed doesn't either.
//   * Staff birthdays only when the owner switched them on (include_birthdays),
//     read after every check above passes. They're cosmetic: a failed read
//     serves the feed without them.
import { type BirthdayPerson, birthdayOccurrences } from "../birthdays/dates";
import type { AccountStatus, ChurchRole, Tables } from "../database.aliases";
import { logPortalFailure } from "../log";
import { type AllDayEntry, buildIcs, type FeedOccurrence } from "./ics";
import { expandOccurrences } from "./occurrences";
import type { DateWindow, EventSeries, Occurrence } from "./types";
import { DAY_MS, torontoDateString } from "./zone";

export const FEED_DAYS_BACK = 30;
export const FEED_MONTHS_FORWARD = 12;
export const FEED_CACHE = "private, max-age=900";
export const FEED_CALENDAR_NAME = "KCLC staff calendar";
const TOKEN = /^[A-Za-z0-9_-]{43,128}$/;
const LEADERSHIP_ROLES: readonly ChurchRole[] = ["super_admin", "admin", "leadership"];

export type FeedEventRow = Pick<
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
>;

export const FEED_EVENT_COLUMNS =
  "id, title, notes, starts_at, ends_at, all_day, recurrence, recurrence_until, status, visibility, ministry_id, location_id, support_teams";

/** The staff birthday columns (BIRTHDAY_COLUMNS in birthdays/people.ts): never birth_year. */
export const FEED_BIRTHDAY_COLUMNS = "id, full_name, preferred_name, birthday_month, birthday_day, status";

export type FeedOwner = { status: AccountStatus; churchRole: ChurchRole; mfaRequiredFrom: string | null };

/**
 * Mirrors portal.mfa_satisfied(): leadership and admins on or past their
 * two-step date must have two-step sign-in. A feed has no session, so a
 * verified TOTP factor stands in for aal2; without one the app shows them
 * nothing, and neither does the feed.
 */
export function ownerNeedsTotp(owner: FeedOwner, now: Date): boolean {
  if (!LEADERSHIP_ROLES.includes(owner.churchRole)) return false;
  // A missing date means due now, as in portal.mfa_satisfied().
  return owner.mfaRequiredFrom === null || owner.mfaRequiredFrom <= torontoDateString(now);
}

export type FeedDeps = {
  findFeed: (token: string) => Promise<{ profileId: string; ministryIds: string[] | null; includeBirthdays: boolean } | null>;
  findOwner: (profileId: string) => Promise<FeedOwner | null>;
  /** True when the person has a verified TOTP factor. Throws if the lookup fails. */
  hasVerifiedTotp: (profileId: string) => Promise<boolean>;
  /** Non-declined series that can reach the window. */
  loadEvents: (window: DateWindow) => Promise<FeedEventRow[]>;
  loadLocations: () => Promise<{ id: string; name: string }[]>;
  /** Approved people with a shared birthday. Called only when the feed includes birthdays. */
  loadBirthdays: () => Promise<BirthdayPerson[]>;
  siteUrl: string;
};

export type FeedResponse = { status: number; headers: Record<string, string>; body: string };

/** The token from the path segment, with or without ".ics", or null when malformed. */
export function parseFeedToken(segment: string): string | null {
  const token = segment.endsWith(".ics") ? segment.slice(0, -4) : segment;
  return TOKEN.test(token) ? token : null;
}

/** 30 days back to 12 months forward. */
export function feedWindow(now: Date): DateWindow {
  const to = new Date(now.getTime());
  to.setUTCMonth(to.getUTCMonth() + FEED_MONTHS_FORWARD);
  return { from: new Date(now.getTime() - FEED_DAYS_BACK * DAY_MS), to };
}

/**
 * Drops declined events, drops leadership events for anyone below leadership,
 * and applies the ministry filter when it has entries (church-wide stays).
 */
export function filterFeedEvents<T extends Occurrence>(
  events: readonly T[],
  viewerIsLeadership: boolean,
  ministryIds: readonly string[] | null,
): T[] {
  const filter = ministryIds && ministryIds.length > 0 ? new Set(ministryIds) : null;
  return events.filter(
    (o) =>
      o.status !== "declined" &&
      (viewerIsLeadership || o.visibility !== "leadership") &&
      (filter === null || o.ministryId === null || filter.has(o.ministryId)),
  );
}

const notFound = (): FeedResponse => ({
  status: 404,
  headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  body: "Not found",
});

function toSeries(e: FeedEventRow): EventSeries {
  return {
    id: e.id,
    title: e.title,
    startsAt: new Date(e.starts_at),
    endsAt: new Date(e.ends_at),
    allDay: e.all_day,
    recurrence: e.recurrence,
    recurrenceUntil: e.recurrence_until,
    locationBookable: false,
    status: e.status,
    visibility: e.visibility,
    ministryId: e.ministry_id,
    supportTeams: e.support_teams,
  };
}

function occurrencesOf(rows: FeedEventRow[], window: DateWindow, locations: Map<string, string>, siteUrl: string): FeedOccurrence[] {
  return rows
    .flatMap((row) =>
      expandOccurrences(toSeries(row), window.from, window.to).occurrences.map((o) => ({
        ...o,
        description: row.notes,
        location: row.location_id ? (locations.get(row.location_id) ?? null) : null,
        url: siteUrl ? `${siteUrl}/portal/calendar/${row.id}` : null,
      })),
    )
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

/** Birthdays in the feed window as all-day entries; none, with a log, if the read fails. */
async function birthdayEntries(deps: FeedDeps, window: DateWindow): Promise<AllDayEntry[]> {
  try {
    const people = await deps.loadBirthdays();
    return birthdayOccurrences(people, torontoDateString(window.from), torontoDateString(window.to)).map((o) => ({
      uid: o.key,
      date: o.date,
      // A phone calendar has no legend or cake mark, so the entry says what it is.
      title: `Happy Birthday, ${o.title}`,
    }));
  } catch (err) {
    logPortalFailure("feed birthday read", err);
    return [];
  }
}

/** The whole feed request: 404 for unknown tokens, owners who aren't approved, or owners short of two-step. */
export async function feedResponse(segment: string, deps: FeedDeps, now: Date = new Date()): Promise<FeedResponse> {
  const token = parseFeedToken(segment);
  if (!token) return notFound();
  try {
    const feed = await deps.findFeed(token);
    if (!feed) return notFound();
    const owner = await deps.findOwner(feed.profileId);
    if (!owner || owner.status !== "approved") return notFound();
    if (ownerNeedsTotp(owner, now) && !(await deps.hasVerifiedTotp(feed.profileId))) return notFound();

    const window = feedWindow(now);
    const [rows, locations, birthdays] = await Promise.all([
      deps.loadEvents(window),
      deps.loadLocations(),
      feed.includeBirthdays ? birthdayEntries(deps, window) : Promise.resolve([]),
    ]);
    const names = new Map(locations.map((l) => [l.id, l.name]));
    const site = deps.siteUrl.replace(/\/+$/, "");
    const visible = filterFeedEvents(occurrencesOf(rows, window, names, site), LEADERSHIP_ROLES.includes(owner.churchRole), feed.ministryIds);
    return {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Cache-Control": FEED_CACHE,
        "X-Robots-Tag": "noindex, nofollow",
      },
      body: buildIcs(visible, FEED_CALENDAR_NAME, now, birthdays),
    };
  } catch (err) {
    console.error("[portal feed] build failed", err instanceof Error ? err.name : "unknown");
    return { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }, body: "Unavailable" };
  }
}
