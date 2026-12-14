import "server-only";

// Reads for the forum screens, made as the signed-in person so RLS decides:
// staff never receive a removed thread or reply, admins do (with removed_by).
// Fails closed: any read error is "error".
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import type { ForumCategory } from "../database.aliases";
import { ReadFailed, must } from "../updates/entries";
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
};

/** `moreReplies`: the thread has more than REPLY_LIMIT replies and only the first ones are shown. */
export type ThreadDetail = { thread: ThreadEntry; replies: ReplyEntry[]; moreReplies?: boolean };

export const PAGE_SIZE = 30;
const REPLY_LIMIT = 500;

type ListRow = ThreadListRow & { forum_replies: { count: number }[] | null };

async function withCaller<T>(where: string, read: (caller: ForumCaller, viewer: ForumViewer) => Promise<ForumLoad<T>>): Promise<ForumLoad<T>> {
  try {
    const caller = await forumCaller();
    if (!caller) return { kind: "signed_out" };
    return await read(caller, { uid: caller.uid, admin: caller.admin, aal2: caller.aal2 });
  } catch (err) {
    unstable_rethrow(err);
    logForumFailure(`${where} load`, err instanceof ReadFailed ? err.cause : err);
    return { kind: "error" };
  }
}

async function people(caller: ForumCaller, authorIds: readonly (string | null)[]): Promise<Map<string, string>> {
  const ids = [...new Set(authorIds.filter((v): v is string => Boolean(v)))];
  if (ids.length === 0) return new Map();
  const found = must<{ id: string; full_name: string }[]>(await caller.supabase.from("profiles").select("id, full_name").in("id", ids));
  return new Map((found ?? []).map((p) => [p.id, p.full_name]));
}

/**
 * One page of threads, pinned first then newest activity. Reply counts come
 * from an embedded count, which runs under the replies RLS, so staff counts
 * leave out removed replies (admin counts include them).
 */
export function loadForumList({ category, page }: { category: ForumCategory | null; page: number }): Promise<ForumLoad<ForumListPage>> {
  const current = Number.isSafeInteger(page) && page >= 1 ? page : 1;
  return withCaller<ForumListPage>("forum list", async (caller) => {
    const from = (current - 1) * PAGE_SIZE;
    const base = caller.supabase.from("forum_threads").select(`${THREAD_LIST_COLUMNS}, forum_replies(count)`);
    const filtered = category ? base.eq("category", category) : base;
    // One extra row says whether there's a next page.
    const rows = must<ListRow[]>(
      await filtered
        .order("pinned", { ascending: false })
        .order("last_activity_at", { ascending: false })
        .range(from, from + PAGE_SIZE),
    );
    const pageRows = sortThreads((rows ?? []).slice(0, PAGE_SIZE));
    const names = await people(caller, pageRows.map((r) => r.author_id));
    return {
      kind: "ok",
      data: {
        threads: pageRows.map((r) => threadListEntry(r, r.forum_replies?.[0]?.count ?? 0, names)),
        category,
        page: current,
        hasMore: (rows ?? []).length > PAGE_SIZE,
      },
    };
  });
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
    const names = await people(caller, [thread.author_id, ...shown.map((r) => r.author_id)]);
    const attachments = (files ?? []).reduce((map, a) => {
      const key = a.reply_id ?? a.thread_id;
      return new Map(map).set(key, [...(map.get(key) ?? []), a]);
    }, new Map<string, AttachmentRow[]>());
    const ctx = { viewer, people: names, attachments };
    return { kind: "ok", data: { thread: threadEntry(thread, ctx), replies: shown.map((r) => replyEntry(r, ctx)), moreReplies } };
  });
}
