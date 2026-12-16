import "server-only";

// Turns post rows into feed entries for the caller: author names, attachments,
// and, for the caller's own posts, the folder their attachments would go to
// (only when that folder exists and can_upload_to says yes).
import { allowed } from "../files/checks";
import type { FolderRow } from "../files/view";
import type { UpdatesCaller } from "./session";
import {
  ATTACHMENT_COLUMNS,
  type AttachTarget,
  type AttachmentRow,
  type MinistryRef,
  type PostEntry,
  type PostRow,
  type Viewer,
  attachFolderFor,
  postEntry,
  sortPosts,
} from "./view";

const FOLDER_COLUMNS = "id, name, ministry_id, visibility, sort_order, sensitive";

export class ReadFailed extends Error {
  constructor(readonly cause: unknown) {
    super("read failed");
  }
}

export function must<T>(result: { data: T | null; error: unknown }): T {
  if (result.error) throw new ReadFailed(result.error);
  return result.data as T;
}

async function people(caller: UpdatesCaller, rows: readonly PostRow[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.map((r) => r.author_id).filter((v): v is string => Boolean(v)))];
  if (ids.length === 0) return new Map();
  const found = must(await caller.supabase.from("profiles").select("id, full_name").in("id", ids));
  return new Map((found ?? []).map((p) => [p.id, p.full_name]));
}

async function attachments(caller: UpdatesCaller, rows: readonly PostRow[]): Promise<Map<string, AttachmentRow[]>> {
  if (rows.length === 0) return new Map();
  const found = must<AttachmentRow[]>(
    await caller.supabase
      .from("files")
      .select(ATTACHMENT_COLUMNS)
      .in("post_id", rows.map((r) => r.id))
      .order("created_at"),
  );
  return (found ?? []).reduce((map, a) => {
    if (!a.post_id) return map;
    return new Map(map).set(a.post_id, [...(map.get(a.post_id) ?? []), a]);
  }, new Map<string, AttachmentRow[]>());
}

/** Attach targets for the caller's own posts, each cleared with can_upload_to. */
async function attachTargets(caller: UpdatesCaller, rows: readonly PostRow[]): Promise<Map<string, AttachTarget>> {
  const mine = rows.filter((r) => r.author_id === caller.uid);
  if (mine.length === 0) return new Map();
  const folders = must<FolderRow[]>(await caller.supabase.from("folders").select(FOLDER_COLUMNS));
  const picks = mine.map((r) => [r.id, attachFolderFor(r.ministry_id, folders ?? [])] as const);
  const folderIds = [...new Set(picks.flatMap(([, f]) => (f ? [f.id] : [])))];
  const ok = new Map(await Promise.all(folderIds.map(async (id) => [id, await allowed(caller, "can_upload_to", id)] as const)));
  return new Map(
    picks.flatMap(([postId, f]) => (f && ok.get(f.id) ? [[postId, { folderId: f.id, folderName: f.name }] as const] : [])),
  );
}

export async function feedEntries(
  caller: UpdatesCaller,
  viewer: Viewer,
  rows: readonly PostRow[],
  ministries: ReadonlyMap<string, MinistryRef>,
): Promise<PostEntry[]> {
  const [names, files, attach] = await Promise.all([people(caller, rows), attachments(caller, rows), attachTargets(caller, rows)]);
  return sortPosts(rows).map((r) => postEntry(r, { viewer, ministries, people: names, attachments: files, attach }));
}
