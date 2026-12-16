// Pure selection for the portal home. No I/O: load.ts reads the rows.
import { torontoDate } from "../access";
import { type BirthdayPerson, birthdaysOn, safeName } from "../birthdays/dates";
import { expandOccurrences } from "../calendar/occurrences";
import { formatTorontoDate, formatTorontoRange } from "../calendar/format";
import { type MonthTheme, themeFor } from "../calendar/themes";
import type { EventSeries } from "../calendar/types";
import type { ManifestPriority, PlanReviewState, PlanStatus, Tables } from "../database.aliases";
import { type PlanDatesRow, nextPlanDateLine, planLabel, planPath } from "../plans/view";
import { firstName } from "../names";
import type { MoreBySection, WhatsNewItem } from "../seen/sections";
import { type QuickLink, quickLinks } from "./links";

const DAY_MS = 24 * 60 * 60 * 1000;
export const CHURCH_POST_LIMIT = 3;
export const MINISTRY_POST_LIMIT = 5;
export const KEY_DATE_LIMIT = 4;
const CHURCH_WIDE = "Church-wide";

export type RawEvent = Pick<
  Tables<"events">,
  | "id"
  | "title"
  | "starts_at"
  | "ends_at"
  | "all_day"
  | "recurrence"
  | "recurrence_until"
  | "status"
  | "visibility"
  | "ministry_id"
  | "support_teams"
  | "priority"
>;
export type RawPost = Pick<Tables<"posts">, "id" | "title" | "body" | "ministry_id" | "created_at">;
export type RawKeyDate = Pick<Tables<"key_dates">, "id" | "date" | "label" | "is_blackout">;

export type OnlinePerson = { id: string; name: string; avatarSrc: string | null };

export type HomeRaw = {
  events: RawEvent[];
  churchPosts: RawPost[];
  ministryPosts: RawPost[];
  keyDates: RawKeyDate[];
  ministries: { id: string; name: string }[];
  brandFolderId: string | null;
  /** The signed-in person's name, for the greeting. Missing is fine. */
  fullName?: string | null;
  /** Their preferred name, used whole in the greeting. Missing is fine. */
  preferredName?: string | null;
  /** The signed-in person's id, to mark their own birthday. */
  viewerId?: string | null;
  /** Approved people with a shared birthday (readBirthdayPeople). Missing means none. */
  birthdays?: BirthdayPerson[];
  /** What's new since the last visit. Missing means nothing new. */
  whatsNew?: { items: WhatsNewItem[]; more: number; moreBySection?: MoreBySection; latestChange?: { title: string } | null };
  /** Admin viewers only. Missing means none. */
  people?: OnlinePerson[];
  /**
   * The planning ministries the viewer writes for, with their plan rows, and
   * the plan dates. Read only once plans are open to staff; missing means no card.
   */
  myPlans?: { ministryId: string; name: string; round: PlanStatus; reviewState: PlanReviewState; draftSaved?: boolean }[];
  planDates?: PlanDatesRow | null;
};

/** The Home "2027 plan" card: the next plan date and each of the viewer's plans with its label. */
export type HomePlanCard = { dateLine: string; plans: { ministryId: string; name: string; label: string; href: string }[] };

export const PRIORITY_LABELS: Readonly<Record<ManifestPriority, string>> = {
  growth: "Manifest Growth",
  provision: "Manifest Provision",
  impact: "Manifest Impact",
};

export type WeekEvent = {
  key: string;
  title: string;
  when: string;
  ministry: string;
  proposed: boolean;
  priority: string | null;
};
export type HomePost = { id: string; title: string; excerpt: string; date: string; ministry: string };
export type HomeKeyDate = { id: string; date: string; label: string; proposed: boolean; blackout: boolean };
/** One person celebrated today. isViewer marks the signed-in person's own birthday. */
export type HomeBirthday = { id: string; name: string; isViewer: boolean };

export type HomeData = {
  todayLabel: string;
  greeting: string;
  theme: MonthTheme | null;
  events: WeekEvent[];
  churchPosts: HomePost[];
  ministryPosts: HomePost[];
  keyDates: HomeKeyDate[];
  quickLinks: QuickLink[];
  whatsNew: { items: WhatsNewItem[]; more: number; moreBySection?: MoreBySection; latestChange?: { title: string } | null };
  /** Approved people for the Online now row. Empty unless the viewer can administer. */
  people: OnlinePerson[];
  /** Null unless the viewer writes a 2027 plan and plans are open to staff. */
  plan: HomePlanCard | null;
  /** Birthdays celebrated today, by Toronto date. Empty on most days. */
  birthdays: HomeBirthday[];
};

/** Now to now + 7 days. */
export function weekWindow(now: Date): { from: Date; to: Date } {
  return { from: now, to: new Date(now.getTime() + 7 * DAY_MS) };
}

function toSeries(e: RawEvent): EventSeries {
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

/** The next seven days in start order. Status shows as a badge, never as a sort key. Declined never shows. */
export function selectWeekEvents(events: RawEvent[], now: Date, ministryNames: ReadonlyMap<string, string>): WeekEvent[] {
  const { from, to } = weekWindow(now);
  const priorities = new Map(events.map((e) => [e.id, e.priority]));
  return events
    .filter((e) => e.status !== "declined")
    // A seven-day window holds at most one weekly or monthly repeat, so the cap never applies here.
    .flatMap((e) => expandOccurrences(toSeries(e), from, to).occurrences)
    .filter((o) => o.status !== "declined")
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map((o) => {
      const priority = priorities.get(o.eventId) ?? null;
      return {
        key: `${o.eventId}:${o.startsAt.toISOString()}`,
        title: o.title,
        when: formatTorontoRange(o.startsAt, o.endsAt, o.allDay),
        ministry: (o.ministryId && ministryNames.get(o.ministryId)) || CHURCH_WIDE,
        proposed: o.status === "proposed",
        priority: priority ? PRIORITY_LABELS[priority] : null,
      };
    });
}

const DAY_FORMAT = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const STAMP_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "long",
  day: "numeric",
  year: "numeric",
  timeZone: "America/Toronto",
});

/** "2027-01-31" -> "January 31, 2027". Date-only, read as UTC so it never shifts a day. */
function formatDay(day: string): string {
  return DAY_FORMAT.format(new Date(`${day.slice(0, 10)}T00:00:00Z`));
}

/** Key dates from `today` (YYYY-MM-DD, Toronto) on, soonest first. */
export function upcomingKeyDates(rows: RawKeyDate[], today: string, limit = KEY_DATE_LIMIT): HomeKeyDate[] {
  return rows
    .filter((r) => r.date.slice(0, 10) >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label))
    .slice(0, limit)
    .map((r) => ({ id: r.id, date: formatDay(r.date), ...splitProposed(r.label), blackout: r.is_blackout }));
}

const PROPOSED_SUFFIX = /\s*\(proposed\)\s*$/i;

/** "All-staff meeting (proposed)" shows as "All-staff meeting" plus the Proposed pill. */
function splitProposed(label: string): { label: string; proposed: boolean } {
  return PROPOSED_SUFFIX.test(label)
    ? { label: label.replace(PROPOSED_SUFFIX, ""), proposed: true }
    : { label, proposed: false };
}

const HOUR_FORMAT = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", hour: "numeric", hourCycle: "h23" });

/**
 * "Good morning, Keisha" by the Toronto hour: morning to noon, afternoon to 5 PM,
 * then evening. The whole preferred name when there is one, else the first name.
 */
export function greetingFor(now: Date, fullName: string | null | undefined, preferredName?: string | null): string {
  const hour = Number(HOUR_FORMAT.format(now));
  const part = hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening";
  const name = (preferredName ? safeName(preferredName) : "") || (fullName ? firstName(fullName) : null);
  return name ? `Good ${part}, ${name}` : `Good ${part}`;
}

/**
 * Today's birthdays by Toronto date, with the viewer's own marked. The name is the
 * preferred name when there is one, else the first name (as in the greeting), never
 * the full legal name. Blank when neither gives a word; the card then drops the name.
 */
export function todaysBirthdays(people: readonly BirthdayPerson[], viewerId: string | null | undefined, now: Date): HomeBirthday[] {
  return birthdaysOn(torontoDate(now.getTime()), people).map((p) => ({
    id: p.id,
    name: (p.preferredName ? safeName(p.preferredName) : "") || firstName(p.fullName) || "",
    isViewer: p.id === viewerId,
  }));
}

/** Post body as one plain line: link text kept, simple formatting marks removed. */
export function plainExcerpt(body: string, max = 160): string {
  const plain = body
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[*_#>`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function toPosts(rows: RawPost[], limit: number, names: ReadonlyMap<string, string>): HomePost[] {
  return [...rows]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit)
    .map((p) => ({
      id: p.id,
      title: p.title,
      excerpt: plainExcerpt(p.body),
      date: STAMP_FORMAT.format(new Date(p.created_at)),
      ministry: (p.ministry_id && names.get(p.ministry_id)) || CHURCH_WIDE,
    }));
}

const TODAY_FORMAT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** The "2027 plan" card, or null when the viewer writes no plan. */
export function planCard(raw: Pick<HomeRaw, "myPlans" | "planDates">, now: Date): HomePlanCard | null {
  const plans = raw.myPlans ?? [];
  if (plans.length === 0) return null;
  return {
    dateLine: nextPlanDateLine(raw.planDates ?? null, now),
    plans: [...plans]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => ({ ministryId: p.ministryId, name: p.name, label: planLabel(p.round, p.reviewState, p.draftSaved ?? false), href: planPath(p.ministryId) })),
  };
}

/** Everything the home view shows, from the raw rows. */
export function buildHome(raw: HomeRaw, now: Date): HomeData {
  const names = new Map(raw.ministries.map((m) => [m.id, m.name]));
  return {
    todayLabel: formatTorontoDate(now),
    greeting: greetingFor(now, raw.fullName, raw.preferredName),
    theme: themeFor(now),
    events: selectWeekEvents(raw.events, now, names),
    churchPosts: toPosts(raw.churchPosts, CHURCH_POST_LIMIT, names),
    ministryPosts: toPosts(raw.ministryPosts, MINISTRY_POST_LIMIT, names),
    keyDates: upcomingKeyDates(raw.keyDates, TODAY_FORMAT.format(now)),
    quickLinks: quickLinks({ brandFolderId: raw.brandFolderId }),
    whatsNew: raw.whatsNew ?? { items: [], more: 0 },
    people: raw.people ?? [],
    plan: planCard(raw, now),
    birthdays: todaysBirthdays(raw.birthdays ?? [], raw.viewerId, now),
  };
}
