"use server";

// File library writes and signed links, made as the signed-in person so RLS
// and the storage policies decide. The one exception is a view or download
// link to a file in a sensitive folder: members can't sign those themselves
// (security review M2), so after the record and ticket checks
// sensitive-sign.ts signs a 60-second link with the service role.
//
// Upload: beginUpload (checks, signs an upload path) -> the browser calls
// uploadToSignedUrl -> finishUpload (inserts the files row). If the row insert
// fails, finishUpload removes the object as the user (the owner-orphan storage
// policy allows it); the browser also calls abandonUpload on any refusal.
// Delete: the audited files row goes first; the storage policy only lets an
// object go once no row points at it.
//
// Sensitive folders: every signed link, upload finish, abandon and delete
// records first (portal.log_sensitive_access) and stops if the record fails.
// The record is also the key: the files policy needs a folder_open in the
// current unlock and the storage policies need the ticket each record writes.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "../auth/schema";
import { GENERIC, NO_UPLOAD, allowed, checkPostAttachment, checkStoredObject, mapUploadError } from "./checks";
import { ASK_ADMIN_NOTE } from "./copy";
import { isSensitiveFolder, recordSensitive, unlockUntil } from "./record";
import { displayName, isUploadPathFor, safeNameOf, storagePathFor, validateUpload } from "./rules";
import { BUCKET, type FilesCaller, filesCaller, logFilesFailure } from "./session";
import { type BeginResult, type DownloadResult, countAndSign, removeAbandoned, removeOrphan, signDownload, signView } from "./upload";
import { SENSITIVE_COPY } from "./sensitive";
import { signSensitiveLink } from "./sensitive-sign";
import { previewOf } from "./view";

const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const NOT_FOUND = "We couldn’t find that file.";
const NO_PREVIEW = "This file can’t be previewed. Download it instead.";
const LEAD_ONLY = "Only the ministry lead or an admin can delete this file.";
const BAD_PATH = "That upload doesn’t match this folder. Please try again.";
const FILES = "/portal/files";
const LOCKED_AGAIN = SENSITIVE_COPY.lockedAgain;
const RECORD_FULL = SENSITIVE_COPY.recordFull;

/** The message for a record that wasn't written: the per-unlock cap, or the unlock ended. */
const notRecorded = (result: "limit" | "failed") => (result === "limit" ? RECORD_FULL : LOCKED_AGAIN);
const NO_SENSITIVE_ATTACH = "Files in a locked folder can’t be attached to an update.";

const id = z.uuid();
const uploadSchema = z.object({
  folderId: z.uuid(),
  name: z.string().min(1).max(1024),
  size: z.number().int(),
  mime: z.string().max(255),
  postId: z.uuid().optional(),
});
const finishSchema = uploadSchema.extend({ path: z.string().min(1).max(1024) });
const abandonSchema = z.object({ folderId: z.uuid(), path: z.string().min(1).max(1024), name: z.string().min(1).max(1024) });

export type UploadFields = z.infer<typeof uploadSchema>;
export type { BeginResult, DownloadResult };

/** Zod shape, then the shared rules (size, extension and MIME together). */
function checkUpload(input: unknown): { ok: true; fields: UploadFields; safeName: string } | { ok: false; error: string } {
  const parsed = uploadSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Choose a file to upload." };
  const rules = validateUpload(parsed.data);
  return rules.ok ? { ok: true, fields: parsed.data, safeName: rules.safeName } : rules;
}

export async function beginUpload(input: UploadFields): Promise<BeginResult> {
  const checked = checkUpload(input);
  if (!checked.ok) return checked;
  const folderId = checked.fields.folderId.toLowerCase();
  try {
    const caller = await filesCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    if (!(await allowed(caller, "can_upload_to", folderId))) return { ok: false, error: NO_UPLOAD };
    // Refuse a post attachment before any bytes move; finishUpload checks again.
    if (checked.fields.postId) {
      if (await isSensitiveFolder(caller, folderId)) return { ok: false, error: NO_SENSITIVE_ATTACH };
      const refused = await checkPostAttachment(caller, checked.fields.postId, folderId);
      if (refused) return { ok: false, error: refused };
    }
    return await countAndSign(caller, storagePathFor(folderId, checked.safeName), NO_UPLOAD);
  } catch (err) {
    logFilesFailure("begin upload", err);
    return { ok: false, error: GENERIC };
  }
}

export async function finishUpload(input: UploadFields & { path: string }): Promise<ActionResult> {
  const parsed = finishSchema.safeParse(input);
  const checked = checkUpload(input);
  if (!checked.ok) return checked;
  if (!parsed.success) return { ok: false, error: BAD_PATH };
  const { path, postId, mime } = parsed.data;
  const folderId = checked.fields.folderId.toLowerCase();
  if (!isUploadPathFor(path, folderId, checked.safeName)) return { ok: false, error: BAD_PATH };
  const name = displayName(checked.fields.name);
  try {
    const caller = await filesCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    if (await isSensitiveFolder(caller, folderId)) {
      if (postId) return { ok: false, error: NO_SENSITIVE_ATTACH };
      // folder_open first: the insert's returning select needs it in this unlock.
      const opened = await recordSensitive(caller, "folder_open", folderId);
      const recorded = opened === "ok" ? await recordSensitive(caller, "upload", folderId, null, path) : opened;
      if (recorded !== "ok") return { ok: false, error: notRecorded(recorded) };
    }
    const stored = await checkStoredObject(caller, path, mime);
    if (typeof stored === "string") return { ok: false, error: stored };
    if (postId) {
      const refused = await checkPostAttachment(caller, postId, folderId);
      if (refused) return { ok: false, error: refused };
    }
    const { error } = await caller.supabase
      .from("files")
      .insert({
        folder_id: folderId,
        storage_path: path,
        name,
        size_bytes: stored.size,
        mime: mime.toLowerCase(),
        uploaded_by: caller.uid,
        post_id: postId ?? null,
      })
      .select("id")
      .single();
    if (error) {
      logFilesFailure("file insert", error);
      await removeOrphan(caller, path);
      return { ok: false, error: mapUploadError(error) };
    }
  } catch (err) {
    logFilesFailure("finish upload", err);
    return { ok: false, error: GENERIC };
  }
  revalidatePath(FILES, "layout");
  return { ok: true, message: `Uploaded ${name}.` };
}

/**
 * Removes an object whose upload never got its files row. Only a path issued
 * for this folder and name, with no row, created inside the upload window.
 * The storage delete policies still decide: the folder's lead, an admin, or
 * the object's own uploader while no files row points at it.
 */
export async function abandonUpload(input: { folderId: string; path: string; name: string }): Promise<ActionResult> {
  const parsed = abandonSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: BAD_PATH };
  const { path } = parsed.data;
  const folderId = parsed.data.folderId.toLowerCase();
  if (!isUploadPathFor(path, folderId, safeNameOf(parsed.data.name))) return { ok: false, error: BAD_PATH };
  try {
    const caller = await filesCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    if (await isSensitiveFolder(caller, folderId)) {
      const recorded = await recordSensitive(caller, "upload", folderId, null, path);
      if (recorded !== "ok") return { ok: false, error: notRecorded(recorded) };
    }
    return await removeAbandoned(caller, path, "files", BAD_PATH);
  } catch (err) {
    logFilesFailure("abandon upload", err);
    return { ok: false, error: GENERIC };
  }
}

/**
 * A file row the caller can't read. When the screen passed its folder and that
 * folder really is sensitive and visible to the caller (checked here, never
 * taken from the client) and the caller's unlock of it has ended, the row is
 * hidden because the folder locked: ask for the code again. Anything else,
 * including a file someone else deleted while the folder is still unlocked,
 * stays "couldn't find that file".
 */
async function missingFile(caller: FilesCaller, folderId: string | undefined): Promise<string> {
  if (!folderId || !id.safeParse(folderId).success) return NOT_FOUND;
  const folder = folderId.toLowerCase();
  const relocked =
    (await allowed(caller, "can_see_folder", folder)) &&
    (await isSensitiveFolder(caller, folder)) &&
    (await unlockUntil(caller, folder)) === null;
  return relocked ? LOCKED_AGAIN : NOT_FOUND;
}

/**
 * A 60-second, download-only link, after checking the caller can see the folder.
 * `folderId` is the screen's folder, used only to explain a row that vanished.
 * In a sensitive folder: record the download (needs a live unlock), then
 * signSensitiveLink checks the ticket and signs; no record or no ticket means
 * the unlock ended, so ask for the code again.
 */
export async function downloadUrl(fileId: string, folderId?: string): Promise<DownloadResult> {
  if (!id.safeParse(fileId).success) return { ok: false, error: NOT_FOUND };
  try {
    const caller = await filesCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const { data: file, error } = await caller.supabase
      .from("files")
      .select("id, folder_id, storage_path, name")
      .eq("id", fileId)
      .maybeSingle();
    if (error) throw error;
    if (!file) return { ok: false, error: await missingFile(caller, folderId) };
    if (!(await allowed(caller, "can_see_folder", file.folder_id))) return { ok: false, error: NOT_FOUND };
    if (await isSensitiveFolder(caller, file.folder_id)) {
      const recorded = await recordSensitive(caller, "download", file.folder_id, file.id);
      if (recorded !== "ok") return { ok: false, error: notRecorded(recorded) };
      return await signSensitiveLink(caller, file.storage_path, file.name ?? "");
    }
    return await signDownload(caller, file.storage_path, file.name);
  } catch (err) {
    logFilesFailure("download link", err);
    return { ok: false, error: GENERIC };
  }
}

/** A 60-second link the browser can show (PDFs and images), with the same checks as download. */
export async function viewUrl(fileId: string, folderId?: string): Promise<DownloadResult> {
  if (!id.safeParse(fileId).success) return { ok: false, error: NOT_FOUND };
  try {
    const caller = await filesCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const { data: file, error } = await caller.supabase
      .from("files")
      .select("id, folder_id, storage_path, name, mime")
      .eq("id", fileId)
      .maybeSingle();
    if (error) throw error;
    if (!file) return { ok: false, error: await missingFile(caller, folderId) };
    if (!(await allowed(caller, "can_see_folder", file.folder_id))) return { ok: false, error: NOT_FOUND };
    if (!previewOf(file.mime)) return { ok: false, error: NO_PREVIEW };
    if (await isSensitiveFolder(caller, file.folder_id)) {
      const recorded = await recordSensitive(caller, "view", file.folder_id, file.id);
      if (recorded !== "ok") return { ok: false, error: notRecorded(recorded) };
      return await signSensitiveLink(caller, file.storage_path, null);
    }
    return await signView(caller, file.storage_path);
  } catch (err) {
    logFilesFailure("view link", err);
    return { ok: false, error: GENERIC };
  }
}

/**
 * Church-wide folders: admins only. Ministry folders: that ministry's lead or
 * an admin. The audited row goes first; if the object removal then fails, the
 * file is already gone from the library and the object is logged as an orphan.
 */
export async function deleteFile(fileId: string, folderId?: string): Promise<ActionResult> {
  if (!id.safeParse(fileId).success) return { ok: false, error: NOT_FOUND };
  let name: string;
  try {
    const caller = await filesCaller();
    if (!caller) return { ok: false, error: SIGNED_OUT };
    const { data: file, error } = await caller.supabase
      .from("files")
      .select("id, folder_id, storage_path, name")
      .eq("id", fileId)
      .maybeSingle();
    if (error) throw error;
    if (!file) return { ok: false, error: await missingFile(caller, folderId) };
    const folder = await caller.supabase.from("folders").select("id, ministry_id, sensitive").eq("id", file.folder_id).maybeSingle();
    if (folder.error) throw folder.error;
    if (!folder.data) return { ok: false, error: NOT_FOUND };
    if (folder.data.ministry_id === null && !caller.admin) return { ok: false, error: ASK_ADMIN_NOTE };
    if (!(await allowed(caller, "can_manage_folder", file.folder_id))) return { ok: false, error: LEAD_ONLY };
    // The row was readable, so this unlock's folder_open is already recorded.
    // The delete record writes the ticket the storage delete policy needs.
    if (folder.data.sensitive === true) {
      const recorded = await recordSensitive(caller, "delete", file.folder_id, file.id);
      if (recorded !== "ok") return { ok: false, error: notRecorded(recorded) };
    }

    const deleted = await caller.supabase.from("files").delete().eq("id", fileId).select("id");
    if (deleted.error) {
      logFilesFailure("file delete", deleted.error);
      return { ok: false, error: GENERIC };
    }
    if (!deleted.data || deleted.data.length === 0) return { ok: false, error: LEAD_ONLY };
    name = file.name;

    const removed = await caller.supabase.storage.from(BUCKET).remove([file.storage_path]);
    if (removed.error || !removed.data || removed.data.length === 0) {
      logFilesFailure("object remove after row delete (orphan left)", removed.error ?? { code: "no_rows" });
    }
  } catch (err) {
    logFilesFailure("file delete", err);
    return { ok: false, error: GENERIC };
  }
  revalidatePath(FILES, "layout");
  revalidatePath("/portal");
  return { ok: true, message: `Deleted ${name}.` };
}
