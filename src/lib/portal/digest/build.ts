// Pure selection for the weekly digest: what one person gets this week. The
// live reads use the service role, so nothing here trusts them to have
// filtered: confirmed only, leadership-only events for leadership only, and a
// Prayer & Needs thread is only ever counted, never named.
import { formatTorontoRange } from "../calendar/format";
import { overlaps } from "../calendar/occurrences";
import { themeFor } from "../calendar/themes";
import type { KeyDate, Occurrence } from "../calendar/types";
import { DAY_MS, localDateString, torontoMidnight } from "../calendar/zone";
import type { ForumCategory } from "../database.aliases";
import type { PortalEmail } from "../email/templates";
import { categoryInfo } from "../forum/categories";
import { type DigestView, renderDigest } from "./template";

export const EVENT_LIMIT = 15;
export const UPDATE_LIMIT = 8;
export const THREAD_LIMIT = 6;
const CHURCH_WIDE = "Church-wide";
const LEADERSHIP_ONLY = "Leadership only";

/**
 * The labels under an event, as separate parts so a ministry name that holds a dot stays whole:
 * its ministry, whether it's leadership only (like the calendar's badge), then its Manifest priority.
 */
const eventLabels = (e: DigestEvent): string[] => [
  ...(e.visibility === "leadership" ? (e.ministryName ? [e.ministryName, LEADERSHIP_ONLY] : [LEADERSHIP_ONLY]) : [e.ministryName ?? CHURCH_WIDE]),
  ...(e.priority ? [e.priority] : []),
];

/** `priority` is the Manifest priority label ("Manifest Growth"), when the event has one. */
export type DigestEvent = Occurrence & { ministryName: string | null; priority?: string | null };
export type DigestUpdate = { id: string; title: string; ministryName: string | null; createdAt: Date };
export type DigestThread = { id: string; title: string; category: ForumCategory; createdAt: Date };

export type DigestData = {
  weekStart: string;
  from: Date;
  to: Date;
  events: DigestEvent[];
  keyDates: KeyDate[];
  updates: DigestUpdate[];
  threads: DigestThread[];
  pendingApprovals: number;
};

export type DigestRecipient = { email: string; name: string; leadership: boolean };

/** Toronto midnight seven days before the week starts: "the last 7 days" as of Monday morning. */
export function digestSince(weekStart: string): Date {
  return torontoMidnight(localDateString(Date.parse(`${weekStart}T00:00:00Z`) - 7 * DAY_MS));
}

function addDays(date: string, days: number): string {
  return localDateString(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS);
}

const newestFirst = (a: { createdAt: Date }, b: { createdAt: Date }) => b.createdAt.getTime() - a.createdAt.getTime();

function selectEvents(data: DigestData, leadership: boolean): DigestEvent[] {
  return data.events
    .filter((e) => e.status === "confirmed")
    .filter((e) => e.visibility !== "leadership" || leadership)
    .filter((e) => overlaps(e.startsAt, e.endsAt, data.from, data.to))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

/** The digest view for one person, or null when there's nothing to tell them. */
export function selectDigest(data: DigestData, recipient: DigestRecipient): DigestView | null {
  const since = digestSince(data.weekStart).getTime();
  const recent = <T extends { createdAt: Date }>(items: T[]) => items.filter((i) => i.createdAt.getTime() >= since).sort(newestFirst);

  const events = selectEvents(data, recipient.leadership);
  const weekEnd = addDays(data.weekStart, 7);
  const keyDates = data.keyDates
    .filter((k) => k.date >= data.weekStart && k.date < weekEnd)
    .sort((a, b) => a.date.localeCompare(b.date));
  const updates = recent(data.updates);
  const ordered = [...updates.filter((u) => u.ministryName === null), ...updates.filter((u) => u.ministryName !== null)];
  const threads = recent(data.threads);
  const named = threads.filter((t) => t.category !== "prayer");
  const prayerCount = threads.length - named.length;
  const pendingApprovals = recipient.leadership && data.pendingApprovals > 0 ? data.pendingApprovals : null;

  if (events.length + keyDates.length + ordered.length + threads.length === 0 && pendingApprovals === null) return null;

  return {
    weekStart: data.weekStart,
    name: recipient.name,
    events: events.slice(0, EVENT_LIMIT).map((e) => ({
      eventId: e.eventId,
      title: e.title,
      when: formatTorontoRange(e.startsAt, e.endsAt, e.allDay),
      labels: eventLabels(e),
    })),
    moreEvents: Math.max(0, events.length - EVENT_LIMIT),
    keyDates,
    updates: ordered.slice(0, UPDATE_LIMIT).map((u) => ({ id: u.id, title: u.title, ministry: u.ministryName ?? CHURCH_WIDE })),
    threads: named.slice(0, THREAD_LIMIT).map((t) => ({ id: t.id, title: t.title, category: categoryInfo(t.category).label })),
    prayerCount,
    pendingApprovals,
    theme: themeFor(data.from),
  };
}

/** One person's weekly digest email, or null when their week is empty. */
export function buildDigest(data: DigestData, recipient: DigestRecipient, siteUrl: string): PortalEmail | null {
  const view = selectDigest(data, recipient);
  return view ? renderDigest(view, siteUrl) : null;
}
