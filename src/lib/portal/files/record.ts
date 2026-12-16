import "server-only";

// The sensitive-folder record, as the caller. portal.log_sensitive_access is
// the key: the files select policy needs a folder_open row in the current
// unlock, and the storage policies need the ticket each other kind writes.
// So every signed link, upload finish, abandon and delete records first and
// stops when the record fails. Logs carry a code only, never a name.
import type { Database } from "../database.types";
import { type FilesCaller, logFilesFailure } from "./session";

type Recordable = Extract<
  Database["public"]["Enums"]["sensitive_access_kind"],
  "folder_open" | "view" | "download" | "upload" | "delete"
>;

/** portal.folder_is_sensitive as the caller. Throws on a read error (fail closed). */
export async function isSensitiveFolder(caller: FilesCaller, folderId: string): Promise<boolean> {
  const { data, error } = await caller.supabase.schema("portal").rpc("folder_is_sensitive", { folder: folderId });
  if (error) throw error;
  return data === true;
}

/** When the caller's current unlock of this folder ends (database time), or null when locked. Throws on error. */
export async function unlockUntil(caller: FilesCaller, folderId: string): Promise<string | null> {
  const { data, error } = await caller.supabase.schema("portal").rpc("current_unlock_until", { p_folder: folderId });
  if (error) throw error;
  return typeof data === "string" && data ? data : null;
}

/**
 * Records one access. "ok" when the row is written, or when folder_open is
 * already recorded for this unlock (a duplicate counts as success). "limit"
 * when this unlock has used its record allowance (54000). "failed" on any
 * other refusal or error. Anything but "ok": the caller stops.
 */
export async function recordSensitive(
  caller: FilesCaller,
  kind: Recordable,
  folderId: string,
  fileId: string | null = null,
  path: string | null = null,
): Promise<"ok" | "limit" | "failed"> {
  try {
    const { error } = await caller.supabase
      .schema("portal")
      .rpc("log_sensitive_access", { p_kind: kind, p_folder: folderId, p_file: fileId, p_path: path });
    if (!error || (kind === "folder_open" && error.code === "23505")) return "ok";
    logFilesFailure(`sensitive record (${kind})`, error);
    return error.code === "54000" ? "limit" : "failed";
  } catch (err) {
    logFilesFailure(`sensitive record (${kind})`, err);
    return "failed";
  }
}

/** recordSensitive as a yes or no, where the reason for a refusal doesn't matter. */
export async function logSensitive(
  caller: FilesCaller,
  kind: Recordable,
  folderId: string,
  fileId: string | null = null,
  path: string | null = null,
): Promise<boolean> {
  return (await recordSensitive(caller, kind, folderId, fileId, path)) === "ok";
}
