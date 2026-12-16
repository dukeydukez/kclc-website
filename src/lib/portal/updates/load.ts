import "server-only";

// Reads for the updates feed, the post form and the ministry page, made as the
// signed-in person so RLS decides. Fails closed: any read error is "error".
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { type CalendarEventRow, CALENDAR_EVENT_COLUMNS, type CalendarItem, buildItems } from "../calendar/view";
import { type FolderData, loadFolder } from "../files/load";
import { type FolderCard, type FolderRow, folderCard } from "../files/view";
import { DAY_MS } from "../calendar/zone";
import { ReadFailed, feedEntries, must } from "./entries";
import { CHURCH_WIDE_VALUE } from "./schema";
import { type UpdatesCaller, logUpdatesFailure, updatesCaller, viewerOf } from "./session";
import { CHURCH_WIDE_LABEL, type MinistryRef, POST_COLUMNS, type PostEntry, type PostRow, type Viewer, canEditPost, canPostTo } from "./view";
import { seriesReachingFilter } from "../calendar/series-filter";

export type UpdatesLoad<T> = { kind: "ok"; data: T } | { kind: "signed_out" } | { kind: "not_found" } | { kind: "error" };

export type Channel = { value: string; label: string };
export type FeedData = { posts: PostEntry[]; channels: Channel[]; channel: string; canPost: boolean };
export type PostFormData = {
  /** Present when editing. */
  postId?: string;
  /** Where the person may post (new posts only). */
  channels: Channel[];
  /** The channel an edited post lives in. */
  channelLabel?: string;
  initial: { title: string; body: string; ministryId: string; priority: string };
};
export type MinistryData = {
  ministry: { id: string; name: string; slug: string; description: string | null };
  posts: PostEntry[];
  folders: FolderData[];
  /** Sensitive folders: a card only. Their files are never read here and no open is recorded. */
  lockedFolders: FolderCard[];
  events: CalendarItem[];
  canPost: boolean;
};

type MinistryRow = { id: string; slug: string; name: string; description: string | null; archived: boolean; sort_order: number };

const FEED_LIMIT = 100;
const MINISTRY_POST_LIMIT = 30;
const EVENT_SERIES_LIMIT = 500;
const EVENT_LIMIT = 10;
const EVENT_DAYS = 30;

async function withViewer<T>(where: string, read: (c: UpdatesCaller, v: Viewer) => Promise<UpdatesLoad<T>>): Promise<UpdatesLoad<T>> {
  try {
    const caller = await updatesCaller();
    if (!caller) return { kind: "signed_out" };
    return await read(caller, await viewerOf(caller));
  } catch (err) {
    unstable_rethrow(err);
    logUpdatesFailure(`${where} load`, err instanceof ReadFailed ? err.cause : err);
    return { kind: "error" };
  }
}

async function ministriesOf(caller: UpdatesCaller): Promise<MinistryRow[]> {
  return must<MinistryRow[]>(
    await caller.supabase.from("ministries").select("id, slug, name, description, archived, sort_order").order("sort_order").order("name"),
  );
}

const refs = (rows: readonly MinistryRow[]) => new Map<string, MinistryRef>(rows.map((m) => [m.id, { name: m.name, slug: m.slug }]));

function postableChannels(viewer: Viewer, ministries: readonly MinistryRow[]): Channel[] {
  const church = canPostTo(viewer, null) ? [{ value: CHURCH_WIDE_VALUE, label: CHURCH_WIDE_LABEL }] : [];
  const own = ministries.filter((m) => !m.archived && canPostTo(viewer, m.id)).map((m) => ({ value: m.id, label: m.name }));
  return [...church, ...own];
}

/** All updates, or one channel's: "church-wide" or a ministry slug. */
export function loadFeed(channel: string): Promise<UpdatesLoad<FeedData>> {
  return withViewer<FeedData>("feed", async (caller, viewer) => {
    const ministries = await ministriesOf(caller);
    const ministry = ministries.find((m) => m.slug === channel);
    const active = channel === CHURCH_WIDE_VALUE || ministry ? channel : "";
    const base = caller.supabase.from("posts").select(POST_COLUMNS);
    const filtered = active === CHURCH_WIDE_VALUE ? base.is("ministry_id", null) : ministry ? base.eq("ministry_id", ministry.id) : base;
    const rows = must<PostRow[]>(await filtered.order("pinned", { ascending: false }).order("created_at", { ascending: false }).limit(FEED_LIMIT));
    return {
      kind: "ok",
      data: {
        posts: await feedEntries(caller, viewer, rows ?? [], refs(ministries)),
        channels: [
          { value: CHURCH_WIDE_VALUE, label: CHURCH_WIDE_LABEL },
          ...ministries.filter((m) => !m.archived).map((m) => ({ value: m.slug, label: m.name })),
        ],
        channel: active,
        canPost: postableChannels(viewer, ministries).length > 0,
      },
    };
  });
}

/** The new-post form (postId null), or the edit form for a post the caller may edit. */
export function loadPostForm(postId: string | null, preselect = ""): Promise<UpdatesLoad<PostFormData>> {
  if (postId !== null && !z.uuid().safeParse(postId).success) return Promise.resolve({ kind: "not_found" });
  return withViewer<PostFormData>("post form", async (caller, viewer) => {
    const ministries = await ministriesOf(caller);
    if (postId === null) {
      const channels = postableChannels(viewer, ministries);
      const wanted = preselect === CHURCH_WIDE_VALUE ? CHURCH_WIDE_VALUE : ministries.find((m) => m.slug === preselect)?.id;
      const ministryId = channels.some((c) => c.value === wanted) ? (wanted ?? "") : (channels[0]?.value ?? "");
      return { kind: "ok", data: { channels, initial: { title: "", body: "", ministryId, priority: "" } } };
    }
    const row = must<PostRow | null>(await caller.supabase.from("posts").select(POST_COLUMNS).eq("id", postId).maybeSingle());
    // A post the person can't edit looks the same as one that doesn't exist.
    if (!row || !canEditPost(viewer, row)) return { kind: "not_found" };
    return {
      kind: "ok",
      data: {
        postId,
        channels: [],
        channelLabel: row.ministry_id === null ? CHURCH_WIDE_LABEL : (refs(ministries).get(row.ministry_id)?.name ?? "Ministry"),
        initial: { title: row.title, body: row.body, ministryId: row.ministry_id ?? CHURCH_WIDE_VALUE, priority: row.priority ?? "" },
      },
    };
  });
}

async function upcomingEvents(caller: UpdatesCaller, ministryId: string, ministries: readonly MinistryRow[], now: Date): Promise<CalendarItem[]> {
  const window = { from: now, to: new Date(now.getTime() + EVENT_DAYS * DAY_MS) };
  const [events, locations] = await Promise.all([
    caller.supabase
      .from("events")
      .select(CALENDAR_EVENT_COLUMNS)
      .eq("ministry_id", ministryId)
      .neq("status", "declined")
      .lt("starts_at", window.to.toISOString())
      .or(seriesReachingFilter(window.from))
      .order("starts_at")
      .limit(EVENT_SERIES_LIMIT)
      .then(must<CalendarEventRow[]>),
    caller.supabase.from("locations").select("id, name, bookable").then(must<{ id: string; name: string; bookable: boolean }[]>),
  ]);
  const lookups = {
    ministries: new Map(ministries.map((m) => [m.id, m.name])),
    locations: new Map((locations ?? []).map((l) => [l.id, { name: l.name, bookable: l.bookable }])),
  };
  return buildItems(events ?? [], window, lookups, now)
    .filter((i) => i.status !== "declined")
    .slice(0, EVENT_LIMIT);
}

/** A ministry's page: its updates, its folders (through the file library loader) and the next 30 days of events. */
export function loadMinistry(slug: string, now: Date): Promise<UpdatesLoad<MinistryData>> {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 80) return Promise.resolve({ kind: "not_found" });
  return withViewer<MinistryData>("ministry", async (caller, viewer) => {
    const ministries = await ministriesOf(caller);
    const ministry = ministries.find((m) => m.slug === slug);
    // RLS returns no ministries to anyone who can't see them: unknown and hidden look the same.
    if (!ministry) return { kind: "not_found" };

    const [rows, folderRows, events] = await Promise.all([
      caller.supabase
        .from("posts")
        .select(POST_COLUMNS)
        .eq("ministry_id", ministry.id)
        .order("pinned", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(MINISTRY_POST_LIMIT)
        .then(must<PostRow[]>),
      caller.supabase
        .from("folders")
        .select("id, name, ministry_id, visibility, sort_order, sensitive")
        .eq("ministry_id", ministry.id)
        .order("sort_order")
        .order("name")
        .then(must<FolderRow[]>),
      upcomingEvents(caller, ministry.id, ministries, now),
    ]);
    // A sensitive folder is shown as a locked card: loadFolder would record an
    // open (or return the locked kind) just for visiting the ministry page.
    const open = (folderRows ?? []).filter((f) => f.sensitive !== true);
    const locked = (folderRows ?? []).filter((f) => f.sensitive === true);
    const names = new Map([[ministry.id, ministry.name]]);
    const [posts, folders] = await Promise.all([
      feedEntries(caller, viewer, rows ?? [], refs(ministries)),
      Promise.all(open.map((f) => loadFolder(f.id))),
    ]);
    return {
      kind: "ok",
      data: {
        ministry: { id: ministry.id, name: ministry.name, slug: ministry.slug, description: ministry.description },
        posts,
        folders: folders.flatMap((f) => (f.kind === "ok" ? [f.data] : [])),
        lockedFolders: locked.map((f) => folderCard(f, names)),
        events,
        canPost: canPostTo(viewer, ministry.id),
      },
    };
  });
}
