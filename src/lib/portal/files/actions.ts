"use server";

// File library writes and signed links, all made as the signed-in person so
// RLS and the storage policies decide. The admin client is never used here.
//
// Upload: beginUpload (checks, signs an upload path) -> the browser calls
// uploadToSignedUrl -> finishUpload (inserts the files row). If the row insert
// fails, finishUpload removes the object as the user (the owner-orphan storage
// policy allows it); the browser also calls abandonUpload on any refusal.
// Delete: the audited files row goes first; the storage policy only lets an
// object go once no row points at it.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "../auth/schema";
import { GENERIC, NO_UPLOAD, UPLOAD_WINDOW_MS, allowed, checkPostAttachment, checkStoredObject, mapUploadError } from "./checks";
import { ASK_ADMIN_NOTE } from "./copy";
import { displayName, isUploadPathFor, safeNameOf, storagePathFor, validateUpload } from "./rules";
import { BUCKET, type FilesCaller, filesCaller, logFilesFailure } from "./session";

const SIGNED_OUT = "Your session has ended. Sign in again to continue.";
const NOT_FOUND = "We couldn’t find that file.";
const LEAD_ONLY = "Only the ministry lead or an admin can delete this file.";
const BAD_PATH = "That upload doesn’t match this folder. Please try again.";
const UPLOAD_LIMIT = "You’ve uploaded a lot in the last hour. Try again a little later.";
const FILES = "/portal/files";
const DOWNLOAD_SECONDS = 60;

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
export type BeginResult = { ok: true; path: string; token: string } | { ok: false; error: string };
export type DownloadResult = { ok: true; url: string } | { ok: false; error: string };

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
      const refused = await checkPostAttachment(caller, checked.fields.postId, folderId);
      if (refused) return { ok: false, error: refused };
    }
    // Durable 50-an-hour limit (portal.record_upload), counted before signing; fails closed.
    const counted = await caller.supabase.schema("portal").rpc("record_upload");
    if (counted.error) {
      logFilesFailure("upload limit", counted.error);
      return { ok: false, error: GENERIC };
    }
    if (counted.data !== true) return { ok: false, error: UPLOAD_LIMIT };
    const path = storagePathFor(folderId, checked.safeName);
    // No upsert: an existing object is never overwritten. This SDK version
    // (storage-js in supabase-js 2.120) takes no expiresIn here; the token
    // lasts the project default (2 hours).
    const { data, error } = await caller.supabase.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !data) {
      logFilesFailure("sign upload", error);
      return { ok: false, error: NO_UPLOAD };
    }
    return { ok: true, path, token: data.token };
  } catch (err) {
    logFilesFailure("begin upload", err);
    return { ok: false, error: GENERIC };
  }
}

/** Best effort, as the user: the storage policies decide. Never throws. */
async function removeOrphan(caller: FilesCaller, path: string): Promise<void> {
  try {
    const removed = await caller.supabase.storage.from(BUCKET).remove([path]);
    if (removed.error || !removed.data || removed.data.length === 0) {
      console.warn("[portal files] failed upload kept as an orphan", removed.error ? "error" : "policy");
    }
  } catch (err) {
    logFilesFailure("orphan clean-up", err);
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
    const row = await caller.supabase.from("files").select("id").eq("storage_path", path).maybeSingle();
    if (row.error) throw row.error;
    if (row.data) return { ok: false, error: BAD_PATH };
    const info = await caller.supabase.storage.from(BUCKET).info(path);
    const created = info.data?.createdAt ? Date.parse(info.data.createdAt) : Number.NaN;
    if (info.error || !(Date.now() - created <= UPLOAD_WINDOW_MS)) return { ok: false, error: BAD_PATH };
    const removed = await caller.supabase.storage.from(BUCKET).remove([path]);
    if (removed.error || !removed.data || removed.data.length === 0) {
      console.warn("[portal files] abandoned upload kept as an orphan", removed.error ? "error" : "policy");
      return { ok: false, error: GENERIC };
    }
    return { ok: true };
  } catch (err) {
    logFilesFailure("abandon upload", err);
    return { ok: false, error: GENERIC };
  }
}

/** A 60-second, download-only link, after checking the caller can see the folder. */
export async function downloadUrl(fileId: string): Promise<DownloadResult> {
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
    if (!file || !(await allowed(caller, "can_see_folder", file.folder_id))) return { ok: false, error: NOT_FOUND };
    // Name the download after the file, not the stored `<uuid>-name` object; always an attachment.
    const downloadName = file.name?.trim() ? file.name.trim() : true;
    const signed = await caller.supabase.storage
      .from(BUCKET)
      .createSignedUrl(file.storage_path, DOWNLOAD_SECONDS, { download: downloadName });
    if (signed.error || !signed.data) {
      logFilesFailure("sign download", signed.error);
      return { ok: false, error: GENERIC };
    }
    return { ok: true, url: signed.data.signedUrl };
  } catch (err) {
    logFilesFailure("download link", err);
    return { ok: false, error: GENERIC };
  }
}

/**
 * Church-wide folders: admins only. Ministry folders: that ministry's lead or
 * an admin. The audited row goes first; if the object removal then fails, the
 * file is already gone from the library and the object is logged as an orphan.
 */
export async function deleteFile(fileId: string): Promise<ActionResult> {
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
    if (!file) return { ok: false, error: NOT_FOUND };
    const folder = await caller.supabase.from("folders").select("id, ministry_id").eq("id", file.folder_id).maybeSingle();
    if (folder.error) throw folder.error;
    if (!folder.data) return { ok: false, error: NOT_FOUND };
    if (folder.data.ministry_id === null && !caller.admin) return { ok: false, error: ASK_ADMIN_NOTE };
    if (!(await allowed(caller, "can_manage_folder", file.folder_id))) return { ok: false, error: LEAD_ONLY };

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
