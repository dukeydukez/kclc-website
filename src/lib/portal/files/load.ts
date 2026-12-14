import "server-only";

// Reads for the file library, made as the signed-in person: RLS returns only
// folders and files they can see. Fails closed: any read error is "error".
import { z } from "zod";
import { allowed } from "./checks";
import { ASK_ADMIN_NOTE } from "./copy";
import { type FilesCaller, filesCaller, logFilesFailure } from "./session";
import { signThumbs } from "./upload";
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

export type LibraryData = { folders: FolderCard[]; query: string; results: FileEntry[] | null };
export type FolderData = {
  folder: FolderCard;
  files: FileEntry[];
  canUpload: boolean;
  /** Delete controls show only when true; the server checks again. */
  canDelete: boolean;
  /** Shown in place of delete controls in church-wide folders for non-admins. */
  deleteNote: string | null;
};

const FOLDER_COLUMNS = "id, name, ministry_id, visibility, sort_order";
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

async function withCaller<T>(where: string, read: (caller: FilesCaller) => Promise<FilesLoad<T>>): Promise<FilesLoad<T>> {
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

/** Entries for the rows, with one batch of signed thumbnail links for the images. */
async function entriesWithThumbs(
  caller: FilesCaller,
  rows: readonly FileRow[],
  people: ReadonlyMap<string, string>,
  folders?: ReadonlyMap<string, string>,
): Promise<FileEntry[]> {
  const paths = rows.filter((r) => r.storage_path && previewOf(r.mime) === "image").map((r) => r.storage_path as string);
  const thumbs = await signThumbs(caller, paths);
  return rows.map((r) => {
    const thumbUrl = r.storage_path ? thumbs.get(r.storage_path) : undefined;
    const entry = fileEntry(r, people, folders);
    return thumbUrl ? { ...entry, thumbUrl } : entry;
  });
}

/** Every folder the caller can see, and file-name search results when there's a query. */
export function loadLibrary(query: string): Promise<FilesLoad<LibraryData>> {
  return withCaller<LibraryData>("library", async (caller) => {
    const [folders, names] = await Promise.all([
      caller.supabase.from("folders").select(FOLDER_COLUMNS).limit(FOLDER_LIMIT).then(must<FolderRow[]>),
      ministryNames(caller),
    ]);
    const sorted = sortFolders(folders ?? []);
    if (!query) return { kind: "ok", data: { folders: sorted.map((f) => folderCard(f, names)), query, results: null } };

    const rows = must<FileRow[]>(
      await caller.supabase
        .from("files")
        .select(FILE_COLUMNS)
        .ilike("name", likePattern(query))
        .order("created_at", { ascending: false })
        .limit(SEARCH_LIMIT),
    );
    const people = await peopleNames(caller, rows ?? []);
    const folderNames = new Map(sorted.map((f) => [f.id, f.name]));
    const lowered = query.toLowerCase();
    return {
      kind: "ok",
      data: {
        query,
        folders: sorted.filter((f) => f.name.toLowerCase().includes(lowered)).map((f) => folderCard(f, names)),
        results: await entriesWithThumbs(caller, rows ?? [], people, folderNames),
      },
    };
  });
}

/** One folder with its files and what the caller may do there. */
export function loadFolder(folderId: string): Promise<FilesLoad<FolderData>> {
  if (!z.uuid().safeParse(folderId).success) return Promise.resolve({ kind: "not_found" });
  return withCaller<FolderData>("folder", async (caller) => {
    const folder = must<FolderRow | null>(
      await caller.supabase.from("folders").select(FOLDER_COLUMNS).eq("id", folderId).maybeSingle(),
    );
    if (!folder) return { kind: "not_found" };
    const [files, names, canUpload, canManage] = await Promise.all([
      caller.supabase
        .from("files")
        .select(FILE_COLUMNS)
        .eq("folder_id", folderId)
        .order("created_at", { ascending: false })
        .then(must<FileRow[]>),
      ministryNames(caller),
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
        files: await entriesWithThumbs(caller, files ?? [], people),
        canUpload,
        canDelete,
        deleteNote: churchWide && !caller.admin ? ASK_ADMIN_NOTE : null,
      },
    };
  });
}
