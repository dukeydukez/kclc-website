import "server-only";

// Reads the upload actions need before they write. Each returns an error
// message for the person, or null when the check passed. Database text never
// reaches the page.
import { MAX_BYTES } from "./rules";
import { BUCKET, type FilesCaller } from "./session";

export const GENERIC = "Something went wrong. Please try again.";
export const NO_UPLOAD = "You can’t upload to this folder.";
const NO_POST = "We couldn’t find that update.";
const NO_POST_RIGHTS = "You can’t attach files to this update.";
export const NOT_YOUR_POST = "You can only attach files to your own updates.";
const WRONG_FOLDER =
  "Attach files from this update’s own ministry folder, or a church-wide folder for a church-wide update.";
const NOT_STORED = "We couldn’t find the uploaded file. Please try again.";
const STORED_MISMATCH = "The uploaded file doesn’t match what was checked. Please try again.";

/** Signed upload URLs last two hours, so an unfinished upload is at most that old. */
export const UPLOAD_WINDOW_MS = 2 * 60 * 60 * 1000;

/** portal.<fn>(arg) as the caller; false on any error (fail closed). */
export async function allowed(
  caller: FilesCaller,
  fn: "can_upload_to" | "can_see_folder" | "can_manage_folder",
  folder: string,
): Promise<boolean> {
  const { data, error } = await caller.supabase.schema("portal").rpc(fn, { folder });
  if (error) throw error;
  return data === true;
}

/**
 * The object the person uploaded, as storage recorded it. The client's own
 * size and type claims are never trusted on their own.
 */
export async function checkStoredObject(caller: FilesCaller, path: string, mime: string): Promise<{ size: number } | string> {
  const { data, error } = await caller.supabase.storage.from(BUCKET).info(path);
  if (error || !data) return NOT_STORED;
  const size = typeof data.size === "number" ? data.size : -1;
  const type = (data.contentType ?? "").toLowerCase();
  if (size <= 0 || size > MAX_BYTES || type !== mime.toLowerCase()) return STORED_MISMATCH;
  return { size };
}

/**
 * A file attached to an update must sit with that update: the post exists, the
 * caller wrote it (files_insert RLS requires the author), the caller may still
 * post to its ministry (or church-wide), and the folder belongs to the same
 * ministry, or is church-wide when the post is.
 */
export async function checkPostAttachment(caller: FilesCaller, postId: string, folderId: string): Promise<string | null> {
  const [post, folder] = await Promise.all([
    caller.supabase.from("posts").select("id, ministry_id, author_id").eq("id", postId).maybeSingle(),
    caller.supabase.from("folders").select("id, ministry_id").eq("id", folderId).maybeSingle(),
  ]);
  if (post.error) throw post.error;
  if (folder.error) throw folder.error;
  if (!post.data) return NO_POST;
  if (!folder.data) return NO_UPLOAD;
  if (post.data.author_id !== caller.uid) return NOT_YOUR_POST;
  const ministry = post.data.ministry_id;
  const rights = await caller.supabase.schema("portal").rpc("can_post_to", { ministry });
  if (rights.error) throw rights.error;
  if (rights.data !== true) return NO_POST_RIGHTS;
  return folder.data.ministry_id === ministry ? null : WRONG_FOLDER;
}

/** A write refusal as a message. Only the permission code gets its own wording. */
export function mapUploadError(err: { code?: string } | null | undefined): string {
  return err?.code === "42501" ? NO_UPLOAD : GENERIC;
}
