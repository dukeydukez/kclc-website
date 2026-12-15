// Fixture rows for the dev-only forum previews, run through the same builders
// as the live loaders. Every name here is invented.
import { PREVIEW_AVATARS } from "@/app/portal/preview/fixtures";
import { PREVIEW_VIEWER } from "@/app/portal/preview/viewer";
import { WORD_BODY, WORD_TITLE } from "./drafts/fixtures";
import type { ForumCategory } from "@/lib/portal/database.aliases";
import type { ForumListPage, ThreadDetail } from "@/lib/portal/forum/load";
import {
  type AttachmentRow,
  type ForumViewer,
  type ReplyRow,
  type ThreadRow,
  replyEntry,
  sortThreads,
  threadEntry,
  threadListEntry,
} from "@/lib/portal/forum/view";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const ME = id(951);
const ELENA = id(952);
/** The admin viewer is the one preview viewer every other preview uses. */
const ADMIN = id(956);
const PEOPLE = new Map([
  [ME, "Tamsin Okafor"],
  [ELENA, "Elena Rossiter"],
  [ADMIN, PREVIEW_VIEWER.fullName],
  [id(953), "Desmond Achebe"],
  [id(954), "Priya Lalonde"],
  [id(955), "Marcus Vance"],
]);

/** Pictures for some authors; the rest show initials. Placeholders only, never a face. */
const AVATARS = new Map<string, string>([
  [ADMIN, PREVIEW_AVATARS.arches],
  [ELENA, PREVIEW_AVATARS.weave],
  [id(954), PREVIEW_AVATARS.dots],
]);

export const STAFF_VIEWER: ForumViewer = { uid: ME, admin: false, superAdmin: false, aal2: false };
export const ADMIN_VIEWER: ForumViewer = { uid: ADMIN, admin: true, superAdmin: false, aal2: true };

/** The thread the thread preview opens. */
export const PREVIEW_THREAD = id(701);

const row = (n: number, over: Partial<ThreadRow>): ThreadRow => ({
  id: id(n),
  category: "general",
  title: "",
  body: "",
  author_id: id(953),
  pinned: false,
  locked: false,
  removed_at: null,
  removed_by: null,
  created_at: "2026-12-08T15:00:00Z",
  edited_at: null,
  last_activity_at: "2026-12-08T15:00:00Z",
  ...over,
});

const THREADS: ThreadRow[] = [
  row(701, {
    category: "help",
    title: "Where should the worship team park on Sunday mornings?",
    author_id: ME,
    body: "The side lot fills up by 9:15 now that the second service has grown.\n\nCould the worship team use the **east lot** behind the gym from January? It would free the front rows of the main lot for first-time guests.\n\n- Rehearsal starts at 8:00\n- We usually have six cars\n- The gym door is unlocked from 7:30",
    created_at: "2026-12-11T14:00:00Z",
    edited_at: "2026-12-11T16:30:00Z",
    last_activity_at: "2026-12-13T18:00:00Z",
  }),
  row(702, {
    title: "Watch Night: who is covering the welcome table?",
    author_id: ELENA,
    pinned: true,
    body: "Please reply with the hour you can take.",
    created_at: "2026-12-09T15:00:00Z",
    last_activity_at: "2026-12-12T20:00:00Z",
  }),
  row(703, {
    category: "prayer",
    title: "Praying for families travelling over the holidays",
    author_id: id(954),
    body: "Add a name or a city if you’d like us to pray with you.",
    created_at: "2026-12-10T12:00:00Z",
    last_activity_at: "2026-12-13T09:00:00Z",
  }),
  row(704, {
    category: "ideas",
    title: "A quiet room for parents during the 11:00 service",
    author_id: id(955),
    body: "The old library could work with a speaker feed.",
    created_at: "2026-12-07T15:00:00Z",
    last_activity_at: "2026-12-11T15:00:00Z",
  }),
  row(705, {
    category: "upcoming",
    title: "Consecration fast: daily guide drafts",
    author_id: id(953),
    locked: true,
    body: "Drafts are final now. Thank you for the notes.",
    created_at: "2026-12-01T15:00:00Z",
    last_activity_at: "2026-12-10T15:00:00Z",
  }),
  row(706, {
    title: "Selling raffle tickets in the lobby",
    author_id: id(955),
    removed_at: "2026-12-12T15:00:00Z",
    removed_by: ADMIN,
    body: "Who wants to buy tickets for my school fundraiser?",
    created_at: "2026-12-12T14:00:00Z",
    last_activity_at: "2026-12-12T14:00:00Z",
  }),
];

const REPLY_COUNTS = new Map([
  [id(701), 3],
  [id(702), 7],
  [id(703), 12],
  [id(704), 2],
  [id(705), 5],
  [id(706), 0],
]);

/** One page of the list. Staff never receive removed threads; admins do. */
export function previewList(
  category: ForumCategory | null,
  { admin, empty, q = null }: { admin: boolean; empty: boolean; q?: string | null },
): ForumListPage {
  const needle = q?.toLowerCase() ?? null;
  const rows = empty
    ? []
    : THREADS.filter(
        (t) =>
          (category === null || t.category === category) &&
          (admin || t.removed_at === null) &&
          (needle === null || t.title.toLowerCase().includes(needle)),
      );
  return {
    threads: sortThreads(rows).map((t) => threadListEntry(t, REPLY_COUNTS.get(t.id) ?? 0, PEOPLE, AVATARS)),
    category,
    page: 1,
    hasMore: false,
    q,
  };
}

const reply = (n: number, over: Partial<ReplyRow>): ReplyRow => ({
  id: id(n),
  thread_id: PREVIEW_THREAD,
  author_id: id(954),
  body: "",
  created_at: "2026-12-12T15:00:00Z",
  edited_at: null,
  removed_at: null,
  removed_by: null,
  ...over,
});

const REPLIES: ReplyRow[] = [
  reply(801, {
    author_id: id(954),
    body: "The east lot works for the children’s team too. We could share it until 9:30.",
    created_at: "2026-12-11T18:00:00Z",
  }),
  reply(802, {
    author_id: ME,
    body: "That works. I’ll ask facilities about the gym door.",
    created_at: "2026-12-12T13:00:00Z",
  }),
  reply(803, {
    author_id: id(955),
    body: "Off topic: anyone want to buy a used keyboard?",
    created_at: "2026-12-12T21:00:00Z",
    removed_at: "2026-12-12T22:00:00Z",
    removed_by: ADMIN,
  }),
  reply(804, {
    author_id: id(953),
    body: "Posted the wrong week, sorry.",
    created_at: "2026-12-13T10:00:00Z",
    removed_at: "2026-12-13T10:05:00Z",
    removed_by: id(953),
  }),
  reply(805, {
    author_id: ADMIN,
    body: "Facilities said yes. The east lot is ours from **January 3**.",
    created_at: "2026-12-13T18:00:00Z",
  }),
];

const ATTACHMENTS: AttachmentRow[] = [
  { id: id(901), thread_id: PREVIEW_THREAD, reply_id: null, name: "east-lot-map.pdf", size_bytes: 482_000, mime: "application/pdf" },
  { id: id(902), thread_id: PREVIEW_THREAD, reply_id: null, name: "Sunday parking rota 2027.xlsx", size_bytes: 31_500, mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
  { id: id(903), thread_id: PREVIEW_THREAD, reply_id: id(805), name: "gym-door-photo.jpg", size_bytes: 2_310_000, mime: "image/jpeg" },
];

export type ThreadState = "default" | "locked" | "removed" | "limit" | "attachments" | "word";

/** The Word This Week once posted: the December 13 draft, live in General under the admin who pressed Post. */
const WORD_THREAD = row(701, {
  title: WORD_TITLE,
  body: WORD_BODY,
  author_id: ADMIN,
  created_at: "2026-12-14T15:12:00Z",
  last_activity_at: "2026-12-14T15:12:00Z",
});

/**
 * The thread preview. `removed` is admin only (staff can't open a removed
 * thread), so it always renders as an admin who removed it.
 */
export function previewThread(state: ThreadState, admin: boolean): ThreadDetail {
  const viewer = admin || state === "removed" ? ADMIN_VIEWER : STAFF_VIEWER;
  const base = state === "word" ? WORD_THREAD : THREADS[0];
  const thread: ThreadRow = {
    ...base,
    locked: state === "locked",
    ...(state === "removed" ? { removed_at: "2026-12-13T19:00:00Z", removed_by: ADMIN } : {}),
  };
  const files = state === "attachments" ? ATTACHMENTS : [];
  const attachments = files.reduce((map, a) => new Map(map).set(a.reply_id ?? a.thread_id, [...(map.get(a.reply_id ?? a.thread_id) ?? []), a]), new Map<string, AttachmentRow[]>());
  const ctx = { viewer, people: PEOPLE, avatars: AVATARS, attachments };
  const replies = state === "word" ? [] : REPLIES.filter((r) => viewer.admin || r.removed_at === null);
  return { thread: threadEntry(thread, ctx), replies: replies.map((r) => replyEntry(r, ctx)) };
}
