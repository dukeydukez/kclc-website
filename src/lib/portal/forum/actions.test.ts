import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/portal/view-as/viewer", async () => (await import("@/test/viewerFromAuth")).viewerFromAuth());

type Result = { data?: unknown; error: { code?: string; message?: string } | null };
type Call = { table: string; op: string; args: unknown[] };

// Chainable stand-in for the query builder; each await resolves with the next
// queued result for "<table>.<first op>".
let calls: Call[] = [];
let results: Record<string, Result[]> = {};
let role = "staff";
let aal2 = true;
let signedIn = true;
const OPS = ["select", "insert", "update", "delete", "eq", "is", "in", "order", "range", "limit", "maybeSingle", "single"];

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

const createClient = vi.fn(async () => ({
  auth: { getUser: async () => ({ data: { user: signedIn ? { id: UID } : null }, error: null }) },
  from: (table: string) => builder(table),
  schema: () => ({
    rpc: async (fn: string) =>
      fn === "my_access"
        ? { data: [{ status: "approved", church_role: role }], error: null }
        : fn === "session_aal2"
          ? { data: aal2, error: null }
          : { data: null, error: { message: "unknown" } },
  }),
}));
vi.mock("@/lib/portal/supabase/server", () => ({ createPortalServerClient: () => createClient() }));
const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));

const nudgePushDrain = vi.fn();
vi.mock("@/lib/portal/push/nudge", () => ({ nudgePushDrain }));

const { createReply, createThread, editReply, editThread, moderateThread, removeReply, restoreReply, setReaction } = await import("./actions");

const UID = "11111111-1111-4111-8111-111111111111";
const THREAD = "33333333-3333-4333-8333-333333333333";
const REPLY = "44444444-4444-4444-8444-444444444444";
const thread = { category: "general", title: "Sunday set-up", body: "Who has the keys?" };
const ops = (table: string, op: string) => calls.filter((c) => c.table === table && c.op === op);

beforeEach(() => {
  calls = [];
  results = {};
  role = "staff";
  aal2 = true;
  signedIn = true;
  revalidatePath.mockReset();
  createClient.mockClear();
  nudgePushDrain.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("createThread", () => {
  it("inserts as the caller and revalidates the forum", async () => {
    results["forum_threads.insert"] = [{ data: { id: THREAD }, error: null }];
    expect(await createThread(thread)).toEqual({ ok: true, id: THREAD, message: "Posted." });
    expect(ops("forum_threads", "insert")[0].args[0]).toEqual({ ...thread, author_id: UID });
    expect(revalidatePath).toHaveBeenCalledWith("/portal/forum", "layout");
  });

  it("createThread returns the rate-limit message when the insert fails with 54000", async () => {
    results["forum_threads.insert"] = [{ data: null, error: { code: "54000", message: "too many forum posts in the last hour" } }];
    expect(await createThread(thread)).toEqual({ ok: false, error: "You’re posting quickly. Try again in a little while." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("returns field errors without touching Supabase for a bad form", async () => {
    const out = await createThread({ category: "general", title: "Hi", body: "" });
    expect(out.ok).toBe(false);
    expect(out.ok ? {} : out.fieldErrors).toHaveProperty("title");
    expect(out.ok ? {} : out.fieldErrors).toHaveProperty("body");
    expect(createClient).not.toHaveBeenCalled();
  });
});

describe("createReply", () => {
  it('createReply returns "Your session has ended. Sign in again to continue." with no caller', async () => {
    signedIn = false;
    expect(await createReply(THREAD, { body: "Amen" })).toEqual({ ok: false, error: "Your session has ended. Sign in again to continue." });
    expect(ops("forum_replies", "insert")).toEqual([]);
  });

  it("maps the locked-thread refusal", async () => {
    results["forum_replies.insert"] = [{ data: null, error: { code: "42501", message: "thread is locked" } }];
    expect(await createReply(THREAD, { body: "Amen" })).toEqual({ ok: false, error: "This thread is locked." });
  });

  it("inserts a trimmed reply under the thread", async () => {
    results["forum_replies.insert"] = [{ data: { id: REPLY }, error: null }];
    expect(await createReply(THREAD, { body: "  Amen " })).toMatchObject({ ok: true, id: REPLY });
    expect(ops("forum_replies", "insert")[0].args[0]).toEqual({ thread_id: THREAD, body: "Amen", author_id: UID });
  });

  it("refuses a malformed thread id", async () => {
    expect((await createReply("../x", { body: "Amen" })).ok).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("nudges the alert drain once after the reply is saved, and not on a refusal", async () => {
    results["forum_replies.insert"] = [{ data: { id: REPLY }, error: null }];
    expect(await createReply(THREAD, { body: "Amen" })).toMatchObject({ ok: true, id: REPLY });
    expect(nudgePushDrain).toHaveBeenCalledTimes(1);
    nudgePushDrain.mockClear();
    results["forum_replies.insert"] = [{ data: null, error: { code: "42501", message: "thread is locked" } }];
    expect((await createReply(THREAD, { body: "Amen" })).ok).toBe(false);
    expect(nudgePushDrain).not.toHaveBeenCalled();
  });

  it("createThread never nudges (threads raise no alert)", async () => {
    results["forum_threads.insert"] = [{ data: { id: THREAD }, error: null }];
    await createThread(thread);
    expect(nudgePushDrain).not.toHaveBeenCalled();
  });
});

describe("editing", () => {
  it("editThread updates title, body and category as the caller", async () => {
    results["forum_threads.update"] = [{ data: [{ id: THREAD }], error: null }];
    expect(await editThread(THREAD, thread)).toEqual({ ok: true, id: THREAD, message: "Saved." });
    expect(ops("forum_threads", "update")[0].args[0]).toEqual(thread);
    expect(ops("forum_threads", "eq")[0].args).toEqual(["id", THREAD]);
  });

  it("reports a row RLS hides as not editable, and a removed post by its message", async () => {
    results["forum_threads.update"] = [{ data: [], error: null }];
    expect(await editThread(THREAD, thread)).toEqual({ ok: false, error: "You can’t edit this post." });
    results["forum_replies.update"] = [{ data: null, error: { code: "42501", message: "this post has been removed" } }];
    expect(await editReply(REPLY, { body: "Edited" })).toEqual({ ok: false, error: "This post has been removed." });
  });
});

describe("moderation", () => {
  it.each([
    ["pin", { pinned: true }, "Pinned."],
    ["unpin", { pinned: false }, "Unpinned."],
    ["lock", { locked: true }, "Locked."],
    ["unlock", { locked: false }, "Unlocked."],
    ["restore", { removed_at: null }, "Restored."],
  ] as const)("an admin can %s a thread", async (action, patch, message) => {
    role = "admin";
    results["forum_threads.update"] = [{ data: [{ id: THREAD }], error: null }];
    expect(await moderateThread(THREAD, action)).toEqual({ ok: true, id: THREAD, message });
    expect(ops("forum_threads", "update")[0].args[0]).toEqual(patch);
  });

  it("staff can't pin, lock or restore, and nothing is written", async () => {
    for (const action of ["pin", "unpin", "lock", "unlock", "restore"] as const) {
      expect(await moderateThread(THREAD, action)).toEqual({ ok: false, error: "You can’t do that here." });
    }
    expect(ops("forum_threads", "update")).toEqual([]);
  });

  it("an admin at aal1 can't pin, lock or restore, and nothing is written", async () => {
    role = "admin";
    aal2 = false;
    for (const action of ["pin", "unpin", "lock", "unlock", "restore"] as const) {
      expect(await moderateThread(THREAD, action)).toEqual({ ok: false, error: "You can’t do that here." });
    }
    expect(await restoreReply(REPLY)).toEqual({ ok: false, error: "You can’t do that here." });
    expect(ops("forum_threads", "update")).toEqual([]);
    expect(ops("forum_replies", "update")).toEqual([]);
  });

  it("an author removes their own thread; the database stamps the time and remover", async () => {
    results["forum_threads.update"] = [{ data: [{ id: THREAD }], error: null }];
    expect(await moderateThread(THREAD, "remove")).toEqual({ ok: true, id: THREAD, message: "Removed." });
    expect(ops("forum_threads", "update")[0].args[0]).toEqual({ removed_at: expect.any(String) });
  });

  it("refuses an unknown action", async () => {
    expect((await moderateThread(THREAD, "delete" as never)).ok).toBe(false);
    expect(createClient).not.toHaveBeenCalled();
  });

  it("removeReply and restoreReply write as the caller; a refusal maps to the generic 42501 copy", async () => {
    results["forum_replies.update"] = [
      { data: [{ id: REPLY }], error: null },
      { data: null, error: { code: "42501", message: "only an admin can restore a removed post" } },
    ];
    expect(await removeReply(REPLY)).toEqual({ ok: true, id: REPLY, message: "Removed." });
    role = "admin";
    expect(await restoreReply(REPLY)).toEqual({ ok: false, error: "You can’t do that here." });
    expect(ops("forum_replies", "update").map((c) => c.args[0])).toEqual([{ removed_at: expect.any(String) }, { removed_at: null }]);
  });

  it("staff restoreReply is refused before any write", async () => {
    expect(await restoreReply(REPLY)).toEqual({ ok: false, error: "You can’t do that here." });
    expect(ops("forum_replies", "update")).toEqual([]);
  });
});

describe("setReaction", () => {
  const HEART = "\u2764\uFE0F";
  const THUMBS = "\u{1F44D}";
  const DARK = "\u{1F3FF}";

  it("adds a reaction to the opening post as the caller, with the tone, and revalidates the thread", async () => {
    results["forum_reactions.insert"] = [{ data: null, error: null }];
    expect(await setReaction({ threadId: THREAD, emoji: THUMBS, skinTone: DARK, on: true })).toEqual({ ok: true });
    expect(ops("forum_reactions", "insert")[0].args[0]).toEqual({ thread_id: THREAD, reply_id: null, user_id: UID, emoji: THUMBS, skin_tone: DARK });
    expect(revalidatePath).toHaveBeenCalledWith(`/portal/forum/${THREAD}`);
  });

  it("adds a reaction to a reply by reply id only", async () => {
    results["forum_reactions.insert"] = [{ data: null, error: null }];
    expect(await setReaction({ threadId: THREAD, replyId: REPLY, emoji: HEART, skinTone: null, on: true })).toEqual({ ok: true });
    expect(ops("forum_reactions", "insert")[0].args[0]).toMatchObject({ thread_id: null, reply_id: REPLY, skin_tone: null });
  });

  it("treats a reaction that's already there as done", async () => {
    results["forum_reactions.insert"] = [{ data: null, error: { code: "23505" } }];
    expect(await setReaction({ threadId: THREAD, emoji: HEART, skinTone: null, on: true })).toEqual({ ok: true });
  });

  it("removes only the caller's own reaction on that post", async () => {
    results["forum_reactions.delete"] = [{ data: null, error: null }];
    expect(await setReaction({ threadId: THREAD, replyId: REPLY, emoji: THUMBS, skinTone: null, on: false })).toEqual({ ok: true });
    expect(ops("forum_reactions", "eq").map((c) => c.args)).toEqual([
      ["user_id", UID],
      ["emoji", THUMBS],
      ["reply_id", REPLY],
    ]);
  });

  it("removing from the opening post matches the thread and no reply", async () => {
    results["forum_reactions.delete"] = [{ data: null, error: null }];
    await setReaction({ threadId: THREAD, emoji: HEART, skinTone: null, on: false });
    expect(ops("forum_reactions", "eq").map((c) => c.args)).toContainEqual(["thread_id", THREAD]);
  });

  it("rejects a tone on heart or laughing, a bad tone, or an unknown emoji, without touching Supabase", async () => {
    for (const input of [
      { threadId: THREAD, emoji: HEART, skinTone: DARK, on: true },
      { threadId: THREAD, emoji: "\u{1F602}", skinTone: DARK, on: true },
      { threadId: THREAD, emoji: THUMBS, skinTone: "dark", on: true },
      { threadId: THREAD, emoji: "\u{1F525}", skinTone: null, on: true },
    ]) {
      expect((await setReaction(input as never)).ok).toBe(false);
    }
    expect(createClient).not.toHaveBeenCalled();
  });

  it("says so when RLS refuses (a removed post), and doesn't revalidate", async () => {
    results["forum_reactions.insert"] = [{ data: null, error: { code: "42501" } }];
    expect(await setReaction({ threadId: THREAD, emoji: HEART, skinTone: null, on: true })).toEqual({
      ok: false,
      error: "You can’t react to this post.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses when signed out", async () => {
    signedIn = false;
    expect((await setReaction({ threadId: THREAD, emoji: HEART, skinTone: null, on: true })).ok).toBe(false);
  });
});
