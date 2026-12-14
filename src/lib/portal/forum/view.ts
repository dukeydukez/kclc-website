// Pure shaping and permission rules for the forum, shared by the loaders, the
// actions and the screens. The rules mirror the forum guards and RLS policies
// (20261215000100_portal_forum.sql) so the screens only offer what the
// database will accept: content edits are the author's or a super admin's
// (20261216000400), attachments the author's alone, the author or an admin
// removes, and only an admin pins, locks or restores.
import type { ForumCategory } from "../database.aliases";
import { formatBytes } from "../files/rules";
import { formatDay, kindOf } from "../files/view";
import { renderPostMarkdown } from "../updates/markdown";
import { categoryInfo } from "./categories";

// Forum posts link bare web addresses as well as Markdown links.
const FORUM_MARKDOWN = { autolink: true } as const;

const FORMER = "A former member";

export const THREAD_LIST_COLUMNS =
  "id, category, title, author_id, pinned, locked, removed_at, removed_by, created_at, edited_at, last_activity_at";
export const THREAD_COLUMNS = `${THREAD_LIST_COLUMNS}, body`;
export const REPLY_COLUMNS = "id, thread_id, author_id, body, created_at, edited_at, removed_at, removed_by";
export const ATTACHMENT_COLUMNS = "id, thread_id, reply_id, name, size_bytes, mime";

export type ThreadListRow = {
  id: string;
  category: ForumCategory;
  title: string;
  author_id: string | null;
  pinned: boolean;
  locked: boolean;
  removed_at: string | null;
  removed_by: string | null;
  created_at: string;
  edited_at: string | null;
  last_activity_at: string;
};
export type ThreadRow = ThreadListRow & { body: string };
export type ReplyRow = {
  id: string;
  thread_id: string;
  author_id: string | null;
  body: string;
  created_at: string;
  edited_at: string | null;
  removed_at: string | null;
  removed_by: string | null;
};
export type AttachmentRow = { id: string; thread_id: string; reply_id: string | null; name: string; size_bytes: number; mime: string };

/** The signed-in, approved person. */
/** `aal2`: the session passed two-step sign-in. An admin at aal1 is regular staff here. */
export type ForumViewer = { uid: string; admin: boolean; superAdmin: boolean; aal2: boolean };

/** The viewer from the signed-in caller. */
export function forumViewer(caller: { uid: string; admin: boolean; superAdmin: boolean; aal2: boolean }): ForumViewer {
  return { uid: caller.uid, admin: caller.admin, superAdmin: caller.superAdmin, aal2: caller.aal2 };
}

export type ForumAttachment = { id: string; name: string; kind: string; size: string };

type Removal = {
  removed: boolean;
  /** Who removed it: the author's id means "Removed by the author", anyone else an admin. */
  removedBy: string | null;
};

export type ThreadListEntry = Removal & {
  id: string;
  category: ForumCategory;
  categoryLabel: string;
  categorySlug: string;
  title: string;
  author: string;
  authorId: string | null;
  /** False for a former member: the author's profile isn't readable, so there's no name or face. */
  authorKnown: boolean;
  /** A signed picture link, or null for initials. */
  authorAvatarUrl: string | null;
  startedOn: string;
  lastActivityOn: string;
  replyCount: number;
  pinned: boolean;
  locked: boolean;
};

export type ThreadEntry = Omit<ThreadListEntry, "replyCount" | "startedOn"> & {
  /** Safe HTML from renderPostMarkdown. */
  html: string;
  /** The Markdown source for the inline editor: a live post the viewer may edit, else null. */
  source: string | null;
  postedOn: string;
  edited: boolean;
  attachments: ForumAttachment[];
  canEdit: boolean;
  /** Adding files: the author's own live post only, never a super admin's edit. */
  canAttach: boolean;
  canRemove: boolean;
  /** Pin, lock and restore. */
  canModerate: boolean;
  canReply: boolean;
};

export type ReplyEntry = Removal & {
  id: string;
  threadId: string;
  html: string;
  /** The Markdown source for the inline editor: a live post the viewer may edit, else null. */
  source: string | null;
  author: string;
  authorId: string | null;
  /** False for a former member: the author's profile isn't readable, so there's no name or face. */
  authorKnown: boolean;
  /** A signed picture link, or null for initials. */
  authorAvatarUrl: string | null;
  postedOn: string;
  edited: boolean;
  attachments: ForumAttachment[];
  canEdit: boolean;
  /** Adding files: the author's own live post only, never a super admin's edit. */
  canAttach: boolean;
  canRemove: boolean;
  canRestore: boolean;
};

export type EntryContext = {
  viewer: ForumViewer;
  people: ReadonlyMap<string, string>;
  /** Signed picture links by author id, approved authors only. */
  avatars?: ReadonlyMap<string, string>;
  /** By reply id, or by thread id for the thread's own body. */
  attachments: ReadonlyMap<string, readonly AttachmentRow[]>;
};

/** Pin, lock, restore and removing someone else's post: admins at aal2 only, as the forum guards require. */
export function canModerate(v: ForumViewer): boolean {
  return v.admin && v.aal2;
}

function isAuthor(v: ForumViewer, authorId: string | null): boolean {
  return authorId !== null && authorId === v.uid;
}

/** Title, body and category edits: the author, or a super admin at aal2. Plain admins don't. */
export function canEditPost(v: ForumViewer, authorId: string | null): boolean {
  return isAuthor(v, authorId) || (v.superAdmin && v.aal2);
}

/** Pinned first, then newest activity first. Returns a new array. */
export function sortThreads<T extends { pinned: boolean; last_activity_at: string }>(threads: readonly T[]): T[] {
  return [...threads].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.last_activity_at.localeCompare(a.last_activity_at));
}

const authorOf = (authorId: string | null, people: ReadonlyMap<string, string>) => (authorId && people.get(authorId)) || FORMER;
const knownAuthor = (authorId: string | null, people: ReadonlyMap<string, string>) => Boolean(authorId && people.has(authorId));
const avatarOf = (authorId: string | null, avatars: ReadonlyMap<string, string> | undefined) =>
  (authorId && avatars?.get(authorId)) || null;

const attachmentsOf = (rows: readonly AttachmentRow[] | undefined): ForumAttachment[] =>
  (rows ?? []).map((a) => ({ id: a.id, name: a.name, kind: kindOf(a.mime), size: formatBytes(a.size_bytes) }));

function canRemove(v: ForumViewer, row: { author_id: string | null; removed_at: string | null }): boolean {
  return row.removed_at === null && (isAuthor(v, row.author_id) || canModerate(v));
}

export function threadListEntry(
  row: ThreadListRow,
  replyCount: number,
  people: ReadonlyMap<string, string>,
  avatars?: ReadonlyMap<string, string>,
): ThreadListEntry {
  const category = categoryInfo(row.category);
  return {
    id: row.id,
    category: row.category,
    categoryLabel: category.label,
    categorySlug: category.slug,
    title: row.title,
    author: authorOf(row.author_id, people),
    authorId: row.author_id,
    authorKnown: knownAuthor(row.author_id, people),
    authorAvatarUrl: avatarOf(row.author_id, avatars),
    startedOn: formatDay(row.created_at),
    lastActivityOn: formatDay(row.last_activity_at),
    replyCount,
    pinned: row.pinned,
    locked: row.locked,
    removed: row.removed_at !== null,
    removedBy: row.removed_by,
  };
}

export function threadEntry(row: ThreadRow, ctx: EntryContext): ThreadEntry {
  const { replyCount: _count, startedOn: _started, ...base } = threadListEntry(row, 0, ctx.people, ctx.avatars);
  const live = row.removed_at === null;
  const canEdit = live && canEditPost(ctx.viewer, row.author_id);
  return {
    ...base,
    html: renderPostMarkdown(row.body, FORUM_MARKDOWN),
    source: canEdit ? row.body : null,
    postedOn: formatDay(row.created_at),
    edited: row.edited_at !== null,
    attachments: attachmentsOf(ctx.attachments.get(row.id)),
    canEdit,
    canAttach: live && isAuthor(ctx.viewer, row.author_id),
    canRemove: canRemove(ctx.viewer, row),
    canModerate: canModerate(ctx.viewer),
    canReply: live && (!row.locked || canModerate(ctx.viewer)),
  };
}

export function replyEntry(row: ReplyRow, ctx: EntryContext): ReplyEntry {
  const live = row.removed_at === null;
  const canEdit = live && canEditPost(ctx.viewer, row.author_id);
  return {
    id: row.id,
    threadId: row.thread_id,
    html: renderPostMarkdown(row.body, FORUM_MARKDOWN),
    source: canEdit ? row.body : null,
    author: authorOf(row.author_id, ctx.people),
    authorId: row.author_id,
    authorKnown: knownAuthor(row.author_id, ctx.people),
    authorAvatarUrl: avatarOf(row.author_id, ctx.avatars),
    postedOn: formatDay(row.created_at),
    edited: row.edited_at !== null,
    removed: !live,
    removedBy: row.removed_by,
    attachments: attachmentsOf(ctx.attachments.get(row.id)),
    canEdit,
    canAttach: live && isAuthor(ctx.viewer, row.author_id),
    canRemove: canRemove(ctx.viewer, row),
    canRestore: !live && canModerate(ctx.viewer),
  };
}
