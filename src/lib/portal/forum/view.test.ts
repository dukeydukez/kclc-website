import { describe, expect, it } from "vitest";
import { type ReplyRow, type ThreadRow, canEditPost, canModerate, forumViewer, replyEntry, sortThreads, threadEntry } from "./view";

const ME = "11111111-1111-4111-8111-111111111111";
const ADMIN = "22222222-2222-4222-8222-222222222222";
const T1 = "33333333-3333-4333-8333-333333333333";

const thread = (over: Partial<ThreadRow> = {}): ThreadRow => ({
  id: T1,
  category: "prayer",
  title: "Pray for the youth retreat",
  body: "**Friday** night",
  author_id: ME,
  pinned: false,
  locked: false,
  removed_at: null,
  removed_by: null,
  created_at: "2026-12-10T15:00:00Z",
  edited_at: null,
  last_activity_at: "2026-12-10T15:00:00Z",
  ...over,
});

const reply = (over: Partial<ReplyRow> = {}): ReplyRow => ({
  id: "44444444-4444-4444-8444-444444444444",
  thread_id: T1,
  author_id: ME,
  body: "Amen",
  created_at: "2026-12-11T15:00:00Z",
  edited_at: null,
  removed_at: null,
  removed_by: null,
  ...over,
});

const SUPER = "55555555-5555-4555-8555-555555555555";
const staff = { uid: ME, admin: false, superAdmin: false, aal2: false };
const admin = { uid: ADMIN, admin: true, superAdmin: false, aal2: true };
const adminAal1 = { uid: ADMIN, admin: true, superAdmin: false, aal2: false };
const superAdmin = { uid: SUPER, admin: true, superAdmin: true, aal2: true };
const superAal1 = { uid: SUPER, admin: true, superAdmin: true, aal2: false };
const people = new Map([[ME, "Keisha"]]);

describe("forum view rules", () => {
  it("sortThreads puts pinned first, then newest activity", () => {
    const rows = [
      { id: "old", pinned: false, last_activity_at: "2026-12-01T00:00:00Z" },
      { id: "new", pinned: false, last_activity_at: "2026-12-12T00:00:00Z" },
      { id: "pin-old", pinned: true, last_activity_at: "2026-11-01T00:00:00Z" },
      { id: "pin-new", pinned: true, last_activity_at: "2026-12-05T00:00:00Z" },
    ];
    const sorted = sortThreads(rows);
    expect(sorted.map((r) => r.id)).toEqual(["pin-new", "pin-old", "new", "old"]);
    expect(rows[0].id).toBe("old");
  });

  it("only admins moderate; only the author edits, admins included", () => {
    expect(canModerate(admin)).toBe(true);
    expect(canModerate(staff)).toBe(false);
    expect(canModerate(adminAal1)).toBe(false);
    expect(canEditPost(staff, ME)).toBe(true);
    expect(canEditPost(admin, ME)).toBe(false);
    expect(canEditPost(staff, null)).toBe(false);
  });

  it("threadEntry exposes the author id and removed_by, renders the body, and sets permissions", () => {
    const removed = thread({ removed_at: "2026-12-12T00:00:00Z", removed_by: ADMIN, edited_at: "2026-12-11T00:00:00Z" });
    const entry = threadEntry(removed, { viewer: admin, people, attachments: new Map() });
    expect(entry).toMatchObject({
      id: T1,
      category: "prayer",
      categoryLabel: "Prayer & Needs",
      categorySlug: "prayer-and-needs",
      authorId: ME,
      author: "Keisha",
      removed: true,
      removedBy: ADMIN,
      edited: true,
      canEdit: false,
      canRemove: false,
      canModerate: true,
    });
    expect(entry.html).toContain("<strong>Friday</strong>");
  });

  it("an author can edit and remove a live post, not a removed one; a gone author reads as a former member", () => {
    const own = threadEntry(thread(), { viewer: staff, people, attachments: new Map() });
    expect(own).toMatchObject({ canEdit: true, canRemove: true, canModerate: false, canReply: true, removedBy: null });
    const gone = threadEntry(thread({ author_id: null }), { viewer: staff, people, attachments: new Map() });
    expect(gone).toMatchObject({ author: "A former member", authorId: null, canEdit: false, canRemove: false });
    const frozen = threadEntry(thread({ removed_at: "2026-12-12T00:00:00Z", removed_by: ME }), { viewer: staff, people, attachments: new Map() });
    expect(frozen).toMatchObject({ canEdit: false, canRemove: false, removedBy: ME });
  });

  it("thread and reply bodies turn bare web addresses into links", () => {
    const t = threadEntry(thread({ body: "Forms at www.kclc.org." }), { viewer: staff, people, attachments: new Map() });
    expect(t.html).toContain('<a href="https://www.kclc.org" rel="noopener noreferrer nofollow ugc" target="_blank">www.kclc.org</a>.');
    const r = replyEntry(reply({ body: "See https://example.com/x" }), { viewer: staff, people, attachments: new Map() });
    expect(r.html).toContain('href="https://example.com/x"');
  });

  it("a locked thread takes replies from admins only", () => {
    expect(threadEntry(thread({ locked: true }), { viewer: staff, people, attachments: new Map() }).canReply).toBe(false);
    expect(threadEntry(thread({ locked: true }), { viewer: admin, people, attachments: new Map() }).canReply).toBe(true);
  });

  it("replyEntry exposes removed_by and attachments with kind and size", () => {
    const row = reply({ removed_at: "2026-12-12T00:00:00Z", removed_by: ME });
    const files = new Map([[row.id, [{ id: "f1", thread_id: T1, reply_id: row.id, name: "plan.pdf", size_bytes: 2048, mime: "application/pdf" }]]]);
    const entry = replyEntry(row, { viewer: admin, people, attachments: files });
    expect(entry).toMatchObject({
      authorId: ME,
      removed: true,
      removedBy: ME,
      canEdit: false,
      canRemove: false,
      canRestore: true,
      attachments: [{ id: "f1", name: "plan.pdf", kind: "PDF", size: "2 KB" }],
    });
  });

  it("sends the Markdown source only to the author, for the inline editor", () => {
    const ctx = { viewer: staff, people, attachments: new Map() };
    expect(threadEntry(thread(), ctx).source).toBe("**Friday** night");
    expect(replyEntry(reply(), ctx).source).toBe("Amen");
    const other = { viewer: admin, people, attachments: new Map() };
    expect(threadEntry(thread(), other).source).toBeNull();
    expect(replyEntry(reply(), other).source).toBeNull();
    expect(threadEntry(thread({ removed_at: "2026-12-12T00:00:00Z", removed_by: ME }), ctx).source).toBeNull();
  });
});

describe("super admin edits", () => {
  it("canEditPost: the author, or a super admin at aal2; never a plain admin or a super admin at aal1", () => {
    expect(canEditPost(staff, ME)).toBe(true);
    expect(canEditPost(staff, ADMIN)).toBe(false);
    expect(canEditPost(admin, ME)).toBe(false);
    expect(canEditPost(adminAal1, ME)).toBe(false);
    expect(canEditPost(superAdmin, ME)).toBe(true);
    expect(canEditPost(superAdmin, null)).toBe(true);
    expect(canEditPost(superAal1, ME)).toBe(false);
    expect(canEditPost(superAal1, SUPER)).toBe(true);
  });

  it("a super admin edits someone else's live thread and reply, gets the source, but can't attach", () => {
    const ctx = { viewer: superAdmin, people, attachments: new Map() };
    expect(threadEntry(thread(), ctx)).toMatchObject({ canEdit: true, canAttach: false, source: "**Friday** night" });
    expect(replyEntry(reply(), ctx)).toMatchObject({ canEdit: true, canAttach: false, source: "Amen" });
  });

  it("a super admin can't edit a removed post", () => {
    const ctx = { viewer: superAdmin, people, attachments: new Map() };
    const removed = { removed_at: "2026-12-12T00:00:00Z", removed_by: ADMIN };
    expect(threadEntry(thread(removed), ctx)).toMatchObject({ canEdit: false, source: null });
    expect(replyEntry(reply(removed), ctx)).toMatchObject({ canEdit: false, source: null });
  });

  it("the author attaches to their own live post; nobody attaches to a removed one", () => {
    const ctx = { viewer: staff, people, attachments: new Map() };
    expect(threadEntry(thread(), ctx).canAttach).toBe(true);
    expect(replyEntry(reply(), ctx).canAttach).toBe(true);
    expect(threadEntry(thread({ removed_at: "2026-12-12T00:00:00Z", removed_by: ME }), ctx).canAttach).toBe(false);
  });

  it("forumViewer carries the caller's super admin flag", () => {
    expect(forumViewer({ uid: SUPER, admin: true, superAdmin: true, aal2: true })).toEqual(superAdmin);
    expect(forumViewer({ uid: ME, admin: false, superAdmin: false, aal2: false })).toEqual(staff);
  });
});

describe("authorKnown", () => {
  it("is true only when the author resolves to a readable profile", () => {
    const ctx = { viewer: staff, people, attachments: new Map() };
    expect(threadEntry(thread(), ctx).authorKnown).toBe(true);
    expect(threadEntry(thread({ author_id: null }), ctx).authorKnown).toBe(false);
    // A suspended or deleted author: staff can't read the profile, so no name came back.
    expect(replyEntry(reply({ author_id: "99999999-9999-4999-8999-999999999999" }), ctx)).toMatchObject({
      author: "A former member",
      authorKnown: false,
    });
  });
});
