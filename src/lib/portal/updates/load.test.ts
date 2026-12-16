import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Result = { data: unknown; error: { code?: string } | null };
type Call = { table: string; op: string; args: unknown[] };

let calls: Call[] = [];
let results: Record<string, Result> = {};
let uploadable: Record<string, boolean> = {};
const OPS = ["select", "eq", "neq", "is", "in", "lt", "or", "order", "limit", "maybeSingle"];

function builder(table: string) {
  const chain: Record<string, unknown> = {};
  for (const op of OPS) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ table, op, args });
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => unknown, reject?: (e: unknown) => unknown) =>
    Promise.resolve(results[table] ?? { data: [], error: null }).then(resolve, reject);
  return chain;
}

const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const YOUTH = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";
const YOUTH_FOLDER = "3f1c2a7e-8d4b-4c6a-9e2f-1a2b3c4d5e6f";
const TEMPLATES = "5b5b5b5b-5b5b-4b5b-8b5b-5b5b5b5b5b5b";
const MINE = "44444444-4444-4444-8444-444444444444";
const THEIRS = "55555555-5555-4555-8555-555555555555";
const CHURCH = "66666666-6666-4666-8666-666666666666";

let caller: { uid: string; admin: boolean; leadership: boolean; supabase: unknown } | null;
const rpc = vi.fn(async (fn: string, args: { folder: string }) => ({ data: fn === "can_upload_to" ? (uploadable[args.folder] ?? false) : false, error: null }));
const supabase = { from: builder, schema: () => ({ rpc }) };

vi.mock("./session", async () => {
  const real = await vi.importActual<typeof import("./session")>("./session");
  return { ...real, updatesCaller: async () => caller };
});
const loadFolder = vi.fn();
vi.mock("../files/load", () => ({ loadFolder: (id: string) => loadFolder(id) }));

const { loadFeed, loadMinistry, loadPostForm } = await import("./load");

const post = (id: string, author: string, ministry: string | null, over = {}) => ({
  id,
  ministry_id: ministry,
  author_id: author,
  title: `Post ${id.slice(0, 4)}`,
  body: "Hello",
  priority: null,
  pinned: false,
  created_at: "2026-12-10T15:00:00Z",
  edited_at: null,
  ...over,
});
const NOW = new Date("2026-12-13T17:00:00Z");

beforeEach(() => {
  calls = [];
  caller = { uid: UID, admin: false, leadership: true, supabase };
  uploadable = { [YOUTH_FOLDER]: true, [TEMPLATES]: true };
  results = {
    ministries: { data: [{ id: YOUTH, slug: "youth", name: "Youth", description: null, archived: false, sort_order: 0 }], error: null },
    ministry_members: { data: [{ ministry_id: YOUTH }], error: null },
    posts: { data: [post(THEIRS, OTHER, YOUTH), post(MINE, UID, YOUTH, { pinned: true }), post(CHURCH, UID, null)], error: null },
    profiles: { data: [{ id: UID, full_name: "Keisha" }], error: null },
    files: { data: [], error: null },
    folders: {
      data: [
        { id: TEMPLATES, name: "Templates & Forms", ministry_id: null, visibility: "all", sort_order: 10 },
        { id: YOUTH_FOLDER, name: "Youth", ministry_id: YOUTH, visibility: "ministry", sort_order: 0 },
      ],
      error: null,
    },
    events: { data: [], error: null },
    locations: { data: [], error: null },
  };
  loadFolder.mockReset();
  rpc.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("loadFeed", () => {
  it("sorts pinned first and offers attaching only on the caller's own posts", async () => {
    const out = await loadFeed("");
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    const byId = new Map(out.data.posts.map((p) => [p.id, p]));
    expect(out.data.posts[0].id).toBe(MINE);
    expect(byId.get(MINE)?.attach).toEqual({ folderId: YOUTH_FOLDER, folderName: "Youth" });
    expect(byId.get(CHURCH)?.attach).toEqual({ folderId: TEMPLATES, folderName: "Templates & Forms" });
    expect(byId.get(THEIRS)?.attach).toBeNull();
    // As Youth lead the caller can still edit and pin someone else's Youth post.
    expect(byId.get(THEIRS)).toMatchObject({ canEdit: true, canPin: true });
    expect(out.data.canPost).toBe(true);
  });

  it("hides the attach control when can_upload_to refuses the folder", async () => {
    uploadable = {};
    const out = await loadFeed("");
    if (out.kind !== "ok") throw new Error("expected ok");
    expect(out.data.posts.every((p) => p.attach === null)).toBe(true);
  });

  it("hides it when the ministry has no folder", async () => {
    results.folders = { data: [], error: null };
    const out = await loadFeed("");
    if (out.kind !== "ok") throw new Error("expected ok");
    expect(out.data.posts.every((p) => p.attach === null)).toBe(true);
  });

  it("filters to church-wide or one ministry", async () => {
    await loadFeed("church-wide");
    expect(calls.some((c) => c.table === "posts" && c.op === "is" && c.args[0] === "ministry_id")).toBe(true);
    calls = [];
    await loadFeed("youth");
    expect(calls.find((c) => c.table === "posts" && c.op === "eq")?.args).toEqual(["ministry_id", YOUTH]);
  });

  it("fails closed on a read error and redirects a signed-out person", async () => {
    results.posts = { data: null, error: { code: "500" } };
    expect((await loadFeed("")).kind).toBe("error");
    caller = null;
    expect((await loadFeed("")).kind).toBe("signed_out");
  });
});

describe("loadMinistry", () => {
  it("returns not_found for an unknown slug", async () => {
    expect((await loadMinistry("choir", NOW)).kind).toBe("not_found");
  });

  it("returns not_found when RLS hides every ministry", async () => {
    results.ministries = { data: [], error: null };
    expect((await loadMinistry("youth", NOW)).kind).toBe("not_found");
  });

  it("returns not_found for a malformed slug without reading", async () => {
    expect((await loadMinistry("../admin", NOW)).kind).toBe("not_found");
    expect(calls).toHaveLength(0);
  });

  it("loads the feed, the folders through loadFolder, and events for the ministry", async () => {
    results.folders = { data: [{ id: YOUTH_FOLDER }], error: null };
    loadFolder.mockResolvedValue({ kind: "ok", data: { folder: { id: YOUTH_FOLDER }, files: [], canUpload: true, canDelete: true, deleteNote: null } });
    const out = await loadMinistry("youth", NOW);
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    expect(loadFolder).toHaveBeenCalledWith(YOUTH_FOLDER);
    expect(out.data.folders).toHaveLength(1);
    expect(out.data.canPost).toBe(true);
    expect(calls.find((c) => c.table === "events" && c.op === "eq")?.args).toEqual(["ministry_id", YOUTH]);
  });

  it("never calls loadFolder for a sensitive folder and passes a locked card instead", async () => {
    const SENSITIVE = "88888888-8888-4888-8888-888888888888";
    results.folders = {
      data: [
        { id: YOUTH_FOLDER, name: "Youth", ministry_id: YOUTH, visibility: "ministry", sort_order: 0, sensitive: false },
        { id: SENSITIVE, name: "Altar Call", ministry_id: YOUTH, visibility: "ministry", sort_order: 1, sensitive: true },
      ],
      error: null,
    };
    loadFolder.mockResolvedValue({ kind: "ok", data: { folder: { id: YOUTH_FOLDER }, files: [], canUpload: true, canDelete: true, deleteNote: null, lockAt: null } });
    const out = await loadMinistry("youth", NOW);
    if (out.kind !== "ok") throw new Error("expected ok");
    expect(loadFolder).toHaveBeenCalledTimes(1);
    expect(loadFolder).not.toHaveBeenCalledWith(SENSITIVE);
    expect(out.data.folders).toHaveLength(1);
    expect(out.data.lockedFolders).toEqual([expect.objectContaining({ id: SENSITIVE, name: "Altar Call", sensitive: true })]);
    expect(rpc.mock.calls.some((c) => c[0] === "log_sensitive_access")).toBe(false);
  });
});

describe("loadPostForm", () => {
  it("offers church-wide and led ministries for a new post", async () => {
    const out = await loadPostForm(null, "youth");
    if (out.kind !== "ok") throw new Error("expected ok");
    expect(out.data.channels.map((c) => c.value)).toEqual(["church-wide", YOUTH]);
    expect(out.data.initial.ministryId).toBe(YOUTH);
  });

  it("returns not_found for a post the caller can't edit", async () => {
    caller = { uid: UID, admin: false, leadership: false, supabase };
    results.ministry_members = { data: [], error: null };
    results.posts = { data: post(THEIRS, OTHER, YOUTH), error: null };
    expect((await loadPostForm(THEIRS)).kind).toBe("not_found");
  });
});
