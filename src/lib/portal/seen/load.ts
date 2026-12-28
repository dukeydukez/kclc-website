import "server-only";
import { logPortalFailure } from "../log";
import { createPortalServerClient } from "../supabase/server";
import { getPortalViewer } from "../view-as/viewer";
import { CHANGES } from "../changes/entries";
import { latestUnseen } from "../changes/view";
import {
  NO_UNREAD,
  SECTIONS,
  type Section,
  type UnreadFlags,
  WHATS_NEW_LIMIT,
  type WhatsNewItem,
  hrefFor,
  mergeWhatsNew,
  NO_MORE,
  type MoreBySection,
  seenSince,
  NEW_EVENTS_LIMIT,
  type NewEvents,
} from "./sections";

type PortalClient = Awaited<ReturnType<typeof createPortalServerClient>>;
type LooseQuery = PromiseLike<{ data: unknown[] | null; error: unknown; count?: number | null }> & {
  gt(column: string, value: string): LooseQuery;
  neq(column: string, value: string): LooseQuery;
  or(filters: string): LooseQuery;
  is(column: string, value: null): LooseQuery;
  order(column: string, opts: { ascending: boolean }): LooseQuery;
  limit(n: number): LooseQuery;
};
type LooseTable = { select(columns: string, opts?: { count: "exact"; head: boolean }): LooseQuery };
type WhatsNew = { items: WhatsNewItem[]; more: number; moreBySection: MoreBySection; latestChange: { title: string } | null };

const EMPTY: WhatsNew = { items: [], more: 0, moreBySection: NO_MORE, latestChange: null };

// Each section's table, the column naming who added it, and its extra filters.
const SOURCES = {
  updates: { table: "posts", author: "author_id" },
  calendar: { table: "events", author: "created_by" },
  forum: { table: "forum_threads", author: "author_id" },
} as const satisfies Record<Section, { table: string; author: string }>;

/**
 * One section's "new to you" query: added after `since`, by someone else,
 * and (per section) not declined or removed. RLS decides what is visible.
 */
function newItems(supabase: PortalClient, section: Section, uid: string, since: Date, columns: string, opts?: { count: boolean }) {
  const { table, author } = SOURCES[section];
  // The three tables share these filters but not a row type, so the builder is typed loosely.
  const base = supabase.from(table) as unknown as LooseTable;
  const select = opts?.count
    ? base.select(columns, { count: "exact", head: false })
    : base.select(columns);
  // A NULL author (offboarded, seeded or service-role rows) is someone else's, so `<>` alone would drop it.
  // uid comes from getPortalViewer() (auth or my_view_state), a UUID, so it is safe inside the filter string.
  let q = select.gt("created_at", since.toISOString()).or(`${author}.is.null,${author}.neq.${uid}`);
  if (section === "calendar") q = q.neq("status", "declined");
  if (section === "forum") q = q.is("removed_at", null);
  return q;
}

async function readContext(supabase: PortalClient, now: Date) {
  const uid = (await getPortalViewer())?.uid;
  if (!uid) return null;
  const { data, error } = await supabase.from("section_visits").select("section, seen_at");
  if (error) {
    logPortalFailure("whats new visits", error);
    return null;
  }
  return { uid, since: seenSince(data ?? [], now) };
}

/** Which sections hold something new. Fails quiet: an error means nothing new. */
export async function loadUnread(now: Date = new Date()): Promise<UnreadFlags> {
  try {
    const supabase = await createPortalServerClient();
    const ctx = await readContext(supabase, now);
    if (!ctx) return NO_UNREAD;
    const flags = await Promise.all(
      SECTIONS.map(async (section) => {
        const { data, error } = await newItems(supabase, section, ctx.uid, ctx.since[section], "id").limit(1);
        if (error) {
          logPortalFailure(`whats new unread ${section}`, error);
          return false;
        }
        return (data?.length ?? 0) > 0;
      }),
    );
    return { updates: flags[0], calendar: flags[1], forum: flags[2], changes: latestUnseen(CHANGES, ctx.since.changes) !== null };
  } catch (err) {
    logPortalFailure("whats new unread", err);
    return NO_UNREAD;
  }
}

type Row = { id: string; title: string; created_at: string };

/** The card's items, newest first. Fails quiet per section. */
export async function loadWhatsNew(now: Date = new Date()): Promise<WhatsNew> {
  try {
    const supabase = await createPortalServerClient();
    const ctx = await readContext(supabase, now);
    if (!ctx) return EMPTY;
    const reads = await Promise.all(
      SECTIONS.map(async (section) => {
        const { data, error, count } = await newItems(
          supabase, section, ctx.uid, ctx.since[section], "id, title, created_at", { count: true },
        )
          .order("created_at", { ascending: false })
          .limit(WHATS_NEW_LIMIT + 1);
        if (error) {
          logPortalFailure(`whats new items ${section}`, error);
          return { items: [] as WhatsNewItem[], unseen: 0 };
        }
        const rows = (data ?? []) as Row[];
        const items = rows.map((r) => ({
          section, id: r.id, title: r.title, createdAt: new Date(r.created_at), href: hrefFor(section, r.id),
        }));
        return { items, unseen: Math.max(0, (count ?? rows.length) - rows.length) };
      }),
    );
    const merged = mergeWhatsNew(reads.map((r) => r.items));
    // Each section's unseen count is what its own query didn't return; add it to what the merge cut.
    const moreBySection = {
      updates: merged.moreBySection.updates + reads[0].unseen,
      calendar: merged.moreBySection.calendar + reads[1].unseen,
      forum: merged.moreBySection.forum + reads[2].unseen,
    };
    const latest = latestUnseen(CHANGES, ctx.since.changes);
    return {
      items: merged.items,
      more: merged.more + reads.reduce((n, r) => n + r.unseen, 0),
      moreBySection,
      latestChange: latest ? { title: latest.title } : null,
    };
  } catch (err) {
    logPortalFailure("whats new items", err);
    return EMPTY;
  }
}

type EventRow = Row & { starts_at: string; all_day: boolean };

/**
 * Calendar items new since the last visit, with their dates, for the panel on the
 * calendar page. Same filters as What's New. Read on the server, so it runs before
 * the page's MarkSeen stamps the visit. Fails quiet: an error means nothing new.
 */
export async function loadNewEvents(now: Date = new Date()): Promise<NewEvents> {
  const none: NewEvents = { items: [], more: 0 };
  try {
    const supabase = await createPortalServerClient();
    const ctx = await readContext(supabase, now);
    if (!ctx) return none;
    const { data, error, count } = await newItems(
      supabase, "calendar", ctx.uid, ctx.since.calendar, "id, title, created_at, starts_at, all_day", { count: true },
    )
      .order("created_at", { ascending: false })
      .limit(NEW_EVENTS_LIMIT + 1);
    if (error) {
      logPortalFailure("whats new calendar panel", error);
      return none;
    }
    const rows = (data ?? []) as EventRow[];
    const items = rows.slice(0, NEW_EVENTS_LIMIT).map((r) => ({
      id: r.id,
      title: r.title,
      startsAt: new Date(r.starts_at),
      allDay: r.all_day,
      createdAt: new Date(r.created_at),
      href: hrefFor("calendar", r.id),
    }));
    return { items, more: Math.max(0, (count ?? rows.length) - items.length) };
  } catch (err) {
    logPortalFailure("whats new calendar panel", err);
    return none;
  }
}

/**
 * The signed-in person's app-icon count, from portal.my_badge_count() (the same
 * filters as newItems, in SQL). Fails quiet to null: the badge is left alone.
 */
export async function loadBadgeCount(): Promise<number | null> {
  try {
    const supabase = await createPortalServerClient();
    const { data, error } = await supabase.schema("portal").rpc("my_badge_count");
    if (error) {
      logPortalFailure("badge count", error);
      return null;
    }
    return typeof data === "number" && Number.isFinite(data) ? data : null;
  } catch (err) {
    logPortalFailure("badge count", err);
    return null;
  }
}
