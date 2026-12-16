// Pure shaping and permission rules for ministry updates. Shared by the live
// loaders, the actions and the dev preview fixtures. The rules mirror the posts
// RLS policies so the screens only offer what the database will accept.
import { PRIORITY_LABELS } from "../calendar/view";
import type { ManifestPriority } from "../database.aliases";
import { formatBytes } from "../files/rules";
import { type FolderRow, formatDay, kindOf } from "../files/view";
import { renderPostMarkdown } from "./markdown";
import { CHURCH_WIDE_VALUE } from "./schema";

export const CHURCH_WIDE_LABEL = "Church-wide";
/** Seeded in 20261214000200_portal_content.sql; church-wide attachments go here. Found by name. */
export const CHURCH_WIDE_ATTACH_FOLDER = "Templates & Forms";
const FORMER = "A former member";

export const POST_COLUMNS = "id, ministry_id, author_id, title, body, priority, pinned, created_at, edited_at";
export const ATTACHMENT_COLUMNS = "id, post_id, name, size_bytes, mime";

export type PostRow = {
  id: string;
  ministry_id: string | null;
  author_id: string | null;
  title: string;
  body: string;
  priority: ManifestPriority | null;
  pinned: boolean;
  created_at: string;
  edited_at: string | null;
};

export type AttachmentRow = { id: string; post_id: string | null; name: string; size_bytes: number; mime: string };

/** The signed-in, approved person and the ministries they lead. */
export type Viewer = { uid: string; admin: boolean; leadership: boolean; leadOf: ReadonlySet<string> };

export type AttachTarget = { folderId: string; folderName: string };
export type Attachment = { id: string; name: string; kind: string; size: string };

export type PostEntry = {
  id: string;
  title: string;
  /** Safe HTML from renderPostMarkdown. */
  html: string;
  channel: string;
  churchWide: boolean;
  ministrySlug: string | null;
  author: string;
  postedOn: string;
  edited: boolean;
  pinned: boolean;
  priority: string | null;
  attachments: Attachment[];
  canEdit: boolean;
  canPin: boolean;
  /** Where the author's attachments go; null hides the attach control. */
  attach: AttachTarget | null;
};

export type MinistryRef = { name: string; slug: string };

export type EntryContext = {
  viewer: Viewer;
  ministries: ReadonlyMap<string, MinistryRef>;
  people: ReadonlyMap<string, string>;
  attachments: ReadonlyMap<string, readonly AttachmentRow[]>;
  /** Attach targets already cleared with can_upload_to, by post id. */
  attach: ReadonlyMap<string, AttachTarget>;
};

/** posts_insert: church-wide needs leadership or above; a ministry needs its lead or an admin. */
export function canPostTo(v: Viewer, ministryId: string | null): boolean {
  return ministryId === null ? v.leadership : v.admin || v.leadOf.has(ministryId);
}

/** posts_update: the author, a lead of the post's ministry, or an admin. */
export function canEditPost(v: Viewer, row: Pick<PostRow, "author_id" | "ministry_id">): boolean {
  return row.author_id === v.uid || (row.ministry_id !== null && v.leadOf.has(row.ministry_id)) || v.admin;
}

/** Pinning is for leads of the post's ministry and admins (spec 6.4), a subset of posts_update. */
export function canPinPost(v: Viewer, row: Pick<PostRow, "ministry_id">): boolean {
  return v.admin || (row.ministry_id !== null && v.leadOf.has(row.ministry_id));
}

/** Pinned first, then newest first. Returns a new array. */
export function sortPosts<T extends Pick<PostRow, "pinned" | "created_at">>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at));
}

/**
 * The posting ministry's first folder by sort order, or Templates & Forms for
 * church-wide updates. Sensitive folders never take attachments.
 */
export function attachFolderFor(ministryId: string | null, allFolders: readonly FolderRow[]): FolderRow | null {
  const folders = allFolders.filter((f) => f.sensitive !== true);
  if (ministryId === null) {
    return folders.find((f) => f.ministry_id === null && f.name === CHURCH_WIDE_ATTACH_FOLDER) ?? null;
  }
  const own = folders
    .filter((f) => f.ministry_id === ministryId)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
  return own[0] ?? null;
}

export function postEntry(row: PostRow, ctx: EntryContext): PostEntry {
  const ministry = row.ministry_id ? ctx.ministries.get(row.ministry_id) : undefined;
  const mine = row.author_id !== null && row.author_id === ctx.viewer.uid;
  return {
    id: row.id,
    title: row.title,
    html: renderPostMarkdown(row.body),
    channel: row.ministry_id === null ? CHURCH_WIDE_LABEL : (ministry?.name ?? "Ministry"),
    churchWide: row.ministry_id === null,
    ministrySlug: ministry?.slug ?? null,
    author: (row.author_id && ctx.people.get(row.author_id)) || FORMER,
    postedOn: formatDay(row.created_at),
    edited: row.edited_at !== null,
    pinned: row.pinned,
    priority: row.priority ? PRIORITY_LABELS[row.priority] : null,
    attachments: (ctx.attachments.get(row.id) ?? []).map((a) => ({
      id: a.id,
      name: a.name,
      kind: kindOf(a.mime),
      size: formatBytes(a.size_bytes),
    })),
    canEdit: canEditPost(ctx.viewer, row),
    canPin: canPinPost(ctx.viewer, row),
    attach: mine ? (ctx.attach.get(row.id) ?? null) : null,
  };
}

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** "church-wide", a ministry slug, or "" for everything. */
export function parseChannel(value: string | string[] | undefined): string {
  if (typeof value !== "string") return "";
  return value === CHURCH_WIDE_VALUE || (value.length <= 80 && SLUG.test(value)) ? value : "";
}
