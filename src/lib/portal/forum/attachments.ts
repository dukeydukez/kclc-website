"use server";

// Forum attachments, all made as the signed-in person so the forum policies
// and the attachment guard decide. Same flow as the file library: begin
// (checks, counts, signs a path under forum/<thread>/) -> the browser calls
// uploadToSignedUrl -> finish (inserts the forum_attachments row, or removes
// the orphan) -> abandon on any refusal. The storage steps are shared with the
// library through files/upload.ts. The admin client is never used here.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { GENERIC } from "../calendar/errors";
import { checkStoredObject } from "../files/checks";
import { displayName, safeNameOf, validateUpload } from "../files/rules";
import { type BeginResult, type DownloadResult, countAndSign, removeAbandoned, removeOrphan, signDownload } from "../files/upload";
import type { ForumResult } from "./actions";
import { REMOVED, mapForumError } from "./errors";
import { forumPathFor, isForumPathFor } from "./paths";
import { type ForumCaller, forumCaller, logForumFailure } from "./session";

const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const NO_POST = "We couldn’t find that post.";
const NOT_YOURS = "You can only attach files to your own posts.";
const NO_UPLOAD = "You can’t attach files to this post.";
const BAD_PATH = "That upload doesn’t match this post. Please try again.";
const NOT_FOUND = "We couldn’t find that file.";
const FORUM = "/portal/forum";

const uploadSchema = z.object({
  threadId: z.uuid(),
  replyId: z.uuid().optional(),
  name: z.string().min(1).max(1024),
  size: z.number().int(),
  mime: z.string().max(255),
});
const finishSchema = uploadSchema.extend({ path: z.string().min(1).max(1024) });
const abandonSchema = z.object({ threadId: z.uuid(), path: z.string().min(1).max(1024), name: z.string().min(1).max(1024) });

export type ForumUploadFields = z.infer<typeof uploadSchema>;
type Checked = { ok: true; fields: ForumUploadFields; threadId: string; safeName: string } | { ok: false; error: string };

/** Zod shape, then the library's rules (size, extension and MIME together). No Supabase call. */
function checkUpload(input: unknown): Checked {
  const parsed = uploadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Choose a file to upload." };
  const rules = validateUpload(parsed.data);
  if (!rules.ok) return rules;
  return { ok: true, fields: parsed.data, threadId: parsed.data.threadId.toLowerCase(), safeName: rules.safeName };
}

/**
 * The post the file goes on: it exists for the caller, the caller wrote it and
 * it isn't removed. The attachment guard checks authorship again on insert.
 */
async function checkOwnPost(caller: ForumCaller, threadId: string, replyId: string | undefined): Promise<string | null> {
  const found = replyId
    ? await caller.supabase.from("forum_replies").select("id, author_id, removed_at").eq("id", replyId).eq("thread_id", threadId).maybeSingle()
    : await caller.supabase.from("forum_threads").select("id, author_id, removed_at").eq("id", threadId).maybeSingle();
  if (found.error) throw found.error;
  if (!found.data) return NO_POST;
  if (found.data.author_id !== caller.uid) return NOT_YOURS;
  return found.data.removed_at === null ? null : REMOVED;
}

export async function beginForumAttachment(input: ForumUploadFields): Promise<BeginResult> {
  const checked = checkUpload(input);
  if (!checked.ok) return checked;
  try {
    const caller = await forumCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const refused = await checkOwnPost(caller, checked.threadId, checked.fields.replyId);
    if (refused) return { ok: false, error: refused };
    return await countAndSign(caller, forumPathFor(checked.threadId, checked.safeName), NO_UPLOAD);
  } catch (err) {
    logForumFailure("begin attachment", err);
    return { ok: false, error: GENERIC };
  }
}

export async function finishForumAttachment(input: ForumUploadFields & { path: string }): Promise<ForumResult> {
  const checked = checkUpload(input);
  if (!checked.ok) return checked;
  const parsed = finishSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: BAD_PATH };
  const { path, mime, replyId } = parsed.data;
  if (!isForumPathFor(path, checked.threadId, checked.safeName)) return { ok: false, error: BAD_PATH };
  const name = displayName(checked.fields.name);
  let id: string;
  try {
    const caller = await forumCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const stored = await checkStoredObject(caller, path, mime);
    if (typeof stored === "string") return { ok: false, error: stored };
    const { data, error } = await caller.supabase
      .from("forum_attachments")
      .insert({
        thread_id: checked.threadId,
        reply_id: replyId ?? null,
        storage_path: path,
        name,
        size_bytes: stored.size,
        mime: mime.toLowerCase(),
        uploaded_by: caller.uid,
      })
      .select("id")
      .single();
    if (error || !data) {
      logForumFailure("attachment insert", error ?? { code: "no_row" });
      await removeOrphan(caller, path);
      return { ok: false, error: mapForumError(error) };
    }
    id = data.id;
  } catch (err) {
    logForumFailure("finish attachment", err);
    return { ok: false, error: GENERIC };
  }
  revalidatePath(FORUM, "layout");
  return { ok: true, id, message: `Attached ${name}.` };
}

/** Removes an object whose upload never got its attachment row (see removeAbandoned). */
export async function abandonForumAttachment(input: { threadId: string; path: string; name: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = abandonSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: BAD_PATH };
  const { path } = parsed.data;
  if (!isForumPathFor(path, parsed.data.threadId, safeNameOf(parsed.data.name))) return { ok: false, error: BAD_PATH };
  try {
    const caller = await forumCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    return await removeAbandoned(caller, path, "forum_attachments", BAD_PATH);
  } catch (err) {
    logForumFailure("abandon attachment", err);
    return { ok: false, error: GENERIC };
  }
}

/** A 60-second, download-only link. The attachment row's RLS decides who finds it. */
export async function forumAttachmentUrl(id: string): Promise<DownloadResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: NOT_FOUND };
  try {
    const caller = await forumCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const { data, error } = await caller.supabase.from("forum_attachments").select("id, storage_path, name").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!data) return { ok: false, error: NOT_FOUND };
    return await signDownload(caller, data.storage_path, data.name);
  } catch (err) {
    logForumFailure("attachment link", err);
    return { ok: false, error: GENERIC };
  }
}
