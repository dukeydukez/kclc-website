import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type Result = { data: unknown; error: { code?: string } | null };
type Call = { table: string; op: string; args: unknown[] };

let calls: Call[] = [];
let results: Record<string, Result> = {};
const OPS = ["select", "eq", "is", "in", "order", "range", "limit", "maybeSingle"];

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

const rpc = vi.fn<(fn: string, args: unknown) => Promise<Result>>();
const schema = vi.fn((_name: string) => ({ rpc }));

const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const createSignedUrls = vi.fn(async (paths: string[], _seconds: number) => ({
  data: paths.map((path) => ({ path, signedUrl: `https://x.test/${path}`, error: null })),
  error: null,
}));
const THREAD = "33333333-3333-4333-8333-333333333333";
let caller: { uid: string; admin: boolean; leadership: boolean; supabase: unknown } | null;

vi.mock("./session", async () => {
  const real = await vi.importActual<typeof import("./session")>("./session");
  return { ...real, forumCaller: async () => caller };
});

const { loadForumList, loadThread, normalizeQuery } = await import("./load");

const row = (id: string, over = {}) => ({
  id,
  category: "general",
  title: `Thread ${id.slice(0, 4)}`,
  author_id: UID,
  pinned: false,
  locked: false,
  removed_at: null,
  removed_by: null,
  created_at: "2026-12-10T15:00:00Z",
  edited_at: null,
  last_activity_at: "2026-12-10T15:00:00Z",
  forum_replies: [{ count: 2 }],
  ...over,
});
const ops = (table: string, op: string) => calls.filter((c) => c.table === table && c.op === op);

beforeEach(() => {
  calls = [];
  caller = { uid: UID, admin: false, leadership: false, supabase: { from: builder, schema, storage: { from: () => ({ createSignedUrls }) } } };
  createSignedUrls.mockClear();
  rpc.mockReset();
  schema.mockClear();
  results = { profiles: { data: [{ id: UID, full_name: "Keisha" }], error: null } };
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("normalizeQuery", () => {
  it("trims, and accepts 2 to 100 characters", () => {
    expect(normalizeQuery("  worship  ")).toBe("worship");
    expect(normalizeQuery("ab")).toBe("ab");
    expect(normalizeQuery("x".repeat(100))).toBe("x".repeat(100));
  });
  it("ignores anything shorter or longer", () => {
    expect(normalizeQuery("a")).toBeNull();
    expect(normalizeQuery("  a  ")).toBeNull();
    expect(normalizeQuery("")).toBeNull();
    expect(normalizeQuery("x".repeat(101))).toBeNull();
  });
});

describe("loadForumList search", () => {
  const A = "aaaaaaaa-0000-4000-8000-000000000000";
  const B = "bbbbbbbb-0000-4000-8000-000000000000";

  it("search passes the query only as the rpc argument and filters by the ids", async () => {
    rpc.mockResolvedValue({ data: [A, B], error: null });
    results.forum_threads = { data: [row(A)], error: null };
    const out = await loadForumList({ category: "prayer", page: 1, q: '  "a b" -c); drop  ' });
    expect(schema).toHaveBeenCalledWith("portal");
    expect(rpc).toHaveBeenCalledWith("search_forum", { p_q: '"a b" -c); drop' });
    expect(ops("forum_threads", "in")[0].args).toEqual(["id", [A, B]]);
    expect(ops("forum_threads", "eq")[0].args).toEqual(["category", "prayer"]);
    const sent = JSON.stringify(calls.map((c) => c.args));
    expect(sent).not.toContain("drop");
    expect(out.kind).toBe("ok");
    if (out.kind === "ok") expect(out.data).toMatchObject({ q: '"a b" -c); drop', threads: [{ id: A }] });
  });

  it("no matches returns an empty page without querying threads", async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const out = await loadForumList({ category: null, page: 1, q: "nothing" });
    expect(calls.filter((c) => c.table === "forum_threads")).toHaveLength(0);
    expect(out).toEqual({ kind: "ok", data: { threads: [], category: null, page: 1, hasMore: false, q: "nothing" } });
  });

  it("a one-letter query is ignored", async () => {
    results.forum_threads = { data: [row(A)], error: null };
    const out = await loadForumList({ category: null, page: 1, q: "a" });
    expect(rpc).not.toHaveBeenCalled();
    expect(ops("forum_threads", "in")).toHaveLength(0);
    expect(out.kind === "ok" && out.data.q).toBeNull();
  });

  it("a failed search reads as an error", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "XX000" } });
    expect((await loadForumList({ category: null, page: 1, q: "worship" })).kind).toBe("error");
  });
});

describe("loadForumList", () => {
  it("selects list columns with an embedded reply count, 30 a page plus one to see the next page", async () => {
    results.forum_threads = { data: Array.from({ length: 31 }, (_, i) => row(`${String(i).padStart(8, "0")}-0000-4000-8000-000000000000`)), error: null };
    const out = await loadForumList({ category: "prayer", page: 2 });
    const select = String(ops("forum_threads", "select")[0].args[0]);
    expect(select).toContain("forum_replies(count)");
    expect(select).toContain("removed_by");
    expect(select).not.toMatch(/\bbody\b/);
    expect(ops("forum_threads", "eq")[0].args).toEqual(["category", "prayer"]);
    expect(ops("forum_threads", "range")[0].args).toEqual([30, 60]);
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    expect(out.data.threads).toHaveLength(30);
    expect(out.data).toMatchObject({ category: "prayer", page: 2, hasMore: true });
    expect(out.data.threads[0]).toMatchObject({ replyCount: 2, author: "Keisha", authorId: UID, removedBy: null });
  });

  it("lists every category without a category filter, and says signed_out with no caller", async () => {
    results.forum_threads = { data: [row(THREAD)], error: null };
    const out = await loadForumList({ category: null, page: 1 });
    expect(ops("forum_threads", "eq")).toEqual([]);
    expect(out).toMatchObject({ kind: "ok", data: { hasMore: false } });
    caller = null;
    expect(await loadForumList({ category: null, page: 1 })).toEqual({ kind: "signed_out" });
  });

  it("fails closed on a read error", async () => {
    results.forum_threads = { data: null, error: { code: "PGRST301" } };
    expect(await loadForumList({ category: null, page: 1 })).toEqual({ kind: "error" });
  });
});

describe("author pictures", () => {
  const reply = (id: string, author: string) => ({
    id,
    thread_id: THREAD,
    author_id: author,
    body: "Amen",
    created_at: "2026-12-11T00:00:00Z",
    edited_at: null,
    removed_at: null,
    removed_by: null,
  });

  it("signs each approved author's picture once, and never a suspended author's", async () => {
    results.profiles = {
      data: [
        { id: UID, full_name: "Keisha", status: "approved", avatar_path: `${UID}/a.webp` },
        { id: OTHER, full_name: "Jordan Clarke", status: "suspended", avatar_path: `${OTHER}/b.webp` },
      ],
      error: null,
    };
    results.forum_threads = { data: { ...row(THREAD), body: "Hello", forum_replies: undefined }, error: null };
    results.forum_replies = {
      data: [reply("44444444-4444-4444-8444-444444444441", UID), reply("44444444-4444-4444-8444-444444444442", OTHER)],
      error: null,
    };
    results.forum_attachments = { data: [], error: null };
    const out = await loadThread(THREAD);
    expect(String(ops("profiles", "select")[0].args[0])).toContain("avatar_path");
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    expect(createSignedUrls).toHaveBeenCalledWith([`${UID}/a.webp`], 3600);
    if (out.kind !== "ok") throw new Error(out.kind);
    expect(out.data.thread.authorAvatarUrl).toBe(`https://x.test/${UID}/a.webp`);
    expect(out.data.replies.map((r) => r.authorAvatarUrl)).toEqual([`https://x.test/${UID}/a.webp`, null]);
  });

  it("gives the thread list each author's picture", async () => {
    results.profiles = { data: [{ id: UID, full_name: "Keisha", status: "approved", avatar_path: `${UID}/a.webp` }], error: null };
    results.forum_threads = { data: [row(THREAD), row("55555555-5555-4555-8555-555555555555", { author_id: null })], error: null };
    const out = await loadForumList({ category: null, page: 1 });
    if (out.kind !== "ok") throw new Error(out.kind);
    expect(out.data.threads.map((t) => t.authorAvatarUrl)).toEqual([`https://x.test/${UID}/a.webp`, null]);
  });
});

describe("loadThread", () => {
  it("reads the thread, its replies oldest first and attachments, and exposes removed_by", async () => {
    results.forum_threads = { data: { ...row(THREAD), body: "Hello", forum_replies: undefined }, error: null };
    results.forum_replies = {
      data: [
        {
          id: "44444444-4444-4444-8444-444444444444",
          thread_id: THREAD,
          author_id: UID,
          body: "Amen",
          created_at: "2026-12-11T00:00:00Z",
          edited_at: null,
          removed_at: "2026-12-12T00:00:00Z",
          removed_by: UID,
        },
      ],
      error: null,
    };
    results.forum_attachments = { data: [], error: null };
    const out = await loadThread(THREAD);
    expect(ops("forum_replies", "order")[0].args).toEqual(["created_at", { ascending: true }]);
    expect(out.kind).toBe("ok");
    if (out.kind !== "ok") return;
    expect(out.data.thread).toMatchObject({ id: THREAD, authorId: UID, removedBy: null, html: "<p>Hello</p>" });
    expect(out.data.replies[0]).toMatchObject({ removed: true, removedBy: UID, authorId: UID });
  });

  it("reads one reply past the 500 cap to tell whether more exist, and shows only 500", async () => {
    const reply = (i: number) => ({
      id: `44444444-4444-4444-8444-${String(i).padStart(12, "0")}`,
      thread_id: THREAD,
      author_id: UID,
      body: "Amen",
      created_at: "2026-12-11T00:00:00Z",
      edited_at: null,
      removed_at: null,
      removed_by: null,
    });
    results.forum_threads = { data: { ...row(THREAD), body: "Hello", forum_replies: undefined }, error: null };
    results.forum_replies = { data: Array.from({ length: 501 }, (_, i) => reply(i)), error: null };
    results.forum_attachments = { data: [], error: null };
    const out = await loadThread(THREAD);
    expect(ops("forum_replies", "limit")[0].args).toEqual([501]);
    expect(out.kind === "ok" && out.data.replies.length).toBe(500);
    expect(out.kind === "ok" && out.data.moreReplies).toBe(true);
  });

  it("says no more replies exist at or under the cap", async () => {
    results.forum_threads = { data: { ...row(THREAD), body: "Hello", forum_replies: undefined }, error: null };
    results.forum_replies = { data: [], error: null };
    results.forum_attachments = { data: [], error: null };
    const out = await loadThread(THREAD);
    expect(out.kind === "ok" && out.data.moreReplies).toBe(false);
  });

  it("is not_found for a hidden thread or a malformed id", async () => {
    results.forum_threads = { data: null, error: null };
    expect(await loadThread(THREAD)).toEqual({ kind: "not_found" });
    expect(await loadThread("../x")).toEqual({ kind: "not_found" });
  });
});

describe("loadThread reactions", () => {
  const REPLY = "44444444-4444-4444-8444-444444444444";
  const THUMBS = "\u{1F44D}";
  const HEART = "❤️";
  const setup = () => {
    results.forum_threads = { data: { ...row(THREAD), body: "Hello", forum_replies: undefined }, error: null };
    results.forum_replies = {
      data: [{ id: REPLY, thread_id: THREAD, author_id: OTHER, body: "Amen", created_at: "2026-12-11T00:00:00Z", edited_at: null, removed_at: null, removed_by: null }],
      error: null,
    };
    results.forum_attachments = { data: [], error: null };
  };

  it("counts reactions per post by base emoji and marks the viewer's own", async () => {
    setup();
    results.forum_reactions = {
      data: [
        { id: "r1", thread_id: THREAD, reply_id: null, emoji: THUMBS, skin_tone: "\u{1F3FD}", user_id: UID },
        { id: "r2", thread_id: THREAD, reply_id: null, emoji: THUMBS, skin_tone: null, user_id: OTHER },
        { id: "r3", thread_id: null, reply_id: REPLY, emoji: HEART, skin_tone: null, user_id: OTHER },
      ],
      error: null,
    };
    const out = await loadThread(THREAD);
    if (out.kind !== "ok") throw new Error("expected ok");
    const thumbs = out.data.reactions?.thread.find((s) => s.emoji === THUMBS);
    expect(thumbs).toMatchObject({ count: 2, mine: true });
    expect(out.data.reactions?.thread.find((s) => s.emoji === HEART)?.count).toBe(0);
    expect(out.data.reactions?.replies[REPLY]?.find((s) => s.emoji === HEART)).toMatchObject({ count: 1, mine: false });
    // Opening-post reactions by thread id; reply reactions by the shown reply ids only.
    expect(ops("forum_reactions", "eq").map((c) => c.args)).toEqual([["thread_id", THREAD]]);
    expect(ops("forum_reactions", "in").map((c) => c.args)).toEqual([["reply_id", [REPLY]]]);
    expect(ops("forum_reactions", "order").map((c) => c.args)).toEqual([
      ["id", { ascending: true }],
      ["id", { ascending: true }],
    ]);
    expect(ops("forum_reactions", "range").map((c) => c.args)).toEqual([
      [0, 999],
      [0, 999],
    ]);
  });

  it("reads reactions for the 500 shown replies only, in batches, never past the cap", async () => {
    const reply = (i: number) => ({
      id: `44444444-4444-4444-8444-${String(i).padStart(12, "0")}`,
      thread_id: THREAD, author_id: UID, body: "Amen", created_at: "2026-12-11T00:00:00Z", edited_at: null, removed_at: null, removed_by: null,
    });
    results.forum_threads = { data: { ...row(THREAD), body: "Hello", forum_replies: undefined }, error: null };
    results.forum_replies = { data: Array.from({ length: 501 }, (_, i) => reply(i)), error: null };
    results.forum_attachments = { data: [], error: null };
    results.forum_reactions = { data: [], error: null };
    await loadThread(THREAD);
    const batches = ops("forum_reactions", "in").map((c) => c.args[1] as string[]);
    expect(batches.every((b) => b.length <= 100)).toBe(true);
    const asked = batches.flat();
    expect(asked).toHaveLength(500);
    expect(asked).not.toContain(reply(500).id);
    expect(ops("forum_reactions", "select").some((c) => String(c.args[0]).includes("forum_replies"))).toBe(false);
  });

  it("pages past a full page so counts are never cut short", async () => {
    setup();
    const page = (n: number, start: number) =>
      Array.from({ length: n }, (_, i) => ({ id: `r${start + i}`, thread_id: THREAD, reply_id: null, emoji: THUMBS, skin_tone: null, user_id: `u${start + i}` }));
    const queue = [{ data: page(1000, 0), error: null }, { data: page(5, 1000), error: null }];
    Object.defineProperty(results, "forum_reactions", { get: () => queue.shift() ?? { data: [], error: null }, configurable: true });
    const out = await loadThread(THREAD);
    if (out.kind !== "ok") throw new Error("expected ok");
    expect(out.data.reactions?.thread.find((s) => s.emoji === THUMBS)?.count).toBe(1005);
    expect(ops("forum_reactions", "range").map((c) => c.args)).toContainEqual([1000, 1999]);
    delete (results as Record<string, unknown>).forum_reactions;
  });

  it("shows the thread with no reactions when the reactions read fails", async () => {
    setup();
    results.forum_reactions = { data: null, error: { code: "500" } };
    const out = await loadThread(THREAD);
    expect(out.kind).toBe("ok");
    if (out.kind === "ok") expect(out.data.reactions?.thread.every((s) => s.count === 0)).toBe(true);
  });
});
