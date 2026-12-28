import "server-only";

// The one path to a 60-second view or download link for a library file or a
// forum attachment, as the caller, so RLS on files, folders, forum attachments
// and storage.objects decides what opens. While a Super Admin views as someone
// those policies read viewer_id(), so the link is exactly what the person gets.
//
// Used by the viewUrl, downloadUrl and forumAttachmentUrl actions and by the
// view-as GET route (/api/portal/view-as/file). A file in a sensitive folder
// never opens here: while viewing it stops with SENSITIVE_CLOSED before any
// record or unlock call; otherwise the actions pass `onSensitive`, which
// records the access and signs through sensitive-sign.ts as before.
import { z } from "zod";
import { allowed } from "./checks";
import { SENSITIVE_CLOSED } from "./copy";
import { isSensitiveFolder, unlockUntil } from "./record";
import { SENSITIVE_COPY } from "./sensitive";
import type { FilesCaller } from "./session";
import { type DownloadResult, signDownload, signView } from "./upload";
import { previewOf } from "./view";

export const NOT_FOUND = "We couldn’t find that file.";
export const NO_PREVIEW = "This file can’t be previewed. Download it instead.";

export type FileLinkKind = "view" | "download";
export type FileLinkSource = "library" | "forum";
export type FileLinkInput = { source: FileLinkSource; id: string; kind: FileLinkKind; folderId?: string };

/** A library file row the caller could read, in a sensitive folder. */
export type SensitiveFile = { id: string; folder_id: string; storage_path: string; name: string | null };

export type FileLinkOptions = {
  /** A Super Admin is viewing as someone: sensitive files stay closed. */
  viewing: boolean;
  /** Not viewing: the record-then-sign path for a sensitive file. Absent means closed. */
  onSensitive?: (file: SensitiveFile, kind: FileLinkKind) => Promise<DownloadResult>;
};

const id = z.uuid();

/**
 * A file row the caller can't read. When the screen passed its folder and that
 * folder really is sensitive and visible to the caller (checked here, never
 * taken from the client) and the caller's unlock of it has ended, the row is
 * hidden because the folder locked: ask for the code again. Anything else,
 * including a file someone else deleted while the folder is still unlocked,
 * stays "couldn't find that file".
 */
export async function missingFile(caller: FilesCaller, folderId: string | undefined): Promise<string> {
  if (!folderId || !id.safeParse(folderId).success) return NOT_FOUND;
  const folder = folderId.toLowerCase();
  const relocked =
    (await allowed(caller, "can_see_folder", folder)) &&
    (await isSensitiveFolder(caller, folder)) &&
    (await unlockUntil(caller, folder)) === null;
  return relocked ? SENSITIVE_COPY.lockedAgain : NOT_FOUND;
}

async function libraryLink(caller: FilesCaller, input: FileLinkInput, opts: FileLinkOptions): Promise<DownloadResult> {
  const { data: file, error } = await caller.supabase
    .from("files")
    .select("id, folder_id, storage_path, name, mime")
    .eq("id", input.id)
    .maybeSingle();
  if (error) throw error;
  // A viewer holds no unlock, so a hidden row is only ever "not found".
  if (!file) return { ok: false, error: opts.viewing ? NOT_FOUND : await missingFile(caller, input.folderId) };
  if (!(await allowed(caller, "can_see_folder", file.folder_id))) return { ok: false, error: NOT_FOUND };
  if (input.kind === "view" && !previewOf(file.mime)) return { ok: false, error: NO_PREVIEW };
  if (await isSensitiveFolder(caller, file.folder_id)) {
    if (opts.viewing || !opts.onSensitive) return { ok: false, error: SENSITIVE_CLOSED };
    return opts.onSensitive(file, input.kind);
  }
  // While viewing, a stored copy storage won't sign (missing, or refused: storage answers both
  // as "Object not found") reads as not found, not as "try again".
  const gone = opts.viewing ? NOT_FOUND : undefined;
  return input.kind === "view"
    ? signView(caller, file.storage_path, gone)
    : signDownload(caller, file.storage_path, file.name, gone);
}

async function forumLink(caller: FilesCaller, input: FileLinkInput, opts: FileLinkOptions): Promise<DownloadResult> {
  const { data, error } = await caller.supabase
    .from("forum_attachments")
    .select("id, storage_path, name, mime")
    .eq("id", input.id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { ok: false, error: NOT_FOUND };
  const gone = opts.viewing ? NOT_FOUND : undefined;
  if (input.kind === "view") {
    return previewOf(data.mime) ? signView(caller, data.storage_path, gone) : { ok: false, error: NO_PREVIEW };
  }
  return signDownload(caller, data.storage_path, data.name, gone);
}

/**
 * A signed link, or the reason there isn't one. Throws on a read error; the
 * caller catches, logs and answers with its generic copy.
 */
export async function fileLink(caller: FilesCaller, input: FileLinkInput, opts: FileLinkOptions): Promise<DownloadResult> {
  if (!id.safeParse(input.id).success) return { ok: false, error: NOT_FOUND };
  return input.source === "forum" ? forumLink(caller, input, opts) : libraryLink(caller, input, opts);
}
