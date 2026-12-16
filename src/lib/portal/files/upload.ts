import "server-only";

// The storage steps the file library and the forum share, all made as the
// caller so the storage policies decide: count against the hourly upload limit
// and sign the upload path, remove an orphan after a refused row insert, clear
// an abandoned upload, and sign a short download link. Each flow validates the
// file with validateUpload and checks its own path before calling these.
import { logPortalNotice } from "../log";
import { GENERIC, UPLOAD_WINDOW_MS } from "./checks";
import { BUCKET, type FilesCaller, logFilesFailure } from "./session";

export type BeginResult = { ok: true; path: string; token: string } | { ok: false; error: string };
export type DownloadResult = { ok: true; url: string } | { ok: false; error: string };

const UPLOAD_LIMIT = "You’ve uploaded a lot in the last hour. Try again a little later.";
const DOWNLOAD_SECONDS = 60;
// Thumbnails sit in the page and load lazily as the list scrolls, so they last
// longer than a click-to-open link. Plain signed URLs: no image transforms (Free plan).
const THUMB_SECONDS = 300;

/**
 * Durable 50-an-hour limit (portal.record_upload), counted before signing;
 * fails closed. `refused` is the message when storage won't sign the path.
 * `bucket` defaults to the file library's; profile pictures pass theirs.
 */
export async function countAndSign(
  caller: Pick<FilesCaller, "supabase">,
  path: string,
  refused: string,
  bucket: string = BUCKET,
): Promise<BeginResult> {
  const counted = await caller.supabase.schema("portal").rpc("record_upload");
  if (counted.error) {
    logFilesFailure("upload limit", counted.error);
    return { ok: false, error: GENERIC };
  }
  if (counted.data !== true) return { ok: false, error: UPLOAD_LIMIT };
  // No upsert: an existing object is never overwritten. This SDK version
  // (storage-js in supabase-js 2.120) takes no expiresIn here; the token
  // lasts the project default (2 hours).
  const { data, error } = await caller.supabase.storage.from(bucket).createSignedUploadUrl(path);
  if (error || !data) {
    logFilesFailure("sign upload", error);
    return { ok: false, error: refused };
  }
  return { ok: true, path, token: data.token };
}

/** Best effort, as the user: the storage policies decide. Never throws. */
export async function removeOrphan(caller: FilesCaller, path: string): Promise<void> {
  try {
    const removed = await caller.supabase.storage.from(BUCKET).remove([path]);
    if (removed.error || !removed.data || removed.data.length === 0) {
      logPortalNotice(`files: failed upload kept as an orphan (${removed.error ? "error" : "policy"})`);
    }
  } catch (err) {
    logFilesFailure("orphan clean-up", err);
  }
}

/**
 * Removes an object whose upload never got its row: no row in `table` points
 * at it and it was created inside the upload window. The storage delete
 * policies still decide. Throws on a read error; the caller logs it.
 */
export async function removeAbandoned(
  caller: FilesCaller,
  path: string,
  table: "files" | "forum_attachments",
  badPath: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const row = await caller.supabase.from(table).select("id").eq("storage_path", path).maybeSingle();
  if (row.error) throw row.error;
  if (row.data) return { ok: false, error: badPath };
  const info = await caller.supabase.storage.from(BUCKET).info(path);
  const created = info.data?.createdAt ? Date.parse(info.data.createdAt) : Number.NaN;
  if (info.error || !(Date.now() - created <= UPLOAD_WINDOW_MS)) return { ok: false, error: badPath };
  const removed = await caller.supabase.storage.from(BUCKET).remove([path]);
  if (removed.error || !removed.data || removed.data.length === 0) {
    logPortalNotice(`files: abandoned upload kept as an orphan (${removed.error ? "error" : "policy"})`);
    return { ok: false, error: GENERIC };
  }
  return { ok: true };
}

/**
 * Storage answers a policy refusal as 400 "Object not found" (NoSuchKey), not
 * 403. Only that answer is a refusal; another 400 (a bad key, say), a 5xx or a
 * network failure is not.
 */
function isRefusal(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { status, code, message } = error as { status?: unknown; code?: unknown; message?: unknown };
  if (code === "NoSuchKey") return true;
  return status === 400 && code === undefined && typeof message === "string" && /object not found/i.test(message);
}

/** The failure copy: `refused` for a storage refusal when the caller gives one, else the generic copy. */
function signFailure(error: unknown, refused?: string): DownloadResult {
  return { ok: false, error: refused && isRefusal(error) ? refused : GENERIC };
}

/** A 60-second link with no download disposition, so the browser shows the file. */
export async function signView(caller: FilesCaller, path: string, refused?: string): Promise<DownloadResult> {
  const signed = await caller.supabase.storage.from(BUCKET).createSignedUrl(path, DOWNLOAD_SECONDS);
  if (signed.error || !signed.data) {
    logFilesFailure("sign view", signed.error);
    return signFailure(signed.error, refused);
  }
  return { ok: true, url: signed.data.signedUrl };
}

/**
 * Thumbnail links for many objects in one request, as the caller, so the storage
 * policies decide. Five minutes (THUMB_SECONDS). Path -> URL; a failure
 * means no thumbnails, never a failed page.
 */
export async function signThumbs(caller: FilesCaller, paths: string[]): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const signed = await caller.supabase.storage.from(BUCKET).createSignedUrls(paths, THUMB_SECONDS);
  if (signed.error || !signed.data) {
    logFilesFailure("sign thumbnails", signed.error);
    return new Map();
  }
  const pairs = signed.data.flatMap((s) => (!s.error && s.path && s.signedUrl ? [[s.path, s.signedUrl] as const] : []));
  return new Map(pairs);
}

/** A 60-second, download-only link named after the file, not the stored `<uuid>-name` object. */
export async function signDownload(
  caller: FilesCaller,
  path: string,
  name: string | null | undefined,
  refused?: string,
): Promise<DownloadResult> {
  const downloadName = name?.trim() ? name.trim() : true;
  const signed = await caller.supabase.storage.from(BUCKET).createSignedUrl(path, DOWNLOAD_SECONDS, { download: downloadName });
  if (signed.error || !signed.data) {
    logFilesFailure("sign download", signed.error);
    return signFailure(signed.error, refused);
  }
  return { ok: true, url: signed.data.signedUrl };
}
