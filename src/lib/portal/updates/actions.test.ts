import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

type Result = { data: unknown; error: { code?: string; message?: string } | null };
type Call = { table: string; op: string; args: unknown[] };

let calls: Call[] = [];
let results: Record<string, Result[]> = {};
const rpc = vi.fn();
const OPS = ["select", "insert", "update", "eq", "in", "limit", "order", "maybeSingle", "single"];

function builder(table: string) {
  let key = "";
  const chain: Record<string, unknown> = {};
  for (const op of OPS) {
    chain[op] = (...args: unknown[]) => {
      calls.push({ table, op, args });
      if (!key) key = `${table}.${op}`;
      return chain;
    };
  }
  chain.then = (resolve: (r: Result) => void) => resolve(results[key]?.shift() ?? { data: [], error: null });
  return chain;
}

const UID = "11111111-1111-4111-8111-111111111111";
const POST = "44444444-4444-4444-8444-444444444444";
const YOUTH = "7a6b5c4d-3e2f-4a1b-8c9d-0e1f2a3b4c5d";

let caller: { uid: string; admin: boolean; leadership: boolean; supabase: unknown } | null;
const supabase = { from: builder, schema: () => ({ rpc: (fn: string, args: unknown) => rpc(fn, args) }) };

vi.mock("./session", async () => {
  const real = await vi.importActual<typeof import("./session")>("./session");
  return { ...real, updatesCaller: async () => caller };
});

const announceChurchWide = vi.fn();
vi.mock("./announce", async () => {
  const real = await vi.importActual<typeof import("./announce")>("./announce");
  return { ...real, announceChurchWide };
});

const nudgePushDrain = vi.fn();
vi.mock("@/lib/portal/push/nudge", () => ({ nudgePushDrain }));

const { createPost, editPost, togglePin } = await import("./actions");

const ops = (table: string, op: string) => calls.filter((c) => c.table === table && c.op === op);
const post = { title: "Watch Night service", body: "Doors at **10 PM**.", ministryId: null };

beforeEach(() => {
  calls = [];
  results = {};
  caller = { uid: UID, admin: false, leadership: true, supabase };
  rpc.mockReset().mockResolvedValue({ data: true, error: null });
  nudgePushDrain.mockClear();
  announceChurchWide.mockReset().mockResolvedValue({ kind: "sent", sent: 42, failed: 0 });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("createPost", () => {
  it("nudges the alert drain once after the insert, for a ministry update too", async () => {
    results["posts.insert"] = [{ data: { id: POST, ministry_id: YOUTH }, error: null }];
    expect(await createPost({ ...post, ministryId: YOUTH })).toMatchObject({ ok: true, id: POST });
    expect(nudgePushDrain).toHaveBeenCalledTimes(1);
  });

  it("does not nudge when the insert fails or the limit stops it", async () => {
    results["posts.insert"] = [{ data: null, error: { code: "42501" } }];
    expect((await createPost(post)).ok).toBe(false);
    rpc.mockResolvedValueOnce({ data: false, error: null });
    expect((await createPost(post)).ok).toBe(false);
    expect(nudgePushDrain).not.toHaveBeenCalled();
  });

  it("inserts as the caller and emails a church-wide update only after the insert succeeds", async () => {
    results["posts.insert"] = [{ data: { id: POST, ministry_id: null }, error: null }];
    results["profiles.select"] = [{ data: { full_name: "Pastor Reid" }, error: null }];
    const out = await createPost(post);
    expect(out).toEqual({ ok: true, id: POST, message: "Posted. Email sent to 42 people." });
    expect(ops("posts", "insert")[0].args[0]).toEqual({
      author_id: UID,
      ministry_id: null,
      title: "Watch Night service",
      body: "Doors at **10 PM**.",
      priority: null,
    });
    // Church-wide is decided from the caller's role: the generated RPC type takes a uuid only.
    expect(rpc).not.toHaveBeenCalledWith("can_post_to", expect.anything());
    expect(announceChurchWide).toHaveBeenCalledWith({ id: POST, title: post.title, body: post.body, authorName: "Pastor Reid" });
  });

  it("says one person, not one people", async () => {
    results["posts.insert"] = [{ data: { id: POST, ministry_id: null }, error: null }];
    announceChurchWide.mockResolvedValue({ kind: "sent", sent: 1, failed: 0 });
    expect(await createPost(post)).toMatchObject({ message: "Posted. Email sent to 1 person." });
  });

  it("still succeeds when the email fails, and says it was logged for an admin", async () => {
    results["posts.insert"] = [{ data: { id: POST, ministry_id: null }, error: null }];
    announceChurchWide.mockResolvedValue({ kind: "failed" });
    expect(await createPost(post)).toEqual({ ok: true, id: POST, message: "Posted. The email didn’t go out. We’ve logged it for an admin." });
  });

  it("still succeeds when the email step throws", async () => {
    results["posts.insert"] = [{ data: { id: POST, ministry_id: null }, error: null }];
    announceChurchWide.mockRejectedValue(new Error("boom"));
    expect(await createPost(post)).toMatchObject({ ok: true, id: POST, message: "Posted. The email didn’t go out. We’ve logged it for an admin." });
    expect(console.error).toHaveBeenCalled();
  });

  it("reports a partial send", async () => {
    results["posts.insert"] = [{ data: { id: POST, ministry_id: null }, error: null }];
    announceChurchWide.mockResolvedValue({ kind: "sent", sent: 70, failed: 50 });
    expect(await createPost(post)).toMatchObject({
      message: "Posted. Email sent to 70 people. Some emails didn’t go out. We’ve logged it for an admin.",
    });
  });

  it("says so when nobody has announcement emails on", async () => {
    results["posts.insert"] = [{ data: { id: POST, ministry_id: null }, error: null }];
    announceChurchWide.mockResolvedValue({ kind: "none" });
    expect(await createPost(post)).toMatchObject({ message: "Posted. Nobody has announcement emails turned on." });
  });

  it("never emails for a ministry update", async () => {
    results["posts.insert"] = [{ data: { id: POST, ministry_id: YOUTH }, error: null }];
    expect(await createPost({ ...post, ministryId: YOUTH, priority: "impact" })).toEqual({ ok: true, id: POST, message: "Posted." });
    expect(announceChurchWide).not.toHaveBeenCalled();
    expect(ops("posts", "insert")[0].args[0]).toMatchObject({ ministry_id: YOUTH, priority: "impact" });
  });

  it("selects the stored ministry_id and announces only when the row is church-wide", async () => {
    // Input said church-wide, but the stored row isn't: no email.
    results["posts.insert"] = [{ data: { id: POST, ministry_id: YOUTH }, error: null }];
    expect(await createPost(post)).toEqual({ ok: true, id: POST, message: "Posted." });
    expect(announceChurchWide).not.toHaveBeenCalled();
    expect(ops("posts", "select")[0].args).toEqual(["id, ministry_id"]);
  });

  it("records the church-wide post against the daily limit before inserting", async () => {
    results["posts.insert"] = [{ data: { id: POST, ministry_id: null }, error: null }];
    await createPost(post);
    expect(rpc).toHaveBeenCalledWith("record_announcement", undefined);
    const order = rpc.mock.invocationCallOrder[rpc.mock.calls.findIndex((c) => c[0] === "record_announcement")];
    expect(order).toBeLessThan(announceChurchWide.mock.invocationCallOrder[0]);
    expect(ops("posts", "insert")).toHaveLength(1);
  });

  it("stops at the daily church-wide limit: nothing inserted, nothing sent", async () => {
    rpc.mockImplementation(async (fn: string) => ({ data: fn !== "record_announcement", error: null }));
    const out = await createPost(post);
    expect(out).toEqual({ ok: false, error: "You’ve reached today’s limit for church-wide posts. Try again tomorrow." });
    expect(ops("posts", "insert")).toHaveLength(0);
    expect(announceChurchWide).not.toHaveBeenCalled();
  });

  it("fails closed when the limit check errors", async () => {
    rpc.mockImplementation(async (fn: string) =>
      fn === "record_announcement" ? { data: null, error: { code: "500" } } : { data: true, error: null },
    );
    expect(await createPost(post)).toEqual({ ok: false, error: "Something went wrong. Please try again." });
    expect(ops("posts", "insert")).toHaveLength(0);
    expect(announceChurchWide).not.toHaveBeenCalled();
  });

  it("doesn't count ministry updates against the church-wide limit", async () => {
    results["posts.insert"] = [{ data: { id: POST, ministry_id: YOUTH }, error: null }];
    await createPost({ ...post, ministryId: YOUTH });
    expect(rpc).not.toHaveBeenCalledWith("record_announcement", expect.anything());
    expect(rpc.mock.calls.map((c) => c[0])).not.toContain("record_announcement");
  });

  it("refuses a channel the caller can't post to before inserting, with a field error", async () => {
    caller = { uid: UID, admin: false, leadership: false, supabase };
    const out = await createPost(post);
    expect(out).toMatchObject({ ok: false, fieldErrors: { ministryId: "Only leadership and admins post church-wide." } });
    expect(rpc).not.toHaveBeenCalled();
    expect(ops("posts", "insert")).toHaveLength(0);
    expect(announceChurchWide).not.toHaveBeenCalled();
  });

  it("refuses a ministry channel when can_post_to says no, before inserting", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    const out = await createPost({ ...post, ministryId: YOUTH });
    expect(out).toMatchObject({ ok: false, fieldErrors: { ministryId: expect.any(String) } });
    expect(rpc).toHaveBeenCalledWith("can_post_to", { ministry: YOUTH });
    expect(ops("posts", "insert")).toHaveLength(0);
    expect(announceChurchWide).not.toHaveBeenCalled();
  });

  it("maps an RLS refusal without showing database text, and sends nothing", async () => {
    results["posts.insert"] = [{ data: null, error: { code: "42501", message: "new row violates row-level security policy" } }];
    const out = await createPost(post);
    expect(out.ok).toBe(false);
    expect(JSON.stringify(out)).not.toContain("row-level");
    expect(announceChurchWide).not.toHaveBeenCalled();
  });

  it("returns field errors for invalid input without touching the database", async () => {
    const out = await createPost({ ...post, title: "Hi", body: "" });
    expect(out).toMatchObject({ ok: false, fieldErrors: { title: expect.any(String), body: "Write the update." } });
    expect(calls).toHaveLength(0);
  });

  it("asks a signed-out person to sign in", async () => {
    caller = null;
    expect(await createPost(post)).toMatchObject({ ok: false, error: "Your session has ended. Sign in again to continue." });
  });
});

describe("editPost", () => {
  const edit = { postId: POST, title: "Watch Night, updated", body: "Doors at 10:30 PM." };

  it("updates the words, sets edited_at, and never re-sends the email", async () => {
    results["posts.update"] = [{ data: [{ id: POST }], error: null }];
    expect(await editPost(edit)).toEqual({ ok: true, id: POST, message: "Saved." });
    const patch = ops("posts", "update")[0].args[0] as Record<string, unknown>;
    expect(patch).toMatchObject({ title: edit.title, body: edit.body, priority: null });
    expect(typeof patch.edited_at).toBe("string");
    expect(patch).not.toHaveProperty("ministry_id");
    expect(patch).not.toHaveProperty("pinned");
    expect(ops("posts", "eq")[0].args).toEqual(["id", POST]);
    expect(announceChurchWide).not.toHaveBeenCalled();
  });

  it("refuses when RLS updates no rows", async () => {
    results["posts.update"] = [{ data: [], error: null }];
    expect(await editPost(edit)).toEqual({ ok: false, error: "You can’t edit this update." });
  });

  it("rejects a malformed post id", async () => {
    expect(await editPost({ ...edit, postId: "nope" })).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
  });
});

describe("togglePin", () => {
  it("lets a lead of the post's ministry pin it", async () => {
    results["posts.select"] = [{ data: { id: POST, ministry_id: YOUTH, pinned: false }, error: null }];
    results["ministry_members.select"] = [{ data: [{ ministry_id: YOUTH }], error: null }];
    results["posts.update"] = [{ data: [{ id: POST }], error: null }];
    caller = { uid: UID, admin: false, leadership: false, supabase };
    expect(await togglePin(POST)).toEqual({ ok: true, message: "Pinned." });
    expect(ops("posts", "update")[0].args[0]).toEqual({ pinned: true });
  });

  it("unpins for an admin", async () => {
    results["posts.select"] = [{ data: { id: POST, ministry_id: null, pinned: true }, error: null }];
    results["posts.update"] = [{ data: [{ id: POST }], error: null }];
    caller = { uid: UID, admin: true, leadership: true, supabase };
    expect(await togglePin(POST)).toEqual({ ok: true, message: "Unpinned." });
    expect(ops("posts", "update")[0].args[0]).toEqual({ pinned: false });
  });

  it("refuses leadership pinning a church-wide post, without writing", async () => {
    results["posts.select"] = [{ data: { id: POST, ministry_id: null, pinned: false }, error: null }];
    expect(await togglePin(POST)).toEqual({ ok: false, error: "Only the ministry’s lead or an admin can pin updates." });
    expect(ops("posts", "update")).toHaveLength(0);
  });

  it("shows the pin refusal when the database trigger says no (42501)", async () => {
    results["posts.select"] = [{ data: { id: POST, ministry_id: YOUTH, pinned: false }, error: null }];
    results["ministry_members.select"] = [{ data: [{ ministry_id: YOUTH }], error: null }];
    results["posts.update"] = [{ data: null, error: { code: "42501", message: "only a lead or an admin can pin" } }];
    caller = { uid: UID, admin: false, leadership: false, supabase };
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await togglePin(POST)).toEqual({ ok: false, error: "Only the ministry’s lead or an admin can pin updates." });
  });

  it("says when the post is gone", async () => {
    results["posts.select"] = [{ data: null, error: null }];
    expect(await togglePin(POST)).toEqual({ ok: false, error: "We couldn’t find that update." });
  });
});
