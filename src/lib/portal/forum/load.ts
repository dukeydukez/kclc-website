import "server-only";

// Reads for the forum screens, made as the signed-in person so RLS decides:
// staff never receive a removed thread or reply, admins do (with removed_by).
// Fails closed: any read error is "error".
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { servedAvatarUrl, shownAvatarPath, signAvatarUrls } from "../avatars/sign";
import type { AccountStatus, ForumCategory } from "../database.aliases";
import { ReadFailed, must } from "../updates/entries";
import { type ReactionRow, type ReactionSummary, summarize } from "./reactions";
import { type ForumCaller, forumCaller, logForumFailure } from "./session";
import {
  ATTACHMENT_COLUMNS,
  type AttachmentRow,
  type ForumViewer,
  REPLY_COLUMNS,
  type ReplyEntry,
  type ReplyRow,
  THREAD_COLUMNS,
  THREAD_LIST_COLUMNS,
  type ThreadEntry,
  type ThreadListEntry,
  type ThreadListRow,
  type ThreadRow,
  forumViewer,
  replyEntry,
  sortThreads,
  threadEntry,
  threadListEntry,
} from "./view";

export type ForumLoad<T> = { kind: "ok"; data: T } | { kind: "signed_out" } | { kind: "not_found" } | { kind: "error" };

export type ForumListPage = {
  threads: ThreadListEntry[];
  category: ForumCategory | null;
  page: number;
  hasMore: boolean;
  /** The normalized search, or null when the list isn't a search. */
  q: string | null;
};

/** `moreReplies`: the thread has more than REPLY_LIMIT replies and only the first ones are shown. */
export type ThreadReactions = { thread: ReactionSummary[]; replies: Record<string, ReactionSummary[]> };
export type ThreadDetail = { thread: ThreadEntry; replies: ReplyEntry[]; moreReplies?: boolean; reactions?: ThreadReactions };

export const PAGE_SIZE = 30;
export const SEARCH_MIN = 2;
export const SEARCH_MAX = 100;

/** The trimmed query, or null when it's outside 2 to 100 characters (the normal list then shows). */
export function normalizeQuery(raw: string): string | null {
  const q = raw.trim();
  return q.length >= SEARCH_MIN && q.length <= SEARCH_MAX ? q : null;
}
const REPLY_LIMIT = 500;

type ListRow = ThreadListRow & { forum_replies: { count: number }[] | null };

async function withCaller<T>(where: string, read: (caller: ForumCaller, viewer: ForumViewer) => Promise<ForumLoad<T>>): Promise<ForumLoad<T>> {
  try {
    const caller = await forumCaller();
    if (!caller) return { kind: "signed_out" };
    return await read(caller, forumViewer(caller));
  } catch (err) {
    unstable_rethrow(err);
    logForumFailure(`${where} load`, err instanceof ReadFailed ? err.cause : err);
    return { kind: "error" };
  }
}

type Authors = { names: Map<string, string>; avatars: Map<string, string> };
type AuthorRow = { id: string; full_name: string; status: AccountStatus; avatar_path: string | null };

/** Authors' names, and their picture links (approved authors only) from one signing call. */
async function people(caller: ForumCaller, authorIds: readonly (string | null)[]): Promise<Authors> {
  const ids = [...new Set(authorIds.filter((v): v is string => Boolean(v)))];
  if (ids.length === 0) return { names: new Map(), avatars: new Map() };
  const found =
    must<AuthorRow[]>(await caller.supabase.from("profiles").select("id, full_name, status, avatar_path").in("id", ids)) ?? [];
  const urls = await signAvatarUrls(caller.supabase, found.map(shownAvatarPath));
  return {
    names: new Map(found.map((p) => [p.id, p.full_name])),
    avatars: new Map(found.flatMap((p) => {
      const url = servedAvatarUrl(p, urls);
      return url ? [[p.id, url] as const] : [];
    })),
  };
}

/**
 * One page of threads, pinned first then newest activity. Reply counts come
 * from an embedded count, which runs under the replies RLS, so staff counts
 * leave out removed replies (admin counts include them).
 */
export function loadForumList({
  category,
  page,
  q: rawQ = null,
}: {
  category: ForumCategory | null;
  page: number;
  q?: string | null;
}): Promise<ForumLoad<ForumListPage>> {
  const current = Number.isSafeInteger(page) && page >= 1 ? page : 1;
  const q = rawQ === null ? null : normalizeQuery(rawQ);
  return withCaller<ForumListPage>("forum list", async (caller) => {
    const from = (current - 1) * PAGE_SIZE;
    // The query goes only to the RPC as an argument, never into a filter string.
    const ids = q === null ? null : must<string[]>(await caller.supabase.schema("portal").rpc("search_forum", { p_q: q }));
    if (ids !== null && (ids ?? []).length === 0) {
      return { kind: "ok", data: { threads: [], category, page: current, hasMore: false, q } };
    }
    const base = caller.supabase.from("forum_threads").select(`${THREAD_LIST_COLUMNS}, forum_replies(count)`);
    const searched = ids ? base.in("id", ids) : base;
    const filtered = category ? searched.eq("category", category) : searched;
    // One extra row says whether there's a next page.
    const rows = must<ListRow[]>(
      await filtered
        .order("pinned", { ascending: false })
        .order("last_activity_at", { ascending: false })
        .range(from, from + PAGE_SIZE),
    );
    const pageRows = sortThreads((rows ?? []).slice(0, PAGE_SIZE));
    const authors = await people(caller, pageRows.map((r) => r.author_id));
    return {
      kind: "ok",
      data: {
        threads: pageRows.map((r) => threadListEntry(r, r.forum_replies?.[0]?.count ?? 0, authors.names, authors.avatars)),
        category,
        page: current,
        hasMore: (rows ?? []).length > PAGE_SIZE,
        q,
      },
    };
  });
}

type StoredReaction = ReactionRow & { id: string; thread_id: string | null; reply_id: string | null };
const REACTION_COLUMNS = "id, thread_id, reply_id, emoji, skin_tone, user_id";

// Equal to Supabase's default PostgREST max-rows (1000). A short page ends the
// loop, so if the project's max-rows is ever lowered below this, lower this too
// or reactions past the first short page would go uncounted.
const REACTION_PAGE = 1000;
// Reply ids per request, so the in() filter keeps the URL short.
const REPLY_BATCH = 100;
// 50 pages is 50,000 reactions on one page of a thread: far past anything real.
const MAX_PAGES = 50;

/** Every row a reactions query returns, a page at a time in id order. */
async function allReactions(
  query: () => {
    order(c: "id", o: { ascending: boolean }): { range(from: number, to: number): PromiseLike<{ data: StoredReaction[] | null; error: unknown }> };
  },
): Promise<StoredReaction[]> {
  let rows: StoredReaction[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * REACTION_PAGE;
    const batch = must<StoredReaction[]>(await query().order("id", { ascending: true }).range(from, from + REACTION_PAGE - 1)) ?? [];
    rows = [...rows, ...batch];
    if (batch.length < REACTION_PAGE) return rows;
  }
  logForumFailure("reactions load (page cap reached)", { code: "page_cap" });
  return rows;
}

/**
 * Reactions on the opening post and on the replies shown (never past
 * REPLY_LIMIT), read as the caller: RLS hides those on posts they can't see.
 * Paged, so counts are never cut short. Reactions never block the thread: a
 * failed read shows none.
 */
async function threadReactions(caller: ForumCaller, threadId: string, replyIds: readonly string[]): Promise<ThreadReactions> {
  let rows: StoredReaction[] = [];
  try {
    const table = () => caller.supabase.from("forum_reactions").select(REACTION_COLUMNS);
    const batches = Array.from({ length: Math.ceil(replyIds.length / REPLY_BATCH) }, (_, i) =>
      replyIds.slice(i * REPLY_BATCH, (i + 1) * REPLY_BATCH),
    );
    const reads = await Promise.all([
      allReactions(() => table().eq("thread_id", threadId)),
      ...batches.map((ids) => allReactions(() => table().in("reply_id", ids))),
    ]);
    // Keyed by id, so a row can only count once.
    rows = [...new Map(reads.flat().map((r) => [r.id, r])).values()];
  } catch (err) {
    logForumFailure("reactions load", err instanceof ReadFailed ? err.cause : err);
  }
  const replies = Object.fromEntries(
    replyIds.map((id) => [id, summarize(rows.filter((r) => r.reply_id === id), caller.uid)]),
  );
  return { thread: summarize(rows.filter((r) => r.thread_id === threadId), caller.uid), replies };
}

/** A thread with its replies oldest first and every attachment the caller can see. */
export function loadThread(id: string): Promise<ForumLoad<ThreadDetail>> {
  if (!z.uuid().safeParse(id).success) return Promise.resolve({ kind: "not_found" });
  return withCaller<ThreadDetail>("thread", async (caller, viewer) => {
    const thread = must<ThreadRow | null>(await caller.supabase.from("forum_threads").select(THREAD_COLUMNS).eq("id", id).maybeSingle());
    // RLS returns nothing for a removed thread to staff: hidden and unknown look the same.
    if (!thread) return { kind: "not_found" };
    const [replies, files] = await Promise.all([
      caller.supabase
        .from("forum_replies")
        .select(REPLY_COLUMNS)
        .eq("thread_id", id)
        .order("created_at", { ascending: true })
        // One past the cap tells whether more exist.
        .limit(REPLY_LIMIT + 1)
        .then(must<ReplyRow[]>),
      caller.supabase
        .from("forum_attachments")
        .select(ATTACHMENT_COLUMNS)
        .eq("thread_id", id)
        .order("created_at")
        .then(must<AttachmentRow[]>),
    ]);
    const moreReplies = (replies ?? []).length > REPLY_LIMIT;
    const shown = (replies ?? []).slice(0, REPLY_LIMIT);
    const [authors, reactions] = await Promise.all([
      people(caller, [thread.author_id, ...shown.map((r) => r.author_id)]),
      threadReactions(caller, id, shown.map((r) => r.id)),
    ]);
    const attachments = (files ?? []).reduce((map, a) => {
      const key = a.reply_id ?? a.thread_id;
      return new Map(map).set(key, [...(map.get(key) ?? []), a]);
    }, new Map<string, AttachmentRow[]>());
    const ctx = { viewer, people: authors.names, avatars: authors.avatars, attachments };
    return {
      kind: "ok",
      data: { thread: threadEntry(thread, ctx), replies: shown.map((r) => replyEntry(r, ctx)), moreReplies, reactions },
    };
  });
}
