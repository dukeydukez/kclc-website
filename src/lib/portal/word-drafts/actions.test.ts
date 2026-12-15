import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

type RpcResult = { data: unknown; error: { code?: string; message?: string } | null };
let rpcResult: RpcResult = { data: null, error: null };
let caller: { admin: boolean; aal2: boolean } | null = null;
const rpc = vi.fn(async (..._args: unknown[]) => rpcResult);

vi.mock("../forum/session", () => ({
  forumCaller: async () => (caller ? { ...caller, uid: "u", leadership: true, superAdmin: false, supabase: { rpc } } : null),
}));
const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => revalidatePath(...a) }));
// Next's redirect() throws a NEXT_REDIRECT error and never returns.
const redirect = vi.fn((url: string) => {
  throw Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;replace;${url};307;` });
});
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));

const { publishWordDraft, skipWordDraft } = await import("./actions");

const ID = "55555555-5555-4555-8555-555555555555";
const THREAD = "66666666-6666-4666-8666-666666666666";
const edit = { title: "  Walking in the light ", body: "Pastor opened with John 8:12." };
const ALREADY = "This week’s draft has already been posted or skipped.";

beforeEach(() => {
  rpcResult = { data: null, error: null };
  caller = { admin: true, aal2: true };
  rpc.mockClear();
  revalidatePath.mockReset();
  redirect.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("publishWordDraft", () => {
  it("redirects to the new thread (publish rejects with Next's redirect)", async () => {
    rpcResult = { data: THREAD, error: null };
    await expect(publishWordDraft(ID, edit)).rejects.toThrow("NEXT_REDIRECT");
    expect(rpc).toHaveBeenCalledWith("publish_word_draft", { draft_id: ID, new_title: "Walking in the light", new_body: edit.body });
    expect(revalidatePath).toHaveBeenCalledWith("/portal/forum", "layout");
    expect(redirect).toHaveBeenCalledWith(`/portal/forum/${THREAD}`);
  });

  it("rejects an invalid edit", async () => {
    const out = await publishWordDraft(ID, { title: "Hi", body: "x".repeat(10_001) });
    expect(out.ok).toBe(false);
    expect(out.ok ? {} : out.fieldErrors).toHaveProperty("title");
    expect(out.ok ? {} : out.fieldErrors).toHaveProperty("body");
    expect(rpc).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it("refuses a bad id without calling the RPC", async () => {
    expect(await publishWordDraft("nope", edit)).toEqual({ ok: false, error: "We couldn’t find that draft." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["staff", { admin: false, aal2: false }, "You can’t do that here."],
    ["an admin at aal1", { admin: true, aal2: false }, "You can’t do that here."],
    ["a signed-out caller", null, "Your session has ended. Sign in again to continue."],
  ])("refuses %s on the server", async (_who, who, error) => {
    caller = who;
    expect(await publishWordDraft(ID, edit)).toEqual({ ok: false, error });
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["55000", "already decided", ALREADY],
    ["P0002", "draft not found", "We couldn’t find that draft."],
    ["42501", "not allowed", "You can’t do that here."],
    ["XX000", "boom: secret detail", "Something went wrong. Please try again."],
  ])("maps %s to friendly copy and never sends database text", async (code, message, error) => {
    rpcResult = { data: null, error: { code, message } };
    const out = await publishWordDraft(ID, edit);
    expect(out.ok).toBe(false);
    expect(out.ok ? "" : out.error).toBe(error);
    expect(JSON.stringify(out)).not.toContain(message);
    expect(redirect).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("maps a 23514 limit refusal to a field error", async () => {
    rpcResult = { data: null, error: { code: "23514", message: "title must be 3 to 120 characters" } };
    const out = await publishWordDraft(ID, edit);
    expect(out.ok ? {} : out.fieldErrors).toHaveProperty("title");
    rpcResult = { data: null, error: { code: "23514", message: "body must be 1 to 10000 characters" } };
    const out2 = await publishWordDraft(ID, edit);
    expect(out2.ok ? {} : out2.fieldErrors).toHaveProperty("body");
  });
});

describe("skipWordDraft", () => {
  it("skips and revalidates the draft page and the forum", async () => {
    expect(await skipWordDraft(ID)).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("skip_word_draft", { draft_id: ID });
    expect(revalidatePath).toHaveBeenCalledWith(`/portal/forum/drafts/${ID}`);
    expect(revalidatePath).toHaveBeenCalledWith("/portal/forum", "layout");
    expect(redirect).not.toHaveBeenCalled();
  });

  it("says a posted draft has already been decided", async () => {
    rpcResult = { data: null, error: { code: "55000", message: "already decided" } };
    expect(await skipWordDraft(ID)).toEqual({ ok: false, error: ALREADY });
  });

  it("refuses an admin at aal1 and a bad id without calling the RPC", async () => {
    caller = { admin: true, aal2: false };
    expect(await skipWordDraft(ID)).toEqual({ ok: false, error: "You can’t do that here." });
    caller = { admin: true, aal2: true };
    expect(await skipWordDraft("nope")).toEqual({ ok: false, error: "We couldn’t find that draft." });
    expect(rpc).not.toHaveBeenCalled();
  });
});
