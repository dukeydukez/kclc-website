import { describe, expect, it } from "vitest";
import type { FolderRow } from "../files/view";
import { attachFolderFor, canEditPost, canPinPost, canPostTo, parseChannel, postEntry, sortPosts, type PostRow, type Viewer } from "./view";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const YOUTH = id(101);
const WORSHIP = id(102);
const ME = id(901);
const OTHER = id(902);

const viewer = (over: Partial<Viewer> = {}): Viewer => ({ uid: ME, admin: false, leadership: false, leadOf: new Set(), ...over });
const row = (over: Partial<PostRow> = {}): PostRow => ({
  id: id(1),
  ministry_id: YOUTH,
  author_id: OTHER,
  title: "Youth night",
  body: "Bring a **friend**.",
  priority: null,
  pinned: false,
  created_at: "2026-12-10T15:00:00Z",
  edited_at: null,
  ...over,
});

describe("who may do what (mirrors posts RLS)", () => {
  it("posting: church-wide needs leadership; a ministry needs its lead or an admin", () => {
    expect(canPostTo(viewer(), null)).toBe(false);
    expect(canPostTo(viewer({ leadership: true }), null)).toBe(true);
    expect(canPostTo(viewer({ leadership: true }), YOUTH)).toBe(false);
    expect(canPostTo(viewer({ leadOf: new Set([YOUTH]) }), YOUTH)).toBe(true);
    expect(canPostTo(viewer({ admin: true, leadership: true }), WORSHIP)).toBe(true);
  });

  it("editing: the author, a lead of the post's ministry, or an admin", () => {
    expect(canEditPost(viewer(), row())).toBe(false);
    expect(canEditPost(viewer(), row({ author_id: ME }))).toBe(true);
    expect(canEditPost(viewer({ leadOf: new Set([YOUTH]) }), row())).toBe(true);
    expect(canEditPost(viewer({ leadOf: new Set([YOUTH]) }), row({ ministry_id: null }))).toBe(false);
    expect(canEditPost(viewer({ admin: true }), row({ ministry_id: null }))).toBe(true);
  });

  it("pinning: a lead of the post's ministry or an admin, not every author", () => {
    expect(canPinPost(viewer(), row({ author_id: ME, ministry_id: null }))).toBe(false);
    expect(canPinPost(viewer({ leadOf: new Set([YOUTH]) }), row())).toBe(true);
    expect(canPinPost(viewer({ admin: true }), row({ ministry_id: null }))).toBe(true);
  });
});

describe("sortPosts", () => {
  it("puts pinned posts first, then newest first, without changing the input", () => {
    const rows = [
      row({ id: id(1), created_at: "2026-12-01T00:00:00Z" }),
      row({ id: id(2), created_at: "2026-12-09T00:00:00Z" }),
      row({ id: id(3), created_at: "2026-11-01T00:00:00Z", pinned: true }),
    ];
    expect(sortPosts(rows).map((r) => r.id)).toEqual([id(3), id(2), id(1)]);
    expect(rows[0].id).toBe(id(1));
  });
});

describe("attachFolderFor", () => {
  const folder = (n: number, name: string, ministry: string | null, sort: number): FolderRow => ({
    id: id(n),
    name,
    ministry_id: ministry,
    visibility: "all",
    sort_order: sort,
  });
  const folders = [
    folder(301, "Brand & Media", null, 20),
    folder(302, "Templates & Forms", null, 10),
    folder(303, "Youth handouts", YOUTH, 5),
    folder(304, "Youth", YOUTH, 0),
  ];

  it("uses the ministry's first folder by sort order", () => {
    expect(attachFolderFor(YOUTH, folders)?.id).toBe(id(304));
  });
  it("uses Templates & Forms for church-wide updates, found by name", () => {
    expect(attachFolderFor(null, folders)?.id).toBe(id(302));
  });
  it("returns null when there's no folder", () => {
    expect(attachFolderFor(WORSHIP, folders)).toBeNull();
    expect(attachFolderFor(null, folders.filter((f) => f.name !== "Templates & Forms"))).toBeNull();
  });
  it("skips sensitive folders, so attachments never land in one", () => {
    const withSensitive = [{ ...folder(305, "Altar Call", YOUTH, -1), sensitive: true }, ...folders];
    expect(attachFolderFor(YOUTH, withSensitive)?.id).toBe(id(304));
    expect(attachFolderFor(YOUTH, [withSensitive[0]])).toBeNull();
  });
});

describe("postEntry", () => {
  const ctx = {
    viewer: viewer(),
    ministries: new Map([[YOUTH, { name: "Youth", slug: "youth" }]]),
    people: new Map([[OTHER, "Odette Fraser"]]),
    attachments: new Map([[id(1), [{ id: id(501), post_id: id(1), name: "Permission form.pdf", size_bytes: 48_128, mime: "application/pdf" }]]]),
    attach: new Map<string, { folderId: string; folderName: string }>(),
  };

  it("shapes a ministry post with rendered body, Toronto date and attachments", () => {
    const e = postEntry(row({ edited_at: "2026-12-11T00:00:00Z", priority: "growth", pinned: true }), ctx);
    expect(e).toMatchObject({
      id: id(1),
      channel: "Youth",
      ministrySlug: "youth",
      churchWide: false,
      author: "Odette Fraser",
      postedOn: "December 10, 2026",
      edited: true,
      pinned: true,
      priority: "Manifest Growth",
      canEdit: false,
      canPin: false,
      attach: null,
    });
    expect(e.html).toBe("<p>Bring a <strong>friend</strong>.</p>");
    expect(e.attachments).toEqual([{ id: id(501), name: "Permission form.pdf", kind: "PDF", size: "47 KB" }]);
  });

  it("names a church-wide post and a hidden author", () => {
    const e = postEntry(row({ ministry_id: null, author_id: null }), ctx);
    expect(e).toMatchObject({ channel: "Church-wide", churchWide: true, ministrySlug: null, author: "A former member", edited: false });
  });

  it("offers attaching only to the author, and only when a folder was cleared", () => {
    const mine = row({ author_id: ME });
    const target = { folderId: id(304), folderName: "Youth" };
    expect(postEntry(mine, ctx).attach).toBeNull();
    expect(postEntry(mine, { ...ctx, attach: new Map([[mine.id, target]]) }).attach).toEqual(target);
    expect(postEntry(row(), { ...ctx, attach: new Map([[id(1), target]]) }).attach).toBeNull();
  });
});

describe("parseChannel", () => {
  it("accepts church-wide or a slug, and nothing else", () => {
    expect(parseChannel("church-wide")).toBe("church-wide");
    expect(parseChannel("youth-ministry")).toBe("youth-ministry");
    expect(parseChannel(["youth"])).toBe("");
    expect(parseChannel("Youth!")).toBe("");
    expect(parseChannel(undefined)).toBe("");
  });
});
