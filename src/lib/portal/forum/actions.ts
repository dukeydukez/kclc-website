"use server";

// Forum writes, all made as the signed-in person so the forum RLS policies and
// guard triggers decide (20261215000100_portal_forum.sql). The admin client is
// never used here and the forum sends no email. The guards stamp authorship,
// times and the remover, and enforce the hourly posting limit (SQLSTATE 54000).
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrorsOf } from "../auth/schema";
import { GENERIC } from "../calendar/errors";
import { NOT_ALLOWED, mapForumError } from "./errors";
import { type ReactionInput, reactionInputSchema } from "./reactions";
import { type ReplyFields, type ThreadFields, replySchema, threadSchema } from "./schema";
import { type ForumCaller, forumCaller, logForumFailure } from "./session";
import { canModerate } from "./view";
import { nudgePushDrain } from "../push/nudge";

export type ForumResult = { ok: true; id: string; message?: string } | { ok: false; error: string; fieldErrors?: Record<string, string> };
export type ModerationAction = "pin" | "unpin" | "lock" | "unlock" | "remove" | "restore";

const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const FIX_FIELDS = "Check the highlighted fields.";
const NOT_FOUND = "We couldn’t find that post.";
const CANT_EDIT = "You can’t edit this post.";
const FORUM = "/portal/forum";

const postId = z.uuid();
const action = z.enum(["pin", "unpin", "lock", "unlock", "remove", "restore"]);

type ThreadPatch = { pinned?: boolean; locked?: boolean; removed_at?: string | null };

/** The thread patch and the confirmation for each action. The guard stamps removed_at and removed_by itself. */
const MODERATION: Record<ModerationAction, { patch: () => ThreadPatch; message: string; adminOnly: boolean }> = {
  pin: { patch: () => ({ pinned: true }), message: "Pinned.", adminOnly: true },
  unpin: { patch: () => ({ pinned: false }), message: "Unpinned.", adminOnly: true },
  lock: { patch: () => ({ locked: true }), message: "Locked.", adminOnly: true },
  unlock: { patch: () => ({ locked: false }), message: "Unlocked.", adminOnly: true },
  remove: { patch: () => ({ removed_at: new Date().toISOString() }), message: "Removed.", adminOnly: false },
  restore: { patch: () => ({ removed_at: null }), message: "Restored.", adminOnly: true },
};

function revalidateForum() {
  revalidatePath(FORUM, "layout");
}

/**
 * Runs one write as the caller. `write` returns the database error, if any,
 * and how many rows it touched; zero rows means RLS hid the row from this
 * caller, which reads as `none`.
 */
async function asCaller(
  where: string,
  id: string,
  message: string,
  none: string,
  write: (caller: ForumCaller) => Promise<{ error: unknown; rows: number }>,
  guard?: (caller: ForumCaller) => string | null,
): Promise<ForumResult> {
  try {
    const caller = await forumCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const refused = guard?.(caller);
    if (refused) return { ok: false, error: refused };
    const { error, rows } = await write(caller);
    if (error) {
      logForumFailure(where, error);
      return { ok: false, error: mapForumError(error) };
    }
    if (rows === 0) return { ok: false, error: none };
  } catch (err) {
    logForumFailure(where, err);
    return { ok: false, error: GENERIC };
  }
  revalidateForum();
  return { ok: true, id, message };
}

/** Inserts one row as the caller and returns its id. */
async function insertAs(
  where: string,
  insert: (caller: ForumCaller) => PromiseLike<{ data: { id: string } | null; error: unknown }>,
): Promise<ForumResult> {
  let id: string;
  try {
    const caller = await forumCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const { data, error } = await insert(caller);
    if (error || !data) {
      if (error) logForumFailure(where, error);
      return { ok: false, error: mapForumError(error) };
    }
    id = data.id;
  } catch (err) {
    logForumFailure(where, err);
    return { ok: false, error: GENERIC };
  }
  revalidateForum();
  return { ok: true, id, message: "Posted." };
}

export async function createThread(input: ThreadFields): Promise<ForumResult> {
  const parsed = threadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  return insertAs("thread insert", (caller) =>
    caller.supabase
      .from("forum_threads")
      .insert({ category: v.category, title: v.title, body: v.body, author_id: caller.uid })
      .select("id")
      .single(),
  );
}

export async function createReply(threadId: string, input: ReplyFields): Promise<ForumResult> {
  if (!postId.safeParse(threadId).success) return { ok: false, error: NOT_FOUND };
  const parsed = replySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsOf(parsed.error) };
  const { body } = parsed.data;
  const result = await insertAs("reply insert", (caller) =>
    caller.supabase.from("forum_replies").insert({ thread_id: threadId, body, author_id: caller.uid }).select("id").single(),
  );
  if (result.ok) nudgePushDrain();
  return result;
}

/** Title, body and category. The author, or a super admin at aal2; the guard stamps edited_at. */
export async function editThread(id: string, input: ThreadFields): Promise<ForumResult> {
  if (!postId.safeParse(id).success) return { ok: false, error: NOT_FOUND };
  const parsed = threadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsOf(parsed.error) };
  const v = parsed.data;
  return asCaller("thread edit", id, "Saved.", CANT_EDIT, async (caller) => {
    const { data, error } = await caller.supabase
      .from("forum_threads")
      .update({ category: v.category, title: v.title, body: v.body })
      .eq("id", id)
      .select("id");
    return { error, rows: data?.length ?? 0 };
  });
}

export async function editReply(id: string, input: ReplyFields): Promise<ForumResult> {
  if (!postId.safeParse(id).success) return { ok: false, error: NOT_FOUND };
  const parsed = replySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: FIX_FIELDS, fieldErrors: fieldErrorsOf(parsed.error) };
  const { body } = parsed.data;
  return asCaller("reply edit", id, "Saved.", CANT_EDIT, async (caller) => {
    const { data, error } = await caller.supabase.from("forum_replies").update({ body }).eq("id", id).select("id");
    return { error, rows: data?.length ?? 0 };
  });
}

/** Pin, lock and restore are admin only; the author or an admin removes. */
export async function moderateThread(id: string, act: ModerationAction): Promise<ForumResult> {
  const parsedAction = action.safeParse(act);
  if (!postId.safeParse(id).success || !parsedAction.success) return { ok: false, error: NOT_FOUND };
  const step = MODERATION[parsedAction.data];
  return asCaller(
    `thread ${parsedAction.data}`,
    id,
    step.message,
    NOT_ALLOWED,
    async (caller) => {
      const { data, error } = await caller.supabase.from("forum_threads").update(step.patch()).eq("id", id).select("id");
      return { error, rows: data?.length ?? 0 };
    },
    (caller) => (step.adminOnly && !canModerate(caller) ? NOT_ALLOWED : null),
  );
}

function setReplyRemoved(id: string, removed: boolean): Promise<ForumResult> {
  if (!postId.safeParse(id).success) return Promise.resolve({ ok: false, error: NOT_FOUND });
  return asCaller(
    removed ? "reply remove" : "reply restore",
    id,
    removed ? "Removed." : "Restored.",
    NOT_ALLOWED,
    async (caller) => {
      const patch = { removed_at: removed ? new Date().toISOString() : null };
      const { data, error } = await caller.supabase.from("forum_replies").update(patch).eq("id", id).select("id");
      return { error, rows: data?.length ?? 0 };
    },
    (caller) => (!removed && !canModerate(caller) ? NOT_ALLOWED : null),
  );
}

/** The author or an admin. */
export async function removeReply(id: string): Promise<ForumResult> {
  return setReplyRemoved(id, true);
}

/** Admins only. */
export async function restoreReply(id: string): Promise<ForumResult> {
  return setReplyRemoved(id, false);
}

export type ReactionResult = { ok: true } | { ok: false; error: string };

const CANT_REACT = "You can’t react to this post.";
const REACT_FAILED = "We couldn’t save your reaction. Please try again.";

/**
 * Turns one of the caller's reactions on or off. RLS decides: approved people,
 * their own rows, live posts only. Adding one that's already there is done.
 */
export async function setReaction(input: ReactionInput): Promise<ReactionResult> {
  const parsed = reactionInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: REACT_FAILED };
  const { threadId, replyId, emoji, skinTone, on } = parsed.data;
  // On a reply, threadId only drives revalidatePath: the row stores reply_id alone and RLS checks the target.
  try {
    const caller = await forumCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const table = caller.supabase.from("forum_reactions");
    const { error } = on
      ? await table.insert({ thread_id: replyId ? null : threadId, reply_id: replyId ?? null, user_id: caller.uid, emoji, skin_tone: skinTone })
      : await table
          .delete()
          .eq("user_id", caller.uid)
          .eq("emoji", emoji)
          .eq(replyId ? "reply_id" : "thread_id", replyId ?? threadId);
    if (error && !(on && (error as { code?: string }).code === "23505")) {
      logForumFailure("reaction", error);
      return { ok: false, error: (error as { code?: string }).code === "42501" ? CANT_REACT : REACT_FAILED };
    }
  } catch (err) {
    logForumFailure("reaction", err);
    return { ok: false, error: REACT_FAILED };
  }
  revalidatePath(`${FORUM}/${threadId}`);
  return { ok: true };
}
