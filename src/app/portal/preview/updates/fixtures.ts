// Fixture rows for the dev-only updates and ministry previews, run through the
// same builders as the live loaders.
import { buildItems, type CalendarEventRow } from "@/lib/portal/calendar/view";
import { DAY_MS } from "@/lib/portal/calendar/zone";
import type { FolderData } from "@/lib/portal/files/load";
import { type FileRow, fileEntry, folderCard } from "@/lib/portal/files/view";
import type { FeedData, MinistryData, PostFormData } from "@/lib/portal/updates/load";
import { CHURCH_WIDE_VALUE } from "@/lib/portal/updates/schema";
import { type AttachmentRow, type MinistryRef, type PostRow, type Viewer, postEntry, sortPosts } from "@/lib/portal/updates/view";
import { PREVIEW_VIEWER } from "../viewer";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const YOUTH = id(101);
const WORSHIP = id(102);
const MINISTRIES = new Map<string, MinistryRef>([
  [YOUTH, { name: "Youth", slug: "youth" }],
  [WORSHIP, { name: "Worship", slug: "worship" }],
  [id(103), { name: "Marriage and Family", slug: "marriage-and-family" }],
]);
const ME = id(903);
// The preview cast is invented. Each person keeps one role on every preview
// screen: Pastor Marcus Reid (Executive Pastor), Odette Fraser (Operations
// Coordinator), Keisha Campbell-Richards (Youth Pastor), Samuel Osei (Worship
// Leader), Jordan Clarke (Media Lead).
const PEOPLE = new Map([
  [id(901), "Odette Fraser"],
  [id(902), "Pastor Marcus Reid"],
  [ME, PREVIEW_VIEWER.fullName],
  [id(904), "Samuel Osei"],
]);
/** The shared preview viewer leads Youth and holds leadership. */
const VIEWER: Viewer = { uid: ME, admin: PREVIEW_VIEWER.isAdmin, leadership: true, leadOf: new Set([YOUTH]) };
const YOUTH_FOLDER = { folderId: id(307), folderName: "Youth" };

const post = (n: number, over: Partial<PostRow>): PostRow => ({
  id: id(n),
  ministry_id: null,
  author_id: id(902),
  title: "",
  body: "",
  priority: null,
  pinned: false,
  created_at: "2026-12-10T15:00:00Z",
  edited_at: null,
  ...over,
});

const POSTS: PostRow[] = [
  post(601, {
    title: "Watch Night service: December 31 at 10 PM",
    body: "Join us as we close 2026 in prayer and step into a year of\u00a0**Consecration**.\n\n“Behold, I will do a new thing; now it shall spring forth.” Isaiah 43:19 (KJV)\n\n- Doors open at 9:30 PM\n- Ministry leads, please arrive by 9 PM for the walkthrough\n- Childcare runs until midnight",
    priority: "impact",
    pinned: true,
    created_at: "2026-12-12T14:00:00Z",
  }),
  post(602, {
    ministry_id: YOUTH,
    author_id: ME,
    title: "Youth retreat permission forms are in the folder",
    body: "Parents need to sign and return the form by *January 10*. Questions go to [youth@kclcministries.org](mailto:youth@kclcministries.org).",
    priority: "growth",
    created_at: "2026-12-11T20:30:00Z",
    edited_at: "2026-12-12T01:15:00Z",
  }),
  post(603, {
    author_id: id(901),
    title: "2027 ministry planning forms are due January 15",
    body: "Every ministry lead needs to submit a 2027 plan. Use the [planning form](https://forms.office.com/) and save a copy in your ministry folder.\n\n1. Fill in the form\n2. Upload the PDF\n3. Tell Operations it’s done",
    created_at: "2026-12-09T16:00:00Z",
  }),
  post(604, {
    ministry_id: WORSHIP,
    author_id: id(904),
    title: "Rehearsals move to Thursday evenings starting the first week of January for the whole worship and production team",
    body: "Same time, 7 PM, in the main church area.",
    created_at: "2026-12-08T23:00:00Z",
  }),
];

const ATTACHMENTS = new Map<string, AttachmentRow[]>([
  [id(602), [{ id: id(701), post_id: id(602), name: "Youth retreat permission form 2027.pdf", size_bytes: 184_320, mime: "application/pdf" }]],
]);

const entries = (rows: readonly PostRow[]) =>
  sortPosts(rows).map((r) =>
    postEntry(r, {
      viewer: VIEWER,
      ministries: MINISTRIES,
      people: PEOPLE,
      attachments: ATTACHMENTS,
      attach: new Map([[id(602), YOUTH_FOLDER]]),
    }),
  );

const CHANNELS = [
  { value: CHURCH_WIDE_VALUE, label: "Church-wide" },
  ...[...MINISTRIES.values()].map((m) => ({ value: m.slug, label: m.name })),
];

export function previewFeed(channel: string, empty = false): FeedData {
  const ministry = [...MINISTRIES.entries()].find(([, m]) => m.slug === channel)?.[0];
  const rows = POSTS.filter((p) => (channel === CHURCH_WIDE_VALUE ? p.ministry_id === null : ministry ? p.ministry_id === ministry : true));
  return { posts: empty ? [] : entries(rows), channels: CHANNELS, channel, canPost: true };
}

export function previewForm(): PostFormData {
  return {
    channels: [
      { value: CHURCH_WIDE_VALUE, label: "Church-wide" },
      { value: YOUTH, label: "Youth" },
    ],
    initial: { title: "", body: "", ministryId: YOUTH, priority: "" },
  };
}

export function previewEditForm(): PostFormData {
  const row = POSTS[1];
  return { postId: row.id, channels: [], channelLabel: "Youth", initial: { title: row.title, body: row.body, ministryId: YOUTH, priority: "growth" } };
}

const event = (n: number, title: string, start: string, hours: number, over: Partial<CalendarEventRow> = {}): CalendarEventRow => ({
  id: id(n),
  title,
  notes: null,
  starts_at: start,
  ends_at: new Date(Date.parse(start) + hours * 3_600_000).toISOString(),
  all_day: false,
  recurrence: "none",
  recurrence_until: null,
  status: "confirmed",
  visibility: "staff",
  ministry_id: YOUTH,
  location_id: id(201),
  support_teams: [],
  priority: null,
  owner_id: ME,
  ...over,
});

const file = (n: number, name: string, size: number, mime: string, at: string): FileRow => ({
  id: id(n),
  folder_id: id(307),
  name,
  size_bytes: size,
  mime,
  uploaded_by: ME,
  created_at: at,
});

/** A fixed "now" so the preview is stable: December 13, 2026, noon in Toronto. */
export const PREVIEW_NOW = new Date("2026-12-13T17:00:00Z");

/** `sensitive` adds a sensitive folder the viewer can see but hasn't unlocked. */
export function previewMinistry(sensitive = false): MinistryData {
  const window = { from: PREVIEW_NOW, to: new Date(PREVIEW_NOW.getTime() + 30 * DAY_MS) };
  const events = buildItems(
    [
      event(801, "Youth night", "2026-12-18T23:30:00Z", 2, { recurrence: "weekly", recurrence_until: "2027-06-30" }),
      event(802, "Youth leaders planning meeting", "2026-12-20T19:00:00Z", 1.5, { status: "proposed", location_id: id(203) }),
    ],
    window,
    { ministries: new Map([[YOUTH, "Youth"]]), locations: new Map([[id(201), { name: "Main church area", bookable: true }], [id(203), { name: "Online", bookable: false }]]) },
    PREVIEW_NOW,
  ).slice(0, 10);
  const people = new Map([[ME, PREVIEW_VIEWER.fullName]]);
  const folder: FolderData = {
    folder: folderCard({ id: id(307), name: "Youth", ministry_id: YOUTH, visibility: "ministry", sort_order: 0 }, new Map([[YOUTH, "Youth"]])),
    files: [
      file(702, "Youth retreat permission form 2027.pdf", 184_320, "application/pdf", "2026-12-11T20:40:00Z"),
      file(703, "Youth night games list.docx", 31_744, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "2026-12-02T18:00:00Z"),
    ].map((f) => fileEntry(f, people)),
    canUpload: true,
    canDelete: true,
    deleteNote: null,
    lockAt: null,
  };
  return {
    ministry: { id: YOUTH, name: "Youth", slug: "youth", description: "Youth night, retreats and mentoring for ages 12 to 18." },
    posts: entries(POSTS.filter((p) => p.ministry_id === YOUTH)),
    folders: [folder],
    lockedFolders: sensitive
      ? [folderCard({ id: id(310), name: "Youth leaders’ pastoral notes", ministry_id: YOUTH, visibility: "ministry", sort_order: 1, sensitive: true }, new Map([[YOUTH, "Youth"]]))]
      : [],
    events,
    canPost: true,
  };
}
