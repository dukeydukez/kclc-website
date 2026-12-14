import { DAY_MS } from "../calendar/zone";

export const SECTIONS = ["updates", "calendar", "forum"] as const;
export type Section = (typeof SECTIONS)[number];

/** Every section whose visits are tracked: the database-backed ones plus the What's new page. */
export const SEEN_SECTIONS = ["updates", "calendar", "forum", "changes"] as const;
export type SeenSection = (typeof SEEN_SECTIONS)[number];

export type UnreadFlags = Readonly<Record<SeenSection, boolean>>;
export const NO_UNREAD: UnreadFlags = { updates: false, calendar: false, forum: false, changes: false };

export const FIRST_VISIT_LOOKBACK_MS = 14 * DAY_MS;
export const WHATS_NEW_LIMIT = 8;

/** The calendar page's own "new since your last visit" panel. */
export const NEW_EVENTS_LIMIT = 5;
export type NewEvent = { id: string; title: string; startsAt: Date; allDay: boolean; createdAt: Date; href: string };
export type NewEvents = { items: NewEvent[]; more: number };

export type WhatsNewItem = {
  section: Section;
  id: string;
  title: string;
  createdAt: Date;
  href: string;
};

/** When each section was last seen. A section with no visit row looks back 14 days. */
export function seenSince(rows: { section: SeenSection; seen_at: string }[], now: Date): Record<SeenSection, Date> {
  const fallback = new Date(now.getTime() - FIRST_VISIT_LOOKBACK_MS);
  const out: Record<SeenSection, Date> = { updates: fallback, calendar: fallback, forum: fallback, changes: fallback };
  for (const row of rows) out[row.section] = new Date(row.seen_at);
  return out;
}

export function hrefFor(section: Section, id: string): string {
  if (section === "updates") return `/portal/updates#post-${id}`;
  return `/portal/${section}/${id}`;
}

export type MoreBySection = Readonly<Record<Section, number>>;
export const NO_MORE: MoreBySection = { updates: 0, calendar: 0, forum: 0 };

/** Newest first across sections; `more` is how many fall past the limit, and `moreBySection` where they are. */
export function mergeWhatsNew(
  lists: WhatsNewItem[][],
  limit = WHATS_NEW_LIMIT,
): { items: WhatsNewItem[]; more: number; moreBySection: MoreBySection } {
  const all = lists.flat().sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const items = all.slice(0, limit);
  const left = all.slice(limit);
  const moreBySection = {
    updates: left.filter((i) => i.section === "updates").length,
    calendar: left.filter((i) => i.section === "calendar").length,
    forum: left.filter((i) => i.section === "forum").length,
  };
  return { items, more: left.length, moreBySection };
}
