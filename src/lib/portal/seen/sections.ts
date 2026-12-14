import { DAY_MS } from "../calendar/zone";

export const SECTIONS = ["updates", "calendar", "forum"] as const;
export type Section = (typeof SECTIONS)[number];

export type UnreadFlags = Readonly<Record<Section, boolean>>;
export const NO_UNREAD: UnreadFlags = { updates: false, calendar: false, forum: false };

export const FIRST_VISIT_LOOKBACK_MS = 14 * DAY_MS;
export const WHATS_NEW_LIMIT = 8;

export type WhatsNewItem = {
  section: Section;
  id: string;
  title: string;
  createdAt: Date;
  href: string;
};

/** When each section was last seen. A section with no visit row looks back 14 days. */
export function seenSince(rows: { section: Section; seen_at: string }[], now: Date): Record<Section, Date> {
  const fallback = new Date(now.getTime() - FIRST_VISIT_LOOKBACK_MS);
  const out: Record<Section, Date> = { updates: fallback, calendar: fallback, forum: fallback };
  for (const row of rows) out[row.section] = new Date(row.seen_at);
  return out;
}

export function hrefFor(section: Section, id: string): string {
  if (section === "updates") return `/portal/updates#post-${id}`;
  return `/portal/${section}/${id}`;
}

/** Newest first across sections; `more` is how many fall past the limit. */
export function mergeWhatsNew(
  lists: WhatsNewItem[][],
  limit = WHATS_NEW_LIMIT,
): { items: WhatsNewItem[]; more: number } {
  const all = lists.flat().sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return { items: all.slice(0, limit), more: Math.max(0, all.length - limit) };
}
