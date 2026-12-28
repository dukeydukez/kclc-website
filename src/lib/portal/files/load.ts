import "server-only";

// Reads for the file library, made as the signed-in person: RLS returns only
// folders and files they can see. Fails closed: any read error is "error".
import { cache } from "react";
import { z } from "zod";
import { planTotpSetup } from "../security/factors";
import { allowed } from "./checks";
import { ASK_ADMIN_NOTE } from "./copy";
import { logSensitive, unlockUntil } from "./record";
import { type FilesCaller, filesCaller, logFilesFailure } from "./session";
import { signThumbs } from "./upload";
import { getPortalViewer } from "../view-as/viewer";
import {
  type FileEntry,
  type FileRow,
  type FolderCard,
  type FolderRow,
  fileEntry,
  folderCard,
  likePattern,
  previewOf,
  sortFolders,
} from "./view";

export type FilesLoad<T> = { kind: "ok"; data: T } | { kind: "signed_out" } | { kind: "not_found" } | { kind: "error" };
/** A sensitive folder with no current unlock: its card and whether the person has a code to enter. */
export type LockedFolder = { kind: "locked"; folder: FolderCard; hasFactor: boolean };
export type FolderLoad = FilesLoad<FolderData> | LockedFolder;

export type LibraryData = { folders: FolderCard[]; query: string; results: FileEntry[] | null };
export type FolderData = {
  folder: FolderCard;
  files: FileEntry[];
  canUpload: boolean;
  /** Delete controls show only when true; the server checks again. */
  canDelete: boolean;
  /** Shown in place of delete controls in church-wide folders for non-admins. */
  deleteNote: string | null;
  /** When a sensitive folder's unlock ends (database time); null for every other folder. */
  lockAt: string | null;
};

const FOLDER_COLUMNS = "id, name, ministry_id, visibility, sort_order, sensitive";
const FILE_COLUMNS = "id, folder_id, name, size_bytes, mime, uploaded_by, created_at, storage_path";
const SEARCH_LIMIT = 50;
const FOLDER_LIMIT = 500;

class ReadFailed extends Error {
  constructor(readonly cause: unknown) {
    super("read failed");
  }
}

function must<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw new ReadFailed(result.error);
  return result.data as T;
}

async function withCaller<R>(
  where: string,
  read: (caller: FilesCaller) => Promise<R>,
): Promise<R | { kind: "signed_out" } | { kind: "error" }> {
  try {
    const caller = await filesCaller();
    if (!caller) return { kind: "signed_out" };
    return await read(caller);
  } catch (err) {
    logFilesFailure(`${where} load`, err instanceof ReadFailed ? err.cause : err);
    return { kind: "error" };
  }
}

async function ministryNames(caller: FilesCaller): Promise<Map<string, string>> {
  const rows = must(await caller.supabase.from("ministries").select("id, name"));
  return new Map((rows ?? []).map((m) => [m.id, m.name]));
}

/** Names of approved uploaders; RLS hides anyone else, who shows as a former member. */
async function peopleNames(caller: FilesCaller, rows: readonly FileRow[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.map((r) => r.uploaded_by).filter((v): v is string => Boolean(v)))];
  if (ids.length === 0) return new Map();
  const people = must(await caller.supabase.from("profiles").select("id, full_name").in("id", ids));
  return new Map((people ?? []).map((p) => [p.id, p.full_name]));
}

/**
 * Entries for the rows, with one batch of signed thumbnail links for the
 * images. Rows in a sensitive folder never get a thumbnail: each view of one
 * goes through viewUrl and is recorded.
 */
async function entriesWithThumbs(
  caller: FilesCaller,
  rows: readonly FileRow[],
  people: ReadonlyMap<string, string>,
  sensitive: ReadonlySet<string>,
  folders?: ReadonlyMap<string, string>,
): Promise<FileEntry[]> {
  const paths = rows
    .filter((r) => r.storage_path && previewOf(r.mime) === "image" && !sensitive.has(r.folder_id))
    .map((r) => r.storage_path as string);
  const thumbs = await signThumbs(caller, paths);
  return rows.map((r) => {
    const thumbUrl = r.storage_path ? thumbs.get(r.storage_path) : undefined;
    const entry = fileEntry(r, people, folders);
    return thumbUrl ? { ...entry, thumbUrl } : entry;
  });
}

/** Every folder the caller can see, and file-name search results when there's a query. */
export function loadLibrary(query: string): Promise<FilesLoad<LibraryData>> {
  return withCaller("library", async (caller): Promise<FilesLoad<LibraryData>> => {
    const [folders, names] = await Promise.all([
      caller.supabase.from("folders").select(FOLDER_COLUMNS).limit(FOLDER_LIMIT).then(must<FolderRow[]>),
      ministryNames(caller),
    ]);
    const sorted = sortFolders(folders ?? []);
    if (!query) return { kind: "ok", data: { folders: sorted.map((f) => folderCard(f, names)), query, results: null } };

    // Sensitive folders' files never reach search. RLS hides them too unless
    // the folder is open in the current unlock; this keeps them out even then.
    const sensitive = new Set(sorted.filter((f) => f.sensitive === true).map((f) => f.id));
    const search = caller.supabase.from("files").select(FILE_COLUMNS).ilike("name", likePattern(query));
    const filtered = sensitive.size > 0 ? search.not("folder_id", "in", `(${[...sensitive].join(",")})`) : search;
    const rows = must<FileRow[]>(await filtered.order("created_at", { ascending: false }).limit(SEARCH_LIMIT));
    const people = await peopleNames(caller, rows ?? []);
    const folderNames = new Map(sorted.map((f) => [f.id, f.name]));
    const lowered = query.toLowerCase();
    return {
      kind: "ok",
      data: {
        query,
        folders: sorted.filter((f) => f.name.toLowerCase().includes(lowered)).map((f) => folderCard(f, names)),
        results: await entriesWithThumbs(caller, rows ?? [], people, sensitive, folderNames),
      },
    };
  });
}

/**
 * Whether the caller has a verified TOTP factor, so the unlock screen can ask for a code.
 * While viewing as someone, auth's factors are the admin's own: use the person's instead.
 */
async function hasTotp(caller: FilesCaller): Promise<boolean> {
  const viewingAs = (await getPortalViewer())?.viewingAs;
  if (viewingAs) return viewingAs.mfaEnrolled;
  const listed = await caller.supabase.auth.mfa.listFactors();
  if (listed.error) throw new ReadFailed(listed.error);
  return planTotpSetup(listed.data?.all ?? []).verifiedId !== null;
}

/**
 * For a sensitive folder: null when it's unlocked and the open is recorded
 * (the files select policy needs that record first), the locked card when
 * there's no current unlock (also when it ended mid-load), or "error" when
 * the record fails while still unlocked.
 */
async function openSensitive(
  caller: FilesCaller,
  folder: FolderRow,
  names: ReadonlyMap<string, string>,
): Promise<{ lockAt: string } | LockedFolder | { kind: "error" }> {
  const locked = async (): Promise<LockedFolder> => ({
    kind: "locked",
    folder: folderCard(folder, names),
    hasFactor: await hasTotp(caller),
  });
  // While viewing as someone the folder stays closed: an open is recorded (a write),
  // and the admin's own unlock never applies to the person's view.
  if ((await getPortalViewer())?.viewingAs) return locked();
  const until = await unlockUntil(caller, folder.id);
  if (!until) return locked();
  if (await logSensitive(caller, "folder_open", folder.id)) return { lockAt: until };
  // The unlock can end between the check and the record; show the code
  // screen then, and keep "error" for a record that fails while unlocked.
  return (await unlockUntil(caller, folder.id)) ? { kind: "error" } : locked();
}

/** One folder with its files and what the caller may do there, or the locked card for a sensitive folder. */
export function loadFolder(folderId: string): Promise<FolderLoad> {
  if (!z.uuid().safeParse(folderId).success) return Promise.resolve({ kind: "not_found" });
  return withCaller("folder", async (caller): Promise<FolderLoad> => {
    const folder = must<FolderRow | null>(
      await caller.supabase.from("folders").select(FOLDER_COLUMNS).eq("id", folderId).maybeSingle(),
    );
    if (!folder) return { kind: "not_found" };
    const names = await ministryNames(caller);
    const sensitive = folder.sensitive === true;
    let lockAt: string | null = null;
    if (sensitive) {
      const opened = await openSensitive(caller, folder, names);
      if ("kind" in opened) return opened;
      lockAt = opened.lockAt;
    }
    const [files, canUpload, canManage] = await Promise.all([
      caller.supabase
        .from("files")
        .select(FILE_COLUMNS)
        .eq("folder_id", folderId)
        .order("created_at", { ascending: false })
        .then(must<FileRow[]>),
      allowed(caller, "can_upload_to", folderId),
      allowed(caller, "can_manage_folder", folderId),
    ]);
    const people = await peopleNames(caller, files ?? []);
    const churchWide = folder.ministry_id === null;
    const canDelete = churchWide ? caller.admin : canManage;
    return {
      kind: "ok",
      data: {
        folder: folderCard(folder, names),
        files: await entriesWithThumbs(caller, files ?? [], people, new Set(sensitive ? [folderId] : [])),
        canUpload,
        canDelete,
        deleteNote: churchWide && !caller.admin ? ASK_ADMIN_NOTE : null,
        lockAt,
      },
    };
  });
}

export type FolderMetadata = { id: string; name: string; sensitive: boolean };

/**
 * The folder's name and switch for page metadata only. Never records an open
 * and reads no files, so a title can't unlock or log anything. One read per
 * request (React cache). Null on any miss or error.
 */
export const readFolderForMetadata = cache(async (folderId: string): Promise<FolderMetadata | null> => {
  if (!z.uuid().safeParse(folderId).success) return null;
  try {
    const caller = await filesCaller();
    if (!caller) return null;
    const { data, error } = await caller.supabase.from("folders").select("id, name, sensitive").eq("id", folderId).maybeSingle();
    if (error) throw error;
    return data ? { id: data.id, name: data.name, sensitive: data.sensitive === true } : null;
  } catch (err) {
    logFilesFailure("folder metadata load", err);
    return null;
  }
});
